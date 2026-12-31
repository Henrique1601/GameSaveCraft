use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::Utc;
use tauri::{AppHandle, Emitter, State};
use tokio::task::JoinHandle;

use crate::models::{
    AppSettings, BackupSnapshot, CloudProviderInfo, DetectedGame, DriveInfo, GameRule,
    GameplayWatcherStatus, GsbaPreview, InstalledGame, LauncherStatus, ManifestStatus,
    MovedGameRecord, ScheduledTaskConfig, SyncLinkRecord, TaskLogEntry,
};
use crate::{backup, manifest, scanner, scheduler, spreader, storage, synclink};

pub struct WatcherInner {
    pub active: bool,
    pub game_ids: Vec<String>,
    pub game_names: Vec<String>,
    pub interval_minutes: u32,
    pub last_check_at: Option<String>,
    pub backups_created: usize,
    pub task_handle: Option<JoinHandle<()>>,
}

impl Default for WatcherInner {
    fn default() -> Self {
        Self {
            active: false,
            game_ids: Vec::new(),
            game_names: Vec::new(),
            interval_minutes: 5,
            last_check_at: None,
            backups_created: 0,
            task_handle: None,
        }
    }
}

pub struct AppState {
    pub watcher: Arc<Mutex<WatcherInner>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            watcher: Arc::new(Mutex::new(WatcherInner::default())),
        }
    }
}

#[tauri::command]
pub fn get_manifest_status() -> ManifestStatus {
    let (_rules, status) = manifest::load_combined_rules();
    status
}

#[tauri::command]
pub async fn sync_manifest() -> Result<ManifestStatus, String> {
    let settings = storage::load_settings();
    manifest::sync_remote_manifest(&settings.manifest_url).await
}

#[tauri::command]
pub fn scan_games() -> Vec<DetectedGame> {
    scanner::scan_games()
}

#[tauri::command]
pub fn create_backups(
    game_ids: Vec<String>,
    note: Option<String>,
) -> Result<Vec<BackupSnapshot>, String> {
    backup::create_backups(&game_ids, "native", note, None)
}

#[tauri::command]
pub fn list_snapshots() -> Vec<BackupSnapshot> {
    storage::load_snapshots()
}

#[tauri::command]
pub fn restore_snapshot(
    snapshot_id: String,
    create_pre_restore: Option<bool>,
) -> Result<String, String> {
    backup::restore_snapshot(&snapshot_id, create_pre_restore)
}

#[tauri::command]
pub fn delete_snapshot(snapshot_id: String) -> Result<(), String> {
    backup::delete_snapshot(&snapshot_id)
}

#[tauri::command]
pub fn inspect_gsba(path: String) -> Result<GsbaPreview, String> {
    backup::inspect_gsba(&path)
}

#[tauri::command]
pub fn import_gsba(path: String, target_dir: Option<String>) -> Result<String, String> {
    backup::import_gsba(&path, target_dir)
}

