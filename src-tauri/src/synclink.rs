use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use chrono::Utc;
use uuid::Uuid;
use walkdir::WalkDir;

use crate::manifest;
use crate::models::{
    BatchLinkRequest, BatchRelinkRequest, BatchSyncItemResult, BatchSyncResult, CloudProviderInfo,
    CloudRelinkCandidate, SyncLinkRecord, SyncToolStatus,
};
use crate::paths::{is_junction_path, PathEnv};
use crate::storage;

pub fn detect_cloud_providers() -> Vec<CloudProviderInfo> {
    let profile = std::env::var("USERPROFILE")
        .or_else(|_| dirs::home_dir().map(|p| p.to_string_lossy().to_string()).ok_or(()))
        .unwrap_or_default();

    let onedrive = std::env::var("OneDriveConsumer")
        .ok()
        .or_else(|| std::env::var("OneDrive").ok())
        .or_else(|| std::env::var("OneDriveCommercial").ok())
        .filter(|p| Path::new(p).exists());

    let gdrive = [
        "G:\\My Drive".to_string(),
        "G:\\Meu Drive".to_string(),
        format!("{profile}\\Google Drive"),
    ]
    .into_iter()
    .find(|p| Path::new(p).exists());

    let dropbox = [format!("{profile}\\Dropbox")]
        .into_iter()
        .find(|p| Path::new(p).exists());

    vec![
        CloudProviderInfo {
            id: "onedrive".to_string(),
            name: "OneDrive".to_string(),
            detected: onedrive.is_some(),
            path: onedrive,
        },
        CloudProviderInfo {
            id: "gdrive".to_string(),
            name: "Google Drive".to_string(),
            detected: gdrive.is_some(),
            path: gdrive,
        },
        CloudProviderInfo {
            id: "dropbox".to_string(),
            name: "Dropbox".to_string(),
            detected: dropbox.is_some(),
            path: dropbox,
        },
    ]
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<usize, String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed creating {}: {e}", dst.display()))?;
    let mut copied = 0usize;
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
            copied += 1;
        }
    }
    Ok(copied)
}

pub fn list_sync_links() -> Vec<SyncLinkRecord> {
    let mut links = storage::load_sync_links();
    for link in &mut links {
        let orig = Path::new(&link.original_path);
        let cloud = Path::new(&link.cloud_path);
        let (is_junc, _) = is_junction_path(orig);
        link.status = if is_junc && cloud.exists() {
            "active".to_string()
        } else if !cloud.exists() {
            "missing".to_string()
        } else {
            "broken".to_string()
        };
    }
    links
}

#[cfg(windows)]
pub fn link_game_save(
    game_id: &str,
    game_name: &str,
    original_path: &str,
    cloud_root: &str,
    provider_name: &str,
) -> Result<SyncLinkRecord, String> {
    let orig = Path::new(original_path);
    if !orig.exists() || !orig.is_dir() {
        return Err("Save directory does not exist or is not a folder.".to_string());
    }
    let (already, _) = is_junction_path(orig);
    if already {
        return Err("This folder is already linked via a junction.".to_string());
    }

    let safe_game = storage::sanitize_filename(game_name);
    let leaf = orig
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "saves".to_string());
    let cloud_dir = PathBuf::from(cloud_root)
        .join("GameSaveCraft")
        .join(safe_game)
        .join(leaf);

    let copied = copy_dir_recursive(orig, &cloud_dir)?;

    let bak_path = format!("{original_path}.gsc_bak");
    fs::rename(orig, &bak_path).map_err(|e| format!("Failed renaming original folder: {e}"))?;

    if let Err(err) = junction::create(&cloud_dir, orig) {
        let _ = fs::rename(&bak_path, orig);
        return Err(format!("Failed creating NTFS junction (rolled back): {err}"));
    }

    let _ = fs::remove_dir_all(&bak_path);

    let record = SyncLinkRecord {
        id: Uuid::new_v4().to_string(),
        game_id: game_id.to_string(),
        game_name: game_name.to_string(),
        original_path: original_path.to_string(),
        cloud_path: cloud_dir.to_string_lossy().to_string(),
        provider_name: provider_name.to_string(),
        created_at: Utc::now().to_rfc3339(),
        status: "active".to_string(),
    };

    let mut links = storage::load_sync_links();
    links.insert(0, record.clone());
    storage::save_sync_links(&links)?;
    storage::append_log(
        "synclink",
        "success",
        &format!("Linked {game_name}"),
        &format!("{copied} files moved to {} via NTFS Junction.", cloud_dir.display()),
    );

    Ok(record)
}

#[cfg(not(windows))]
pub fn link_game_save(
    _game_id: &str,
    _game_name: &str,
    _original_path: &str,
    _cloud_root: &str,
    _provider_name: &str,
) -> Result<SyncLinkRecord, String> {
    Err("NTFS Junction linking is only supported on Windows.".to_string())
}

