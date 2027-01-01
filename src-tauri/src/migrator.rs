use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use walkdir::WalkDir;

use crate::manifest;
use crate::models::MigrationCandidate;
use crate::paths::PathEnv;
use crate::storage;

fn count_files(path: &Path) -> usize {
    if !path.exists() {
        return 0;
    }
    if path.is_file() {
        return 1;
    }
    WalkDir::new(path)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .count()
}

pub fn list_migration_targets(game_id: &str) -> Result<Vec<MigrationCandidate>, String> {
    let (rules, _) = manifest::load_combined_rules();
    let rule = rules
        .iter()
        .find(|r| r.id == game_id)
        .ok_or_else(|| "Game rule not found".to_string())?;

    let env = PathEnv::discover();
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    let mut push = |label: String, path: String| {
        let key = path.to_lowercase();
        if path.contains('*') || path.contains('?') || !seen.insert(key) {
            return;
        }
        let p = Path::new(&path);
        let exists = p.exists();
        let file_count = if exists { count_files(p) } else { 0 };
        out.push(MigrationCandidate {
            label,
            path,
            exists,
            file_count,
        });
    };

    for d in &rule.directories {
        for expanded in env.expand_template(&d.path_template, rule.steam_id, &rule.install_dirs, &rule.name) {
            let label = if expanded.to_lowercase().contains("userdata") {
                "Steam Userdata".to_string()
            } else if expanded.to_lowercase().contains("documents") || expanded.to_lowercase().contains("documentos") {
                "Documents (PC / GOG / Epic)".to_string()
            } else if expanded.to_lowercase().contains("appdata\\roaming") {
                "AppData Roaming".to_string()
            } else if expanded.to_lowercase().contains("appdata\\local") {
                "AppData Local".to_string()
            } else {
                "Official Path".to_string()
            };
            push(label, expanded);
        }
    }

    // Add SteamEmu / Non-Steam candidates if steam_id is known
    if let Some(sid) = rule.steam_id {
        for (provider, path) in env.find_steamemu_paths(sid) {
            push(format!("Non-Steam ({provider})"), path);
        }
        if let (Some(root), Some(uid)) = (&env.steam_root, env.steam_user_ids.first()) {
            push(
                "Steam Cloud Remote".to_string(),
                format!("{root}\\userdata\\{uid}\\{sid}\\remote"),
            );
        }
        push(
            "Goldberg / GSE Saves".to_string(),
            format!("{}\\GSE Saves\\{sid}", env.app_data),
        );
        push(
            "SteamEmu RUNE".to_string(),
            format!("{}\\Documents\\Steam\\RUNE\\{sid}\\remote", env.public),
        );
    }

    Ok(out)
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<usize, String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed creating {}: {e}", dst.display()))?;
    let mut copied = 0usize;
    for entry in WalkDir::new(src).into_iter().filter_map(|e| e.ok()) {
        let rel = match entry.path().strip_prefix(src) {
            Ok(r) => r,
            Err(_) => continue,
        };
        let target = dst.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&target).map_err(|e| format!("Failed creating dir: {e}"))?;
        } else if entry.file_type().is_file() {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("Failed creating parent: {e}"))?;
            }
            fs::copy(entry.path(), &target)
                .map_err(|e| format!("Failed copying {}: {e}", entry.path().display()))?;
            copied += 1;
        }
    }
    Ok(copied)
}

pub fn migrate_save_folder(
    source_path: &str,
    target_path: &str,
    game_name: &str,
) -> Result<String, String> {
    let src = Path::new(source_path);
    let dst = Path::new(target_path);
    if !src.exists() {
        return Err("Source save folder does not exist.".to_string());
    }
    if source_path.eq_ignore_ascii_case(target_path) {
        return Err("Source and target paths are identical.".to_string());
    }

    // Safety backup if target already has files
    if dst.exists() && count_files(dst) > 0 {
        let settings = storage::load_settings();
        let stamp = Utc::now().format("%Y%m%d_%H%M%S").to_string();
        let safe_bak = PathBuf::from(&settings.backup_dir)
            .join("_PreMigration")
            .join(format!("{}_{}", storage::sanitize_filename(game_name), stamp));
        let _ = copy_dir_all(dst, &safe_bak);
    }

    let copied = copy_dir_all(src, dst)?;
    let msg = format!("Migrated {copied} file(s) for {game_name}: {source_path} → {target_path}");
    storage::append_log("migrator", "success", &format!("Migrated {game_name}"), &msg);
    Ok(msg)
}
