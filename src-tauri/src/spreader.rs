use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use sysinfo::{Disks, System};
use uuid::Uuid;
use walkdir::WalkDir;

use crate::models::{DriveInfo, InstalledGame, LauncherStatus, MovedGameRecord};
use crate::paths::{discover_epic_games, discover_steam_libraries, discover_steam_root, is_junction_path};
use crate::storage;

pub fn list_drives() -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let mut out = Vec::new();
    for disk in &disks {
        out.push(DriveInfo {
            mount_point: disk.mount_point().to_string_lossy().to_string(),
            label: disk.name().to_string_lossy().to_string(),
            total_bytes: disk.total_space(),
            available_bytes: disk.available_space(),
        });
    }
    out.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    out
}

pub fn check_launchers() -> LauncherStatus {
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let mut steam_running = false;
    let mut epic_running = false;
    for proc_ in sys.processes().values() {
        let name = proc_.name().to_string_lossy().to_lowercase();
        if name.contains("steam.exe") || name == "steam" {
            steam_running = true;
        }
        if name.contains("epicgameslauncher") {
            epic_running = true;
        }
    }
    LauncherStatus {
        steam_running,
        epic_running,
    }
}

fn dir_size_quick(path: &Path) -> u64 {
    let mut total = 0u64;
    for entry in WalkDir::new(path).into_iter().filter_map(|e| e.ok()) {
        if entry.file_type().is_file() {
            if let Ok(m) = entry.metadata() {
                total += m.len();
            }
        }
    }
    total
}

fn parse_acf_value(content: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    for line in content.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix(&needle) {
            let val = rest.trim().trim_matches('"');
            if !val.is_empty() {
                return Some(val.to_string());
            }
        }
    }
    None
}

pub fn scan_installed_games() -> Vec<InstalledGame> {
    let mut games = Vec::new();

    if let Some(steam_root) = discover_steam_root() {
        for lib in discover_steam_libraries(&steam_root) {
            let steamapps = lib.join("steamapps");
            if let Ok(entries) = fs::read_dir(&steamapps) {
                for entry in entries.flatten() {
                    let fname = entry.file_name().to_string_lossy().to_string();
                    if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                        continue;
                    }
                    if let Ok(content) = fs::read_to_string(entry.path()) {
                        let name = parse_acf_value(&content, "name");
                        let installdir = parse_acf_value(&content, "installdir");
                        let size_on_disk = parse_acf_value(&content, "SizeOnDisk")
                            .and_then(|s| s.parse::<u64>().ok());
                        let appid = parse_acf_value(&content, "appid").unwrap_or_default();

                        if let (Some(name), Some(installdir)) = (name, installdir) {
                            let full_path = steamapps.join("common").join(&installdir);
                            if !full_path.exists() {
                                continue;
                            }
                            let (is_moved, moved_target) = is_junction_path(&full_path);
                            let size_bytes = size_on_disk.unwrap_or(0);
                            games.push(InstalledGame {
                                id: format!("steam-{appid}"),
                                name,
                                store: "Steam".to_string(),
                                install_path: full_path.to_string_lossy().to_string(),
                                size_bytes,
                                is_moved,
                                moved_target,
                            });
                        }
                    }
                }
            }
        }
    }

    for (name, path) in discover_epic_games() {
        let p = Path::new(&path);
        let (is_moved, moved_target) = is_junction_path(p);
        games.push(InstalledGame {
            id: format!("epic-{}", crate::manifest::slugify_id(&name)),
            name,
            store: "Epic".to_string(),
            install_path: path,
            size_bytes: 0,
            is_moved,
            moved_target,
        });
    }

    games.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    games
}

fn copy_tree(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed creating {}: {e}", dst.display()))?;
    for entry in WalkDir::new(src).into_iter().filter_map(|e| e.ok()) {
        let rel = match entry.path().strip_prefix(src) {
            Ok(r) => r,
            Err(_) => continue,
        };
        let target = dst.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&target)
                .map_err(|e| format!("Failed creating {}: {e}", target.display()))?;
        } else if entry.file_type().is_file() {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating {}: {e}", parent.display()))?;
            }
            fs::copy(entry.path(), &target)
                .map_err(|e| format!("Failed copying {}: {e}", entry.path().display()))?;
        }
    }
    Ok(())
}

#[cfg(windows)]
pub fn move_game_to_drive(
    game_name: &str,
    store: &str,
    original_path: &str,
    target_drive: &str,
) -> Result<MovedGameRecord, String> {
    let orig = Path::new(original_path);
    if !orig.exists() || !orig.is_dir() {
        return Err("Game directory not found.".to_string());
    }
    if junction::exists(orig).unwrap_or(false) {
        return Err("Game is already moved via a junction.".to_string());
    }

    let folder_name = orig
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| storage::sanitize_filename(game_name));

    let dst = PathBuf::from(target_drive)
        .join("GameSaveCraft_Library")
        .join(folder_name);

    copy_tree(orig, &dst)?;
    let bak = format!("{original_path}.gsc_moving");
    fs::rename(orig, &bak).map_err(|e| format!("Failed renaming original game folder: {e}"))?;

    if let Err(err) = junction::create(&dst, orig) {
        let _ = fs::rename(&bak, orig);
        return Err(format!("Failed creating NTFS junction (rolled back): {err}"));
    }

    let _ = fs::remove_dir_all(&bak);

    let record = MovedGameRecord {
        id: Uuid::new_v4().to_string(),
        name: game_name.to_string(),
        store: store.to_string(),
        original_path: original_path.to_string(),
        target_path: dst.to_string_lossy().to_string(),
        moved_at: Utc::now().to_rfc3339(),
    };

    let mut moved = storage::load_moved_games();
    moved.insert(0, record.clone());
    storage::save_moved_games(&moved)?;
    storage::append_log(
        "mover",
        "success",
        &format!("Moved {game_name}"),
        &format!("Moved to {} ({} bytes)", dst.display(), dir_size_quick(&dst)),
    );

    Ok(record)
}

#[cfg(not(windows))]
pub fn move_game_to_drive(
    _game_name: &str,
    _store: &str,
    _original_path: &str,
    _target_drive: &str,
) -> Result<MovedGameRecord, String> {
    Err("Game Mover NTFS junctions are only supported on Windows.".to_string())
}

#[cfg(windows)]
pub fn undo_move_game(record_id: &str) -> Result<(), String> {
    let mut moved = storage::load_moved_games();
    let pos = moved
        .iter()
        .position(|m| m.id == record_id)
        .ok_or_else(|| "Moved game record not found.".to_string())?;
    let record = moved[pos].clone();

    let orig = Path::new(&record.original_path);
    let target = Path::new(&record.target_path);
    if !target.exists() {
        return Err("Target moved game directory no longer exists.".to_string());
    }

    if junction::exists(orig).unwrap_or(false) {
        junction::delete(orig).map_err(|e| format!("Failed removing junction: {e}"))?;
        let _ = fs::remove_dir(orig);
    }

    copy_tree(target, orig)?;
    let _ = fs::remove_dir_all(target);

    moved.remove(pos);
    storage::save_moved_games(&moved)?;
    storage::append_log(
        "mover",
        "info",
        &format!("Restored game location: {}", record.name),
        &format!("Returned to {}", record.original_path),
    );
    Ok(())
}

#[cfg(not(windows))]
pub fn undo_move_game(_record_id: &str) -> Result<(), String> {
    Err("Game Mover undo is only supported on Windows.".to_string())
}