#[tauri::command]
pub fn start_gameplay_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    game_ids: Vec<String>,
    interval_minutes: u32,
) -> Result<GameplayWatcherStatus, String> {
    if game_ids.is_empty() {
        return Err("Select at least one game to watch.".to_string());
    }
    let interval = interval_minutes.max(1);
    let detected = scanner::scan_games();
    let watched_names: Vec<String> = detected
        .iter()
        .filter(|g| game_ids.contains(&g.id))
        .map(|g| g.name.clone())
        .collect();

    // Stop previous watcher if running
    {
        let mut inner = state.watcher.lock().unwrap();
        if let Some(h) = inner.task_handle.take() {
            h.abort();
        }
        inner.active = true;
        inner.game_ids = game_ids.clone();
        inner.game_names = watched_names.clone();
        inner.interval_minutes = interval;
        inner.backups_created = 0;
        inner.last_check_at = Some(Utc::now().to_rfc3339());
    }

    let watcher_arc = Arc::clone(&state.watcher);
    let handle = tokio::spawn(async move {
        let mut fingerprints: HashMap<String, String> = HashMap::new();
        // Prime initial fingerprints
        let initial = scanner::scan_games();
        for g in initial.iter().filter(|g| game_ids.contains(&g.id)) {
            fingerprints.insert(g.id.clone(), backup::compute_fingerprint(g));
        }

        let mut ticker = tokio::time::interval(Duration::from_secs(interval as u64 * 60));
        ticker.tick().await; // skip immediate first tick

        loop {
            ticker.tick().await;
            let current_games = scanner::scan_games();
            let mut changed_ids = Vec::new();
            for g in current_games.iter().filter(|g| game_ids.contains(&g.id)) {
                let fp = backup::compute_fingerprint(g);
                if fingerprints.get(&g.id).map(|old| old != &fp).unwrap_or(true) {
                    fingerprints.insert(g.id.clone(), fp);
                    changed_ids.push(g.id.clone());
                }
            }

            let created_count = if !changed_ids.is_empty() {
                backup::create_backups(
                    &changed_ids,
                    "gameplay",
                    Some("Auto-saved during Gameplay Backup".to_string()),
                    None,
                )
                .map(|v| v.len())
                .unwrap_or(0)
            } else {
                0
            };

            let status = {
                let mut inner = watcher_arc.lock().unwrap();
                inner.last_check_at = Some(Utc::now().to_rfc3339());
                inner.backups_created += created_count;
                GameplayWatcherStatus {
                    active: inner.active,
                    game_ids: inner.game_ids.clone(),
                    game_names: inner.game_names.clone(),
                    interval_minutes: inner.interval_minutes,
                    last_check_at: inner.last_check_at.clone(),
                    backups_created: inner.backups_created,
                }
            };

            let _ = app.emit("gameplay-backup-event", status);
        }
    });

    let mut inner = state.watcher.lock().unwrap();
    inner.task_handle = Some(handle);

    storage::append_log(
        "gameplay",
        "info",
        "Gameplay Backup started",
        &format!(
            "Watching {} game(s) every {} min.",
            inner.game_names.len(),
            interval
        ),
    );

    Ok(GameplayWatcherStatus {
        active: inner.active,
        game_ids: inner.game_ids.clone(),
        game_names: inner.game_names.clone(),
        interval_minutes: inner.interval_minutes,
        last_check_at: inner.last_check_at.clone(),
        backups_created: inner.backups_created,
    })
}

#[tauri::command]
pub fn stop_gameplay_backup(state: State<'_, AppState>) -> GameplayWatcherStatus {
    let mut inner = state.watcher.lock().unwrap();
    if let Some(h) = inner.task_handle.take() {
        h.abort();
    }
    inner.active = false;
    storage::append_log("gameplay", "info", "Gameplay Backup stopped", "Watcher stopped by user.");
    GameplayWatcherStatus {
        active: false,
        game_ids: inner.game_ids.clone(),
        game_names: inner.game_names.clone(),
        interval_minutes: inner.interval_minutes,
        last_check_at: inner.last_check_at.clone(),
        backups_created: inner.backups_created,
    }
}

#[tauri::command]
pub fn get_gameplay_status(state: State<'_, AppState>) -> GameplayWatcherStatus {
    let inner = state.watcher.lock().unwrap();
    GameplayWatcherStatus {
        active: inner.active,
        game_ids: inner.game_ids.clone(),
        game_names: inner.game_names.clone(),
        interval_minutes: inner.interval_minutes,
        last_check_at: inner.last_check_at.clone(),
        backups_created: inner.backups_created,
    }
}

#[tauri::command]
pub fn detect_cloud_providers() -> Vec<CloudProviderInfo> {
    synclink::detect_cloud_providers()
}

#[tauri::command]
pub fn list_sync_links() -> Vec<SyncLinkRecord> {
    synclink::list_sync_links()
}

#[tauri::command]
pub fn link_game_save(
    game_id: String,
    game_name: String,
    original_path: String,
    cloud_root: String,
    provider_name: String,
) -> Result<SyncLinkRecord, String> {
    synclink::link_game_save(&game_id, &game_name, &original_path, &cloud_root, &provider_name)
}

