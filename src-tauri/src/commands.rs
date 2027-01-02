use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::Utc;
use serde::Deserialize;
use sysinfo::System;
use tauri::{AppHandle, Emitter, State};
use tokio::task::JoinHandle;

use crate::models::{
    AppSettings, AppUpdateInfo, BackupSnapshot, BatchLinkRequest, BatchRelinkRequest,
    BatchSyncResult, CasStats, CloudProviderInfo, CloudRelinkCandidate, DetectedGame, DriveInfo,
    EncryptionStatus, ExitWatcherStatus, GameRule, GameplayWatcherStatus, GsbaBatchResult,
    GsbaPreview, InstalledGame, LauncherStatus, ManifestStatus, MigrationCandidate,
    MovedGameRecord, SaveHealthReport, SaveProfile, ScheduledTaskConfig, SnapshotFileDiff,
    SyncLinkRecord, SyncToolStatus, TaskLogEntry,
};
use crate::{backup, guardian, manifest, migrator, profiles, scanner, scheduler, spreader, storage, synclink};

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

pub struct ExitWatcherInner {
    pub active: bool,
    pub watched_games_count: usize,
    pub last_detected_game: Option<String>,
    pub backups_created: usize,
    pub task_handle: Option<JoinHandle<()>>,
}

impl Default for ExitWatcherInner {
    fn default() -> Self {
        Self {
            active: false,
            watched_games_count: 0,
            last_detected_game: None,
            backups_created: 0,
            task_handle: None,
        }
    }
}

pub struct AppState {
    pub watcher: Arc<Mutex<WatcherInner>>,
    pub exit_watcher: Arc<Mutex<ExitWatcherInner>>,
    pub master_password: Arc<Mutex<Option<String>>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            watcher: Arc::new(Mutex::new(WatcherInner::default())),
            exit_watcher: Arc::new(Mutex::new(ExitWatcherInner::default())),
            master_password: Arc::new(Mutex::new(None)),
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
    state: State<'_, AppState>,
    game_ids: Vec<String>,
    note: Option<String>,
) -> Result<Vec<BackupSnapshot>, String> {
    let pwd = state.master_password.lock().unwrap().clone();
    backup::create_backups_with_password(&game_ids, "native", note, None, pwd.as_deref())
}

#[tauri::command]
pub fn list_snapshots() -> Vec<BackupSnapshot> {
    storage::load_snapshots()
}

#[tauri::command]
pub fn inspect_snapshot_diff(
    state: State<'_, AppState>,
    snapshot_id: String,
) -> Result<Vec<SnapshotFileDiff>, String> {
    let pwd = state.master_password.lock().unwrap().clone();
    backup::inspect_snapshot_diff(&snapshot_id, pwd.as_deref())
}

#[tauri::command]
pub fn restore_snapshot(
    state: State<'_, AppState>,
    snapshot_id: String,
    create_pre_restore: Option<bool>,
) -> Result<String, String> {
    let pwd = state.master_password.lock().unwrap().clone();
    backup::restore_snapshot_selective(&snapshot_id, Vec::new(), create_pre_restore, pwd.as_deref())
}

#[tauri::command]
pub fn restore_snapshot_selective(
    state: State<'_, AppState>,
    snapshot_id: String,
    selected_entries: Vec<String>,
    create_pre_restore: Option<bool>,
) -> Result<String, String> {
    let pwd = state.master_password.lock().unwrap().clone();
    backup::restore_snapshot_selective(&snapshot_id, selected_entries, create_pre_restore, pwd.as_deref())
}

#[tauri::command]
pub fn check_game_health(game_id: String) -> Result<SaveHealthReport, String> {
    let games = scanner::scan_games();
    let game = games
        .iter()
        .find(|g| g.id == game_id)
        .ok_or_else(|| "Game not found".to_string())?;
    Ok(guardian::inspect_game_health(game))
}

#[tauri::command]
pub fn check_all_health() -> Vec<SaveHealthReport> {
    scanner::scan_games()
        .iter()
        .map(guardian::inspect_game_health)
        .collect()
}

#[tauri::command]
pub fn get_cas_stats() -> CasStats {
    backup::compute_cas_stats()
}

#[tauri::command]
pub fn set_master_password(
    state: State<'_, AppState>,
    password: String,
) -> Result<EncryptionStatus, String> {
    if password.is_empty() {
        return Err("Master password cannot be empty".to_string());
    }
    *state.master_password.lock().unwrap() = Some(password);
    let settings = storage::load_settings();
    Ok(EncryptionStatus {
        enabled: settings.encryption_enabled,
        unlocked: true,
    })
}

#[tauri::command]
pub fn clear_master_password(state: State<'_, AppState>) -> EncryptionStatus {
    *state.master_password.lock().unwrap() = None;
    let settings = storage::load_settings();
    EncryptionStatus {
        enabled: settings.encryption_enabled,
        unlocked: false,
    }
}

