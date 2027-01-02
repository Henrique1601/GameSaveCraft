export interface DirectoryRule {
  path_template: string;
  include_globs: string[];
  exclude_globs: string[];
  recursive: boolean;
}

export interface RegistryRule {
  hive: string;
  key_path: string;
  values: string[];
}

export interface GameRule {
  id: string;
  name: string;
  is_official: boolean;
  steam_id?: number | null;
  gog_id?: number | null;
  store_tags: string[];
  directories: DirectoryRule[];
  registry_keys: RegistryRule[];
  backup_warning?: string | null;
  restore_warning?: string | null;
  install_dir?: string | null;
  install_dirs?: string[];
}

export interface ResolvedSavePath {
  path: string;
  template: string;
  size_bytes: number;
  file_count: number;
  last_modified?: string | null;
  is_junction: boolean;
  junction_target?: string | null;
  include_globs: string[];
  exclude_globs: string[];
  recursive: boolean;
}

export interface ResolvedRegistryKey {
  hive: string;
  key_path: string;
  value_count: number;
  values: string[];
}

export interface DetectedGame {
  id: string;
  name: string;
  is_official: boolean;
  store: string;
  steam_id?: number | null;
  total_size_bytes: number;
  file_count: number;
  last_modified?: string | null;
  resolved_paths: ResolvedSavePath[];
  resolved_registry: ResolvedRegistryKey[];
  backup_warning?: string | null;
  restore_warning?: string | null;
  is_linked: boolean;
  link_target?: string | null;
  snapshot_count: number;
  last_backup_at?: string | null;
}

export interface BackupSnapshot {
  id: string;
  game_id: string;
  game_name: string;
  created_at: string;
  size_bytes: number;
  compressed_size_bytes: number;
  file_count: number;
  registry_count: number;
  archive_path: string;
  sha256: string;
  note?: string | null;
  source: string;
  encrypted?: boolean;
  deduplicated?: boolean;
  codec?: string;
}

export interface SnapshotFileDiff {
  archive_entry: string;
  target_path: string;
  archive_size: number;
  disk_size?: number | null;
  status: string;
}

export interface SaveProfile {
  id: string;
  game_id: string;
  game_name: string;
  name: string;
  created_at: string;
  archive_path: string;
  file_count: number;
  size_bytes: number;
}

export interface CloudProviderInfo {
  id: string;
  name: string;
  path?: string | null;
  detected: boolean;
}

export interface SyncLinkRecord {
  id: string;
  game_id: string;
  game_name: string;
  original_path: string;
  cloud_path: string;
  provider_name: string;
  created_at: string;
  status: string;
}

export interface CloudRelinkCandidate {
  game_name: string;
  cloud_path: string;
  suggested_target_path?: string | null;
  already_linked: boolean;
}

export interface SyncToolStatus {
  git_available: boolean;
  rclone_available: boolean;
}

export interface DriveInfo {
  mount_point: string;
  label: string;
  total_bytes: number;
  available_bytes: number;
}

export interface InstalledGame {
  id: string;
  name: string;
  store: string;
  install_path: string;
  size_bytes: number;
  is_moved: boolean;
  moved_target?: string | null;
}

export interface MovedGameRecord {
  id: string;
  name: string;
  store: string;
  original_path: string;
  target_path: string;
  moved_at: string;
}

export interface ScheduledTaskConfig {
  id: string;
  name: string;
  enabled: boolean;
  schedule_type: string;
  time_hhmm: string;
  interval_minutes: number;
  days_of_week: string[];
  all_detected: boolean;
  game_ids: string[];
  destination_dir?: string | null;
  last_run_at?: string | null;
}

export type AppLanguage = "pt-BR" | "en" | "es";

export interface AppSettings {
  backup_dir: string;
  compression_level: number;
  max_snapshots_per_game: number;
  portable_mode: boolean;
  auto_scan_on_startup: boolean;
  pre_restore_backup: boolean;
  ignored_game_ids: string[];
  manifest_url: string;
  gameplay_interval_minutes: number;
  language: AppLanguage;
  minimize_to_tray: boolean;
  auto_backup_on_exit: boolean;
  git_sync_remote?: string | null;
  rclone_remote?: string | null;
  compression_codec: "zstd" | "deflate" | "store";
  deduplicate_blobs: boolean;
  encryption_enabled: boolean;
  guardian_enabled: boolean;
  detect_steamemu: boolean;
  custom_scan_roots?: string[];
  auto_check_updates?: boolean;
}

export interface TaskLogEntry {
  id: string;
  timestamp: string;
  category: string;
  level: string;
  title: string;
  details: string;
}

export interface GsbaPreview {
  archive_path: string;
  file_count: number;
  total_size_bytes: number;
  detected_entries: string[];
  sample_files: string[];
  engine: string;
}

export interface GsbaBatchItemResult {
  path: string;
  success: boolean;
  message: string;
  snapshot_id?: string | null;
}

export interface GsbaBatchResult {
  total: number;
  succeeded: number;
  failed: number;
  items: GsbaBatchItemResult[];
}

export interface ManifestStatus {
  total_games: number;
  source: string;
  last_updated?: string | null;
  cache_path: string;
}

export interface LauncherStatus {
  steam_running: boolean;
  epic_running: boolean;
}

export interface GameplayWatcherStatus {
  active: boolean;
  game_ids: string[];
  game_names: string[];
  interval_minutes: number;
  last_check_at?: string | null;
  backups_created: number;
}

export interface ExitWatcherStatus {
  active: boolean;
  watched_games_count: number;
  last_detected_game?: string | null;
  backups_created: number;
}

export interface AppUpdateInfo {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_url: string;
  notes: string;
  asset_name?: string | null;
  download_url?: string | null;
  asset_size?: number;
}

export interface UpdateDownloadProgress {
  downloaded_bytes: number;
  total_bytes: number;
  percent: number;
}

export interface SaveHealthReport {
  game_id: string;
  game_name: string;
  status: "healthy" | "warning" | "critical";
  issues: string[];
  zero_byte_count: number;
  locked_count: number;
  size_drop_percent?: number | null;
}

export interface MigrationCandidate {
  label: string;
  path: string;
  exists: boolean;
  file_count: number;
}

export interface CasStats {
  total_blobs: number;
  total_bytes_on_disk: number;
  total_logical_bytes: number;
  saved_bytes: number;
}

export interface EncryptionStatus {
  enabled: boolean;
  unlocked: boolean;
}

export interface BatchLinkRequest {
  game_id: string;
  game_name: string;
  original_path: string;
}

export interface BatchRelinkRequest {
  cloud_folder: string;
  target_original_path: string;
  game_name: string;
}

export interface BatchSyncItemResult {
  name: string;
  success: boolean;
  message: string;
}

export interface BatchSyncResult {
  total: number;
  succeeded: number;
  failed: number;
  items: BatchSyncItemResult[];
}

export type ViewId =
  | "dashboard"
  | "backup"
  | "restore"
  | "synclink"
  | "mover"
  | "scheduled"
  | "rules"
  | "settings";
