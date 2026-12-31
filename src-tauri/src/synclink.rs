use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use uuid::Uuid;
use walkdir::WalkDir;

use crate::models::{CloudProviderInfo, SyncLinkRecord};
use crate::paths::is_junction_path;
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
        game_id: crate::manifest::slugify_id(game_name),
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