#[tauri::command]
pub fn get_encryption_status(state: State<'_, AppState>) -> EncryptionStatus {
    let unlocked = state.master_password.lock().unwrap().is_some();
    let settings = storage::load_settings();
    EncryptionStatus {
        enabled: settings.encryption_enabled,
        unlocked,
    }
}

#[tauri::command]
pub fn export_save_bundle(game_id: String, dest_path: String) -> Result<String, String> {
    backup::export_save_bundle(&game_id, &dest_path)
}

#[tauri::command]
pub fn import_save_bundle(
    bundle_path: String,
    restore_immediately: Option<bool>,
) -> Result<String, String> {
    backup::import_save_bundle(&bundle_path, restore_immediately.unwrap_or(false))
}

#[tauri::command]
pub fn list_migration_targets(game_id: String) -> Result<Vec<MigrationCandidate>, String> {
    migrator::list_migration_targets(&game_id)
}

#[tauri::command]
pub fn migrate_save_folder(
    source_path: String,
    target_path: String,
    game_name: String,
) -> Result<String, String> {
    migrator::migrate_save_folder(&source_path, &target_path, &game_name)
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
pub fn import_gsba(
    path: String,
    target_dir: Option<String>,
    convert_to_snapshot: Option<bool>,
) -> Result<String, String> {
    let (msg, _snap_id) =
        backup::import_gsba(&path, target_dir, convert_to_snapshot.unwrap_or(true))?;
    Ok(msg)
}

#[tauri::command]
pub fn scan_gsba_folder(folder: String) -> Vec<String> {
    backup::scan_gsba_folder(&folder)
}

#[tauri::command]
pub fn import_gsba_batch(
    paths: Vec<String>,
    target_dir: Option<String>,
    convert_to_snapshots: bool,
) -> GsbaBatchResult {
    backup::import_gsba_batch(paths, target_dir, convert_to_snapshots)
}

#[tauri::command]
pub fn list_profiles(game_id: Option<String>) -> Vec<SaveProfile> {
    profiles::list_profiles(game_id.as_deref())
}

#[tauri::command]
pub fn create_profile(game_id: String, profile_name: String) -> Result<SaveProfile, String> {
    profiles::create_profile(&game_id, &profile_name)
}

#[tauri::command]
pub fn switch_profile(profile_id: String) -> Result<String, String> {
    profiles::switch_profile(&profile_id)
}

#[tauri::command]
pub fn delete_profile(profile_id: String) -> Result<(), String> {
    profiles::delete_profile(&profile_id)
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
        let initial = scanner::scan_games();
        for g in initial.iter().filter(|g| game_ids.contains(&g.id)) {
            fingerprints.insert(g.id.clone(), backup::compute_fingerprint(g));
        }

        let mut ticker = tokio::time::interval(Duration::from_secs(interval as u64 * 60));
        ticker.tick().await;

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
        &format!("Watching {} game(s) every {} min.", inner.game_names.len(), interval),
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
pub fn start_exit_watcher(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<ExitWatcherStatus, String> {
    let installed = spreader::scan_installed_games();
    let watch_map: Vec<(String, String, String)> = installed
        .into_iter()
        .map(|g| (manifest::slugify_id(&g.name), g.name, g.install_path.to_lowercase()))
        .collect();

    {
        let mut inner = state.exit_watcher.lock().unwrap();
        if let Some(h) = inner.task_handle.take() {
            h.abort();
        }
        inner.active = true;
        inner.watched_games_count = watch_map.len();
    }

    let exit_arc = Arc::clone(&state.exit_watcher);
    let handle = tokio::spawn(async move {
        let mut running_ids: HashSet<String> = HashSet::new();
        let mut sys = System::new();
        let mut ticker = tokio::time::interval(Duration::from_secs(5));

        loop {
            ticker.tick().await;
            sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
            let mut currently_running: HashSet<String> = HashSet::new();
            let mut name_by_id: HashMap<String, String> = HashMap::new();

            for proc_ in sys.processes().values() {
                if let Some(exe) = proc_.exe() {
                    let exe_lower = exe.to_string_lossy().to_lowercase();
                    for (id, name, install_lower) in &watch_map {
                        if !install_lower.is_empty() && exe_lower.starts_with(install_lower) {
                            currently_running.insert(id.clone());
                            name_by_id.insert(id.clone(), name.clone());
                        }
                    }
                }
            }

            // Detect games that just closed
            let closed: Vec<String> = running_ids
                .difference(&currently_running)
                .cloned()
                .collect();

            if !closed.is_empty() {
                let created = backup::create_backups(
                    &closed,
                    "on_exit",
                    Some("Auto-backup on game exit".to_string()),
                    None,
                )
                .map(|v| v.len())
                .unwrap_or(0);

                let status = {
                    let mut inner = exit_arc.lock().unwrap();
                    inner.backups_created += created;
                    if let Some(first) = closed.first() {
                        inner.last_detected_game = name_by_id.get(first).cloned().or_else(|| Some(first.clone()));
                    }
                    ExitWatcherStatus {
                        active: inner.active,
                        watched_games_count: inner.watched_games_count,
                        last_detected_game: inner.last_detected_game.clone(),
                        backups_created: inner.backups_created,
                    }
                };
                let _ = app.emit("exit-watcher-event", status);
            }

            running_ids = currently_running;
        }
    });

    let mut inner = state.exit_watcher.lock().unwrap();
    inner.task_handle = Some(handle);
    Ok(ExitWatcherStatus {
        active: inner.active,
        watched_games_count: inner.watched_games_count,
        last_detected_game: inner.last_detected_game.clone(),
        backups_created: inner.backups_created,
    })
}

#[tauri::command]
pub fn stop_exit_watcher(state: State<'_, AppState>) -> ExitWatcherStatus {
    let mut inner = state.exit_watcher.lock().unwrap();
    if let Some(h) = inner.task_handle.take() {
        h.abort();
    }
    inner.active = false;
    ExitWatcherStatus {
        active: false,
        watched_games_count: inner.watched_games_count,
        last_detected_game: inner.last_detected_game.clone(),
        backups_created: inner.backups_created,
    }
}

#[tauri::command]
pub fn get_exit_watcher_status(state: State<'_, AppState>) -> ExitWatcherStatus {
    let inner = state.exit_watcher.lock().unwrap();
    ExitWatcherStatus {
        active: inner.active,
        watched_games_count: inner.watched_games_count,
        last_detected_game: inner.last_detected_game.clone(),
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
pub fn scan_cloud_relinkable(cloud_root: String) -> Vec<CloudRelinkCandidate> {
    synclink::scan_cloud_relinkable(&cloud_root)
}

#[tauri::command]
pub fn check_sync_tools() -> SyncToolStatus {
    synclink::check_sync_tools()
}

#[tauri::command]
pub fn sync_with_git(remote_url: String) -> Result<String, String> {
    synclink::sync_backup_dir_with_git(&remote_url)
}

#[tauri::command]
pub fn sync_with_rclone(remote_target: String) -> Result<String, String> {
    synclink::sync_backup_dir_with_rclone(&remote_target)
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
pub fn link_game_saves_batch(
    items: Vec<BatchLinkRequest>,
    cloud_root: String,
    provider_name: String,
) -> BatchSyncResult {
    synclink::link_game_saves_batch(items, &cloud_root, &provider_name)
}

#[tauri::command]
pub fn unlink_game_saves_batch(
    record_ids: Vec<String>,
    keep_cloud_copy: bool,
) -> BatchSyncResult {
    synclink::unlink_game_saves_batch(record_ids, keep_cloud_copy)
}

#[tauri::command]
pub fn relink_from_cloud_batch(
    items: Vec<BatchRelinkRequest>,
    provider_name: String,
) -> BatchSyncResult {
    synclink::relink_from_cloud_batch(items, &provider_name)
}

#[tauri::command]
pub fn add_scan_roots(roots: Vec<String>) -> Result<AppSettings, String> {
    let mut settings = storage::load_settings();
    for r in roots {
        let trimmed = r.trim().to_string();
        if trimmed.is_empty() {
            continue;
        }
        if !settings
            .custom_scan_roots
            .iter()
            .any(|existing| existing.eq_ignore_ascii_case(&trimmed))
        {
            settings.custom_scan_roots.push(trimmed);
        }
    }
    storage::save_settings(&settings)?;
    storage::append_log(
        "scan",
        "info",
        "Scan roots updated",
        &format!("{} custom root(s) configured", settings.custom_scan_roots.len()),
    );
    Ok(settings)
}

#[tauri::command]
pub fn remove_scan_root(root: String) -> Result<AppSettings, String> {
    let mut settings = storage::load_settings();
    settings
        .custom_scan_roots
        .retain(|r| !r.eq_ignore_ascii_case(root.trim()));
    storage::save_settings(&settings)?;
    Ok(settings)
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

#[derive(Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
}

#[tauri::command]
pub async fn check_app_update() -> Result<AppUpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .user_agent("GameSaveCraft/2.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get("https://api.github.com/repos/Henrique1601/GameSaveCraft/releases/latest")
        .send()
        .await
        .map_err(|e| format!("Failed checking GitHub Releases: {e}"))?;

    if !resp.status().is_success() {
        return Ok(AppUpdateInfo {
            current_version: current.clone(),
            latest_version: current,
            has_update: false,
            release_url: "https://github.com/Henrique1601/GameSaveCraft/releases".to_string(),
            notes: "No newer release published yet.".to_string(),
        });
    }

    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed reading release response: {e}"))?;
    let rel: GithubRelease = serde_json::from_str(&body)
        .map_err(|e| format!("Invalid release JSON: {e}"))?;
    let latest_clean = rel.tag_name.trim_start_matches('v').to_string();
    let has_update = latest_clean != current;

    Ok(AppUpdateInfo {
        current_version: current,
        latest_version: latest_clean,
        has_update,
        release_url: rel.html_url,
        notes: rel.body.unwrap_or_default(),
    })
}