#[cfg(windows)]
pub fn unlink_game_save(record_id: &str, keep_cloud_copy: bool) -> Result<(), String> {
    let mut links = storage::load_sync_links();
    let pos = links
        .iter()
        .position(|l| l.id == record_id)
        .ok_or_else(|| "Sync link record not found.".to_string())?;
    let record = links[pos].clone();

    let orig = Path::new(&record.original_path);
    let cloud = Path::new(&record.cloud_path);

    if junction::exists(orig).unwrap_or(false) {
        junction::delete(orig).map_err(|e| format!("Failed removing junction: {e}"))?;
        let _ = fs::remove_dir(orig);
    }

    if cloud.exists() {
        copy_dir_recursive(cloud, orig)?;
        if !keep_cloud_copy {
            let _ = fs::remove_dir_all(cloud);
        }
    }

    links.remove(pos);
    storage::save_sync_links(&links)?;
    storage::append_log(
        "synclink",
        "info",
        &format!("Unlinked {}", record.game_name),
        &format!("Restored folder to {}", record.original_path),
    );
    Ok(())
}

#[cfg(not(windows))]
pub fn unlink_game_save(_record_id: &str, _keep_cloud_copy: bool) -> Result<(), String> {
    Err("NTFS Junction unlinking is only supported on Windows.".to_string())
}

#[cfg(windows)]
pub fn relink_from_cloud(
    cloud_folder: &str,
    target_original_path: &str,
    game_name: &str,
    provider_name: &str,
) -> Result<SyncLinkRecord, String> {
    let cloud = Path::new(cloud_folder);
    if !cloud.exists() || !cloud.is_dir() {
        return Err("Cloud folder does not exist.".to_string());
    }
    let orig = Path::new(target_original_path);
    if orig.exists() {
        return Err("Target path already exists. Move or unlink it first.".to_string());
    }
    if let Some(parent) = orig.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating parent folder: {e}"))?;
    }
    junction::create(cloud, orig).map_err(|e| format!("Failed creating NTFS junction: {e}"))?;

    let record = SyncLinkRecord {
        id: Uuid::new_v4().to_string(),
        game_id: manifest::slugify_id(game_name),
        game_name: game_name.to_string(),
        original_path: target_original_path.to_string(),
        cloud_path: cloud_folder.to_string(),
        provider_name: provider_name.to_string(),
        created_at: Utc::now().to_rfc3339(),
        status: "active".to_string(),
    };

    let mut links = storage::load_sync_links();
    links.insert(0, record.clone());
    storage::save_sync_links(&links)?;
    Ok(record)
}

#[cfg(not(windows))]
pub fn relink_from_cloud(
    _cloud_folder: &str,
    _target_original_path: &str,
    _game_name: &str,
    _provider_name: &str,
) -> Result<SyncLinkRecord, String> {
    Err("NTFS Junction linking is only supported on Windows.".to_string())
}

pub fn scan_cloud_relinkable(cloud_root: &str) -> Vec<CloudRelinkCandidate> {
    let gsc_dir = PathBuf::from(cloud_root).join("GameSaveCraft");
    if !gsc_dir.exists() {
        return Vec::new();
    }

    let (rules, _) = manifest::load_combined_rules();
    let env = PathEnv::discover();
    let existing_links = list_sync_links();
    let mut out = Vec::new();

    if let Ok(entries) = fs::read_dir(&gsc_dir) {
        for entry in entries.flatten() {
            let game_dir = entry.path();
            if !game_dir.is_dir() {
                continue;
            }
            let game_name = entry.file_name().to_string_lossy().to_string();
            let sub_cloud = fs::read_dir(&game_dir)
                .ok()
                .and_then(|mut it| it.find_map(|e| e.ok().filter(|x| x.path().is_dir()).map(|x| x.path())))
                .unwrap_or(game_dir);

            let cloud_str = sub_cloud.to_string_lossy().to_string();
            let already_linked = existing_links
                .iter()
                .any(|l| l.cloud_path.eq_ignore_ascii_case(&cloud_str));

            let matched_rule = rules.iter().find(|r| {
                r.name.eq_ignore_ascii_case(&game_name)
                    || storage::sanitize_filename(&r.name).eq_ignore_ascii_case(&game_name)
            });

            let suggested_target_path = matched_rule.and_then(|r| {
                r.directories.first().and_then(|d| {
                    env.expand_template(&d.path_template, r.steam_id, &r.install_dirs, &r.name)
                        .into_iter()
                        .next()
                })
            });

            out.push(CloudRelinkCandidate {
                game_name,
                cloud_path: cloud_str,
                suggested_target_path,
                already_linked,
            });
        }
    }

    out.sort_by(|a, b| a.game_name.to_lowercase().cmp(&b.game_name.to_lowercase()));
    out
}

