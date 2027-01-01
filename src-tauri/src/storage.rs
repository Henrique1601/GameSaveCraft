use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::de::DeserializeOwned;
use serde::Serialize;
use uuid::Uuid;

use crate::models::{
    AppSettings, BackupSnapshot, GameRule, MovedGameRecord, SaveProfile, ScheduledTaskConfig,
    SyncLinkRecord, TaskLogEntry,
};

pub fn portable_flag_path() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|dir| dir.join("portable.flag")))
}

pub fn is_portable_mode() -> bool {
    portable_flag_path().map(|p| p.exists()).unwrap_or(false)
}

pub fn set_portable_mode(enabled: bool) -> Result<bool, String> {
    let flag = portable_flag_path()
        .ok_or_else(|| "Unable to resolve executable directory".to_string())?;
    if enabled {
        fs::write(&flag, b"portable").map_err(|e| format!("Failed to enable portable mode: {e}"))?;
    } else if flag.exists() {
        fs::remove_file(&flag).map_err(|e| format!("Failed to disable portable mode: {e}"))?;
    }
    Ok(enabled)
}

pub fn data_dir() -> PathBuf {
    let dir = if is_portable_mode() {
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("data")))
            .unwrap_or_else(|| PathBuf::from("./data"))
    } else {
        dirs::config_dir()
            .or_else(dirs::data_dir)
            .map(|p| p.join("GameSaveCraft"))
            .unwrap_or_else(|| PathBuf::from("./data"))
    };
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn manifest_cache_path() -> PathBuf {
    data_dir().join("ludusavi_manifest.yaml")
}

pub fn sanitize_filename(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    for c in name.chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == ' ' {
            out.push(c);
        } else {
            out.push('_');
        }
    }
    let trimmed = out.trim().trim_matches('.');
    if trimmed.is_empty() {
        "game".to_string()
    } else {
        trimmed.chars().take(80).collect()
    }
}

fn read_json<T: DeserializeOwned + Default>(path: &Path) -> T {
    if !path.exists() {
        return T::default();
    }
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {e}"))?;
    }
    let body = serde_json::to_string_pretty(value)
        .map_err(|e| format!("Failed to serialize JSON: {e}"))?;
    fs::write(path, body).map_err(|e| format!("Failed to write {}: {e}", path.display()))
}

pub fn load_settings() -> AppSettings {
    let mut s: AppSettings = read_json(&data_dir().join("settings.json"));
    s.portable_mode = is_portable_mode();
    s
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let _ = set_portable_mode(settings.portable_mode);
    write_json(&data_dir().join("settings.json"), settings)
}

pub fn load_custom_rules() -> Vec<GameRule> {
    read_json(&data_dir().join("custom_entries.json"))
}

pub fn save_custom_rules(rules: &[GameRule]) -> Result<(), String> {
    write_json(&data_dir().join("custom_entries.json"), &rules.to_vec())
}

pub fn load_snapshots() -> Vec<BackupSnapshot> {
    read_json(&data_dir().join("snapshots.json"))
}

pub fn save_snapshots(snapshots: &[BackupSnapshot]) -> Result<(), String> {
    write_json(&data_dir().join("snapshots.json"), &snapshots.to_vec())
}

pub fn load_profiles() -> Vec<SaveProfile> {
    read_json(&data_dir().join("profiles.json"))
}

pub fn save_profiles(profiles: &[SaveProfile]) -> Result<(), String> {
    write_json(&data_dir().join("profiles.json"), &profiles.to_vec())
}

pub fn load_sync_links() -> Vec<SyncLinkRecord> {
    read_json(&data_dir().join("sync_links.json"))
}

pub fn save_sync_links(links: &[SyncLinkRecord]) -> Result<(), String> {
    write_json(&data_dir().join("sync_links.json"), &links.to_vec())
}

pub fn load_moved_games() -> Vec<MovedGameRecord> {
    read_json(&data_dir().join("moved_games.json"))
}

pub fn save_moved_games(records: &[MovedGameRecord]) -> Result<(), String> {
    write_json(&data_dir().join("moved_games.json"), &records.to_vec())
}

pub fn load_scheduled_tasks() -> Vec<ScheduledTaskConfig> {
    read_json(&data_dir().join("scheduled_tasks.json"))
}

pub fn save_scheduled_tasks(tasks: &[ScheduledTaskConfig]) -> Result<(), String> {
    write_json(&data_dir().join("scheduled_tasks.json"), &tasks.to_vec())
}

pub fn load_logs() -> Vec<TaskLogEntry> {
    read_json(&data_dir().join("task_logs.json"))
}

pub fn append_log(category: &str, level: &str, title: &str, details: &str) {
    let mut logs = load_logs();
    logs.insert(
        0,
        TaskLogEntry {
            id: Uuid::new_v4().to_string(),
            timestamp: Utc::now().to_rfc3339(),
            category: category.to_string(),
            level: level.to_string(),
            title: title.to_string(),
            details: details.to_string(),
        },
    );
    if logs.len() > 500 {
        logs.truncate(500);
    }
    let _ = write_json(&data_dir().join("task_logs.json"), &logs);
}

pub fn clear_logs() -> Result<(), String> {
    write_json(&data_dir().join("task_logs.json"), &Vec::<TaskLogEntry>::new())
}
