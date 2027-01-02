use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DirectoryRule {
    pub path_template: String,
    #[serde(default)]
    pub include_globs: Vec<String>,
    #[serde(default)]
    pub exclude_globs: Vec<String>,
    #[serde(default = "default_true")]
    pub recursive: bool,
}

fn default_true() -> bool {
    true
}

fn default_language() -> String {
    "pt-BR".to_string()
}

fn default_codec() -> String {
    "zstd".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegistryRule {
    pub hive: String,
    pub key_path: String,
    #[serde(default)]
    pub values: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameRule {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub is_official: bool,
    pub steam_id: Option<u64>,
    pub gog_id: Option<u64>,
    #[serde(default)]
    pub store_tags: Vec<String>,
    #[serde(default)]
    pub directories: Vec<DirectoryRule>,
    #[serde(default)]
    pub registry_keys: Vec<RegistryRule>,
    pub backup_warning: Option<String>,
    pub restore_warning: Option<String>,
    pub install_dir: Option<String>,
    #[serde(default)]
    pub install_dirs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedSavePath {
    pub path: String,
    pub template: String,
    pub size_bytes: u64,
    pub file_count: usize,
    pub last_modified: Option<String>,
    pub is_junction: bool,
    pub junction_target: Option<String>,
    #[serde(default)]
    pub include_globs: Vec<String>,
    #[serde(default)]
    pub exclude_globs: Vec<String>,
    #[serde(default = "default_true")]
    pub recursive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedRegistryKey {
    pub hive: String,
    pub key_path: String,
    pub value_count: usize,
    #[serde(default)]
    pub values: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedGame {
    pub id: String,
    pub name: String,
    pub is_official: bool,
    pub store: String,
    pub steam_id: Option<u64>,
    pub total_size_bytes: u64,
    pub file_count: usize,
    pub last_modified: Option<String>,
    pub resolved_paths: Vec<ResolvedSavePath>,
    pub resolved_registry: Vec<ResolvedRegistryKey>,
    pub backup_warning: Option<String>,
    pub restore_warning: Option<String>,
    pub is_linked: bool,
    pub link_target: Option<String>,
    pub snapshot_count: usize,
    pub last_backup_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupSnapshot {
    pub id: String,
    pub game_id: String,
    pub game_name: String,
    pub created_at: String,
    pub size_bytes: u64,
    pub compressed_size_bytes: u64,
    pub file_count: usize,
    pub registry_count: usize,
    pub archive_path: String,
    pub sha256: String,
    pub note: Option<String>,
    pub source: String,
    #[serde(default)]
    pub encrypted: bool,
    #[serde(default)]
    pub deduplicated: bool,
    #[serde(default = "default_codec")]
    pub codec: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapshotFileDiff {
    pub archive_entry: String,
    pub target_path: String,
    pub archive_size: u64,
    pub disk_size: Option<u64>,
    pub status: String, // "unchanged" | "modified" | "missing_on_disk"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveProfile {
    pub id: String,
    pub game_id: String,
    pub game_name: String,
    pub name: String,
    pub created_at: String,
    pub archive_path: String,
    pub file_count: usize,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudProviderInfo {
    pub id: String,
    pub name: String,
    pub path: Option<String>,
    pub detected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncLinkRecord {
    pub id: String,
    pub game_id: String,
    pub game_name: String,
    pub original_path: String,
    pub cloud_path: String,
    pub provider_name: String,
    pub created_at: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudRelinkCandidate {
    pub game_name: String,
    pub cloud_path: String,
    pub suggested_target_path: Option<String>,
    pub already_linked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncToolStatus {
    pub git_available: bool,
    pub rclone_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveInfo {
    pub mount_point: String,
    pub label: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledGame {
    pub id: String,
    pub name: String,
    pub store: String,
    pub install_path: String,
    pub size_bytes: u64,
    pub is_moved: bool,
    pub moved_target: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MovedGameRecord {
    pub id: String,
    pub name: String,
    pub store: String,
    pub original_path: String,
    pub target_path: String,
    pub moved_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScheduledTaskConfig {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub schedule_type: String,
    pub time_hhmm: String,
    pub interval_minutes: u32,
    #[serde(default)]
    pub days_of_week: Vec<String>,
    pub all_detected: bool,
    #[serde(default)]
    pub game_ids: Vec<String>,
    pub destination_dir: Option<String>,
    pub last_run_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub backup_dir: String,
    pub compression_level: u32,
    pub max_snapshots_per_game: usize,
    pub portable_mode: bool,
    pub auto_scan_on_startup: bool,
    pub pre_restore_backup: bool,
    #[serde(default)]
    pub ignored_game_ids: Vec<String>,
    pub manifest_url: String,
    pub gameplay_interval_minutes: u32,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default)]
    pub auto_backup_on_exit: bool,
    #[serde(default)]
    pub git_sync_remote: Option<String>,
    #[serde(default)]
    pub rclone_remote: Option<String>,
    #[serde(default = "default_codec")]
    pub compression_codec: String,
    #[serde(default = "default_true")]
    pub deduplicate_blobs: bool,
    #[serde(default)]
    pub encryption_enabled: bool,
    #[serde(default = "default_true")]
    pub guardian_enabled: bool,
    #[serde(default = "default_true")]
    pub detect_steamemu: bool,
    #[serde(default)]
    pub custom_scan_roots: Vec<String>,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        let default_backup = dirs::document_dir()
            .or_else(dirs::home_dir)
            .map(|p| p.join("GameSaveCraft Backups"))
            .unwrap_or_else(|| std::path::PathBuf::from("./backups"));
        Self {
            backup_dir: default_backup.to_string_lossy().to_string(),
            compression_level: 6,
            max_snapshots_per_game: 10,
            portable_mode: false,
            auto_scan_on_startup: true,
            pre_restore_backup: true,
            ignored_game_ids: Vec::new(),
            manifest_url: "https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/refs/heads/data/data/manifest.yaml".to_string(),
            gameplay_interval_minutes: 5,
            language: default_language(),
            minimize_to_tray: true,
            auto_backup_on_exit: false,
            git_sync_remote: None,
            rclone_remote: None,
            compression_codec: default_codec(),
            deduplicate_blobs: true,
            encryption_enabled: false,
            guardian_enabled: true,
            detect_steamemu: true,
            custom_scan_roots: Vec::new(),
            auto_check_updates: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskLogEntry {
    pub id: String,
    pub timestamp: String,
    pub category: String,
    pub level: String,
    pub title: String,
    pub details: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GsbaPreview {
    pub archive_path: String,
    pub file_count: usize,
    pub total_size_bytes: u64,
    pub detected_entries: Vec<String>,
    pub sample_files: Vec<String>,
    pub engine: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GsbaBatchItemResult {
    pub path: String,
    pub success: bool,
    pub message: String,
    pub snapshot_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GsbaBatchResult {
    pub total: usize,
    pub succeeded: usize,
    pub failed: usize,
    pub items: Vec<GsbaBatchItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestStatus {
    pub total_games: usize,
    pub source: String,
    pub last_updated: Option<String>,
    pub cache_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LauncherStatus {
    pub steam_running: bool,
    pub epic_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameplayWatcherStatus {
    pub active: bool,
    pub game_ids: Vec<String>,
    pub game_names: Vec<String>,
    pub interval_minutes: u32,
    pub last_check_at: Option<String>,
    pub backups_created: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExitWatcherStatus {
    pub active: bool,
    pub watched_games_count: usize,
    pub last_detected_game: Option<String>,
    pub backups_created: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub notes: String,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    pub asset_size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateDownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveHealthReport {
    pub game_id: String,
    pub game_name: String,
    pub status: String, // "healthy" | "warning" | "critical"
    pub issues: Vec<String>,
    pub zero_byte_count: usize,
    pub locked_count: usize,
    pub size_drop_percent: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MigrationCandidate {
    pub label: String,
    pub path: String,
    pub exists: bool,
    pub file_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CasStats {
    pub total_blobs: usize,
    pub total_bytes_on_disk: u64,
    pub total_logical_bytes: u64,
    pub saved_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptionStatus {
    pub enabled: bool,
    pub unlocked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchLinkRequest {
    pub game_id: String,
    pub game_name: String,
    pub original_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchRelinkRequest {
    pub cloud_folder: String,
    pub target_original_path: String,
    pub game_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchSyncItemResult {
    pub name: String,
    pub success: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchSyncResult {
    pub total: usize,
    pub succeeded: usize,
    pub failed: usize,
    pub items: Vec<BatchSyncItemResult>,
}