pub fn check_sync_tools() -> SyncToolStatus {
    let git_available = Command::new("git").arg("--version").output().map(|o| o.status.success()).unwrap_or(false);
    let rclone_available = Command::new("rclone").arg("version").output().map(|o| o.status.success()).unwrap_or(false);
    SyncToolStatus {
        git_available,
        rclone_available,
    }
}

pub fn sync_backup_dir_with_git(remote_url: &str) -> Result<String, String> {
    let settings = storage::load_settings();
    let dir = PathBuf::from(&settings.backup_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating backup dir: {e}"))?;

    if !dir.join(".git").exists() {
        let _ = Command::new("git").current_dir(&dir).args(["init"]).output();
        let _ = Command::new("git")
            .current_dir(&dir)
            .args(["remote", "add", "origin", remote_url])
            .output();
    } else {
        let _ = Command::new("git")
            .current_dir(&dir)
            .args(["remote", "set-url", "origin", remote_url])
            .output();
    }

    let _ = Command::new("git").current_dir(&dir).args(["add", "-A"]).output();
    let stamp = Utc::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let _ = Command::new("git")
        .current_dir(&dir)
        .args(["commit", "-m", &format!("backup: GameSaveCraft sync {stamp}")])
        .output();

    let push = Command::new("git")
        .current_dir(&dir)
        .args(["push", "-u", "origin", "HEAD"])
        .output()
        .map_err(|e| format!("git push failed: {e}"))?;

    if !push.status.success() {
        return Err(String::from_utf8_lossy(&push.stderr).trim().to_string());
    }

    let msg = "Backups synced to Git remote successfully.".to_string();
    storage::append_log("synclink", "success", "Git sync completed", &msg);
    Ok(msg)
}

pub fn sync_backup_dir_with_rclone(remote_target: &str) -> Result<String, String> {
    let settings = storage::load_settings();
    let out = Command::new("rclone")
        .args(["copy", &settings.backup_dir, remote_target])
        .output()
        .map_err(|e| format!("rclone failed: {e}"))?;

    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }

    let msg = format!("Synced backups to rclone target: {remote_target}");
    storage::append_log("synclink", "success", "Rclone sync completed", &msg);
    Ok(msg)
}

pub fn link_game_saves_batch(
    items: Vec<BatchLinkRequest>,
    cloud_root: &str,
    provider_name: &str,
) -> BatchSyncResult {
    let total = items.len();
    let mut succeeded = 0usize;
    let mut failed = 0usize;
    let mut results = Vec::with_capacity(total);

    for item in items {
        match link_game_save(
            &item.game_id,
            &item.game_name,
            &item.original_path,
            cloud_root,
            provider_name,
        ) {
            Ok(rec) => {
                succeeded += 1;
                results.push(BatchSyncItemResult {
                    name: item.game_name,
                    success: true,
                    message: format!("→ {}", rec.cloud_path),
                });
            }
            Err(err) => {
                failed += 1;
                results.push(BatchSyncItemResult {
                    name: item.game_name,
                    success: false,
                    message: err,
                });
            }
        }
    }

    BatchSyncResult {
        total,
        succeeded,
        failed,
        items: results,
    }
}

pub fn unlink_game_saves_batch(record_ids: Vec<String>, keep_cloud_copy: bool) -> BatchSyncResult {
    let total = record_ids.len();
    let mut succeeded = 0usize;
    let mut failed = 0usize;
    let mut results = Vec::with_capacity(total);

    for id in record_ids {
        match unlink_game_save(&id, keep_cloud_copy) {
            Ok(()) => {
                succeeded += 1;
                results.push(BatchSyncItemResult {
                    name: id,
                    success: true,
                    message: "Unlinked".to_string(),
                });
            }
            Err(err) => {
                failed += 1;
                results.push(BatchSyncItemResult {
                    name: id,
                    success: false,
                    message: err,
                });
            }
        }
    }

    BatchSyncResult {
        total,
        succeeded,
        failed,
        items: results,
    }
}

pub fn relink_from_cloud_batch(
    items: Vec<BatchRelinkRequest>,
    provider_name: &str,
) -> BatchSyncResult {
    let total = items.len();
    let mut succeeded = 0usize;
    let mut failed = 0usize;
    let mut results = Vec::with_capacity(total);

    for item in items {
        match relink_from_cloud(
            &item.cloud_folder,
            &item.target_original_path,
            &item.game_name,
            provider_name,
        ) {
            Ok(rec) => {
                succeeded += 1;
                results.push(BatchSyncItemResult {
                    name: item.game_name,
                    success: true,
                    message: format!("Linked → {}", rec.original_path),
                });
            }
            Err(err) => {
                failed += 1;
                results.push(BatchSyncItemResult {
                    name: item.game_name,
                    success: false,
                    message: err,
                });
            }
        }
    }

    BatchSyncResult {
        total,
        succeeded,
        failed,
        items: results,
    }
}
