use std::fs;
use std::path::Path;

use chrono::Utc;
use uuid::Uuid;

use crate::backup;
use crate::models::SaveProfile;
use crate::scanner;
use crate::storage;

pub fn list_profiles(game_id: Option<&str>) -> Vec<SaveProfile> {
    let mut all = storage::load_profiles();
    if let Some(id) = game_id {
        all.retain(|p| p.game_id == id);
    }
    all
}

pub fn create_profile(game_id: &str, profile_name: &str) -> Result<SaveProfile, String> {
    let detected = scanner::scan_games();
    let game = detected
        .iter()
        .find(|g| g.id == game_id)
        .ok_or_else(|| "Game not currently detected on disk".to_string())?;

    let settings = storage::load_settings();
    let profiles_root = Path::new(&settings.backup_dir).join("_Profiles");
    let snap = backup::create_snapshot_for_game(
        game,
        &profiles_root,
        settings.compression_level,
        0,
        "profile",
        Some(format!("Profile: {profile_name}")),
    )?;

    let profile = SaveProfile {
        id: Uuid::new_v4().to_string(),
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        name: profile_name.to_string(),
        created_at: Utc::now().to_rfc3339(),
        archive_path: snap.archive_path,
        file_count: snap.file_count,
        size_bytes: snap.size_bytes,
    };

    let mut all = storage::load_profiles();
    all.insert(0, profile.clone());
    storage::save_profiles(&all)?;
    storage::append_log(
        "profiles",
        "success",
        &format!("Saved profile '{profile_name}'"),
        &format!("{} ({} files)", game.name, profile.file_count),
    );
    Ok(profile)
}

pub fn switch_profile(profile_id: &str) -> Result<String, String> {
    let all = storage::load_profiles();
    let profile = all
        .iter()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| "Profile not found".to_string())?;

    // Find matching snapshot record (or restore via archive path)
    let snapshots = storage::load_snapshots();
    if let Some(snap) = snapshots.iter().find(|s| s.archive_path == profile.archive_path) {
        return backup::restore_snapshot(&snap.id, Some(true));
    }
    Err("Underlying profile snapshot not found in index.".to_string())
}

pub fn delete_profile(profile_id: &str) -> Result<(), String> {
    let mut all = storage::load_profiles();
    if let Some(pos) = all.iter().position(|p| p.id == profile_id) {
        let removed = all.remove(pos);
        let _ = fs::remove_file(&removed.archive_path);
        storage::save_profiles(&all)?;
        Ok(())
    } else {
        Err("Profile not found".to_string())
    }
}