#[tauri::command]
pub fn unlink_game_save(record_id: String, keep_cloud_copy: bool) -> Result<(), String> {
    synclink::unlink_game_save(&record_id, keep_cloud_copy)
}

#[tauri::command]
pub fn relink_from_cloud(
    cloud_folder: String,
    target_original_path: String,
    game_name: String,
    provider_name: String,
) -> Result<SyncLinkRecord, String> {
    synclink::relink_from_cloud(&cloud_folder, &target_original_path, &game_name, &provider_name)
}

#[tauri::command]
pub fn list_drives() -> Vec<DriveInfo> {
    spreader::list_drives()
}

#[tauri::command]
pub fn check_launchers() -> LauncherStatus {
    spreader::check_launchers()
}

#[tauri::command]
pub fn scan_installed_games() -> Vec<InstalledGame> {
    spreader::scan_installed_games()
}

#[tauri::command]
pub fn list_moved_games() -> Vec<MovedGameRecord> {
    storage::load_moved_games()
}

#[tauri::command]
pub fn move_game_to_drive(
    game_name: String,
    store: String,
    original_path: String,
    target_drive: String,
) -> Result<MovedGameRecord, String> {
    spreader::move_game_to_drive(&game_name, &store, &original_path, &target_drive)
}

#[tauri::command]
pub fn undo_move_game(record_id: String) -> Result<(), String> {
    spreader::undo_move_game(&record_id)
}

#[tauri::command]
pub fn list_scheduled_tasks() -> Vec<ScheduledTaskConfig> {
    storage::load_scheduled_tasks()
}

#[tauri::command]
pub fn save_scheduled_task(task: ScheduledTaskConfig) -> Result<Vec<ScheduledTaskConfig>, String> {
    scheduler::save_task(task)
}

#[tauri::command]
pub fn delete_scheduled_task(id: String) -> Result<Vec<ScheduledTaskConfig>, String> {
    scheduler::delete_task(&id)
}

#[tauri::command]
pub fn run_scheduled_task_now(id: String) -> Result<usize, String> {
    scheduler::run_task_now(&id)
}

#[tauri::command]
pub fn list_custom_rules() -> Vec<GameRule> {
    storage::load_custom_rules()
}

#[tauri::command]
pub fn save_custom_rule(mut rule: GameRule) -> Result<Vec<GameRule>, String> {
    if rule.id.is_empty() {
        rule.id = manifest::slugify_id(&rule.name);
    }
    rule.is_official = false;
    let mut rules = storage::load_custom_rules();
    if let Some(pos) = rules
        .iter()
        .position(|r| r.id == rule.id || r.name.eq_ignore_ascii_case(&rule.name))
    {
        rules[pos] = rule.clone();
    } else {
        rules.push(rule.clone());
    }
    storage::save_custom_rules(&rules)?;
    storage::append_log(
        "rules",
        "success",
        &format!("Saved custom rule: {}", rule.name),
        &format!("{} dirs, {} registry keys", rule.directories.len(), rule.registry_keys.len()),
    );
    Ok(rules)
}

#[tauri::command]
pub fn delete_custom_rule(id: String) -> Result<Vec<GameRule>, String> {
    let mut rules = storage::load_custom_rules();
    rules.retain(|r| r.id != id);
    storage::save_custom_rules(&rules)?;
    Ok(rules)
}

#[tauri::command]
pub fn get_settings() -> AppSettings {
    storage::load_settings()
}

#[tauri::command]
pub fn save_settings(settings: AppSettings) -> Result<AppSettings, String> {
    storage::save_settings(&settings)?;
    storage::append_log("settings", "info", "Settings updated", "Preferences saved.");
    Ok(settings)
}

#[tauri::command]
pub fn get_logs() -> Vec<TaskLogEntry> {
    storage::load_logs()
}

#[tauri::command]
pub fn clear_logs() -> Result<(), String> {
    storage::clear_logs()
}
