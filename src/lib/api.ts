import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { open as openShell } from "@tauri-apps/plugin-shell";
import type {
  AppSettings,
  AppUpdateInfo,
  BackupSnapshot,
  BatchLinkRequest,
  BatchRelinkRequest,
  BatchSyncResult,
  CasStats,
  CloudProviderInfo,
  CloudRelinkCandidate,
  DetectedGame,
  DriveInfo,
  EncryptionStatus,
  ExitWatcherStatus,
  GameRule,
  GameplayWatcherStatus,
  GsbaBatchResult,
  GsbaPreview,
  InstalledGame,
  LauncherStatus,
  ManifestStatus,
  MigrationCandidate,
  MovedGameRecord,
  SaveHealthReport,
  SaveProfile,
  ScheduledTaskConfig,
  SnapshotFileDiff,
  SyncLinkRecord,
  SyncToolStatus,
  TaskLogEntry,
} from "../types";

export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>, fallback?: T): Promise<T> {
  if (!isTauri()) {
    if (fallback !== undefined) return fallback;
    throw new Error("Tauri desktop runtime is not active.");
  }
  return invoke<T>(cmd, args);
}

const DEFAULT_SETTINGS: AppSettings = {
  backup_dir: "C:\\Users\\Demo\\Documents\\GameSaveCraft Backups",
  compression_level: 6,
  max_snapshots_per_game: 10,
  portable_mode: false,
  auto_scan_on_startup: true,
  pre_restore_backup: true,
  ignored_game_ids: [],
  manifest_url:
    "https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/refs/heads/data/data/manifest.yaml",
  gameplay_interval_minutes: 5,
  language: "pt-BR",
  minimize_to_tray: true,
  auto_backup_on_exit: false,
  git_sync_remote: null,
  rclone_remote: null,
  compression_codec: "zstd",
  deduplicate_blobs: true,
  encryption_enabled: false,
  guardian_enabled: true,
  detect_steamemu: true,
  custom_scan_roots: [],
  auto_check_updates: true,
};

export const api = {
  getManifestStatus: () =>
    safeInvoke<ManifestStatus>("get_manifest_status", undefined, {
      total_games: 42,
      source: "Browser Preview Mode",
      last_updated: null,
      cache_path: "",
    }),
  syncManifest: () => safeInvoke<ManifestStatus>("sync_manifest"),
  scanGames: () => safeInvoke<DetectedGame[]>("scan_games", undefined, []),
  createBackups: (gameIds: string[], note?: string) =>
    safeInvoke<BackupSnapshot[]>("create_backups", { gameIds, note: note ?? null }),
  listSnapshots: () => safeInvoke<BackupSnapshot[]>("list_snapshots", undefined, []),
  inspectSnapshotDiff: (snapshotId: string) =>
    safeInvoke<SnapshotFileDiff[]>("inspect_snapshot_diff", { snapshotId }, []),
  restoreSnapshot: (snapshotId: string, createPreRestore?: boolean) =>
    safeInvoke<string>("restore_snapshot", {
      snapshotId,
      createPreRestore: createPreRestore ?? null,
    }),
  restoreSnapshotSelective: (
    snapshotId: string,
    selectedEntries: string[],
    createPreRestore?: boolean
  ) =>
    safeInvoke<string>("restore_snapshot_selective", {
      snapshotId,
      selectedEntries,
      createPreRestore: createPreRestore ?? null,
    }),
  deleteSnapshot: (snapshotId: string) =>
    safeInvoke<void>("delete_snapshot", { snapshotId }),
  checkGameHealth: (gameId: string) =>
    safeInvoke<SaveHealthReport>("check_game_health", { gameId }),
  checkAllHealth: () =>
    safeInvoke<SaveHealthReport[]>("check_all_health", undefined, []),
  getCasStats: () =>
    safeInvoke<CasStats>("get_cas_stats", undefined, {
      total_blobs: 0,
      total_bytes_on_disk: 0,
      total_logical_bytes: 0,
      saved_bytes: 0,
    }),
  setMasterPassword: (password: string) =>
    safeInvoke<EncryptionStatus>("set_master_password", { password }),
  clearMasterPassword: () =>
    safeInvoke<EncryptionStatus>("clear_master_password"),
  getEncryptionStatus: () =>
    safeInvoke<EncryptionStatus>("get_encryption_status", undefined, {
      enabled: false,
      unlocked: false,
    }),
  exportSaveBundle: (gameId: string, destPath: string) =>
    safeInvoke<string>("export_save_bundle", { gameId, destPath }),
  importSaveBundle: (bundlePath: string, restoreImmediately = false) =>
    safeInvoke<string>("import_save_bundle", { bundlePath, restoreImmediately }),
  listMigrationTargets: (gameId: string) =>
    safeInvoke<MigrationCandidate[]>("list_migration_targets", { gameId }, []),
  migrateSaveFolder: (sourcePath: string, targetPath: string, gameName: string) =>
    safeInvoke<string>("migrate_save_folder", { sourcePath, targetPath, gameName }),
  saveBundleFile: async (defaultName: string): Promise<string | null> => {
    if (!isTauri()) return null;
    const selected = await save({
      defaultPath: `${defaultName}.gscbundle`,
      filters: [{ name: "GameSaveCraft Bundle", extensions: ["gscbundle"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  pickBundleFile: async (): Promise<string | null> => {
    if (!isTauri()) return null;
    const selected = await open({
      multiple: false,
      title: "Select Portable .gscbundle",
      filters: [{ name: "GameSaveCraft Bundle", extensions: ["gscbundle", "zip"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  inspectGsba: (path: string) => safeInvoke<GsbaPreview>("inspect_gsba", { path }),
  importGsba: (path: string, targetDir?: string, convertToSnapshot = true) =>
    safeInvoke<string>("import_gsba", {
      path,
      targetDir: targetDir ?? null,
      convertToSnapshot,
    }),
  scanGsbaFolder: (folder: string) =>
    safeInvoke<string[]>("scan_gsba_folder", { folder }, []),
  importGsbaBatch: (
    paths: string[],
    targetDir?: string,
    convertToSnapshots = true
  ) =>
    safeInvoke<GsbaBatchResult>("import_gsba_batch", {
      paths,
      targetDir: targetDir ?? null,
      convertToSnapshots,
    }),
  listProfiles: (gameId?: string) =>
    safeInvoke<SaveProfile[]>("list_profiles", { gameId: gameId ?? null }, []),
  createProfile: (gameId: string, profileName: string) =>
    safeInvoke<SaveProfile>("create_profile", { gameId, profileName }),
  switchProfile: (profileId: string) =>
    safeInvoke<string>("switch_profile", { profileId }),
  deleteProfile: (profileId: string) =>
    safeInvoke<void>("delete_profile", { profileId }),
  startGameplayBackup: (gameIds: string[], intervalMinutes: number) =>
    safeInvoke<GameplayWatcherStatus>("start_gameplay_backup", {
      gameIds,
      intervalMinutes,
    }),
  stopGameplayBackup: () => safeInvoke<GameplayWatcherStatus>("stop_gameplay_backup"),
  getGameplayStatus: () =>
    safeInvoke<GameplayWatcherStatus>("get_gameplay_status", undefined, {
      active: false,
      game_ids: [],
      game_names: [],
      interval_minutes: 5,
      last_check_at: null,
      backups_created: 0,
    }),
  startExitWatcher: () => safeInvoke<ExitWatcherStatus>("start_exit_watcher"),
  stopExitWatcher: () => safeInvoke<ExitWatcherStatus>("stop_exit_watcher"),
  getExitWatcherStatus: () =>
    safeInvoke<ExitWatcherStatus>("get_exit_watcher_status", undefined, {
      active: false,
      watched_games_count: 0,
      last_detected_game: null,
      backups_created: 0,
    }),
  detectCloudProviders: () =>
    safeInvoke<CloudProviderInfo[]>("detect_cloud_providers", undefined, []),
  listSyncLinks: () => safeInvoke<SyncLinkRecord[]>("list_sync_links", undefined, []),
  scanCloudRelinkable: (cloudRoot: string) =>
    safeInvoke<CloudRelinkCandidate[]>("scan_cloud_relinkable", { cloudRoot }, []),
  checkSyncTools: () =>
    safeInvoke<SyncToolStatus>("check_sync_tools", undefined, {
      git_available: false,
      rclone_available: false,
    }),
  syncWithGit: (remoteUrl: string) =>
    safeInvoke<string>("sync_with_git", { remoteUrl }),
  syncWithRclone: (remoteTarget: string) =>
    safeInvoke<string>("sync_with_rclone", { remoteTarget }),
  linkGameSave: (
    gameId: string,
    gameName: string,
    originalPath: string,
    cloudRoot: string,
    providerName: string
  ) =>
    safeInvoke<SyncLinkRecord>("link_game_save", {
      gameId,
      gameName,
      originalPath,
      cloudRoot,
      providerName,
    }),
  unlinkGameSave: (recordId: string, keepCloudCopy: boolean) =>
    safeInvoke<void>("unlink_game_save", { recordId, keepCloudCopy }),
  relinkFromCloud: (
    cloudFolder: string,
    targetOriginalPath: string,
    gameName: string,
    providerName: string
  ) =>
    safeInvoke<SyncLinkRecord>("relink_from_cloud", {
      cloudFolder,
      targetOriginalPath,
      gameName,
      providerName,
    }),
  linkGameSavesBatch: (
    items: BatchLinkRequest[],
    cloudRoot: string,
    providerName: string
  ) =>
    safeInvoke<BatchSyncResult>("link_game_saves_batch", {
      items,
      cloudRoot,
      providerName,
    }),
  unlinkGameSavesBatch: (recordIds: string[], keepCloudCopy: boolean) =>
    safeInvoke<BatchSyncResult>("unlink_game_saves_batch", {
      recordIds,
      keepCloudCopy,
    }),
  relinkFromCloudBatch: (items: BatchRelinkRequest[], providerName: string) =>
    safeInvoke<BatchSyncResult>("relink_from_cloud_batch", {
      items,
      providerName,
    }),
  addScanRoots: (roots: string[]) =>
    safeInvoke<AppSettings>("add_scan_roots", { roots }),
  removeScanRoot: (root: string) =>
    safeInvoke<AppSettings>("remove_scan_root", { root }),
  pickMultipleFolders: async (title = "Select Game Folders"): Promise<string[]> => {
    if (!isTauri()) return [];
    const selected = await open({ directory: true, multiple: true, title });
    if (Array.isArray(selected)) return selected;
    if (typeof selected === "string") return [selected];
    return [];
  },
  listDrives: () => safeInvoke<DriveInfo[]>("list_drives", undefined, []),
  checkLaunchers: () =>
    safeInvoke<LauncherStatus>("check_launchers", undefined, {
      steam_running: false,
      epic_running: false,
    }),
  scanInstalledGames: () =>
    safeInvoke<InstalledGame[]>("scan_installed_games", undefined, []),
  listMovedGames: () => safeInvoke<MovedGameRecord[]>("list_moved_games", undefined, []),
  moveGameToDrive: (
    gameName: string,
    store: string,
    originalPath: string,
    targetDrive: string
  ) =>
    safeInvoke<MovedGameRecord>("move_game_to_drive", {
      gameName,
      store,
      originalPath,
      targetDrive,
    }),
  undoMoveGame: (recordId: string) =>
    safeInvoke<void>("undo_move_game", { recordId }),
  listScheduledTasks: () =>
    safeInvoke<ScheduledTaskConfig[]>("list_scheduled_tasks", undefined, []),
  saveScheduledTask: (task: ScheduledTaskConfig) =>
    safeInvoke<ScheduledTaskConfig[]>("save_scheduled_task", { task }),
  deleteScheduledTask: (id: string) =>
    safeInvoke<ScheduledTaskConfig[]>("delete_scheduled_task", { id }),
  runScheduledTaskNow: (id: string) =>
    safeInvoke<number>("run_scheduled_task_now", { id }),
  listCustomRules: () => safeInvoke<GameRule[]>("list_custom_rules", undefined, []),
  saveCustomRule: (rule: GameRule) =>
    safeInvoke<GameRule[]>("save_custom_rule", { rule }),
  deleteCustomRule: (id: string) =>
    safeInvoke<GameRule[]>("delete_custom_rule", { id }),
  getSettings: () => safeInvoke<AppSettings>("get_settings", undefined, DEFAULT_SETTINGS),
  saveSettings: (settings: AppSettings) =>
    safeInvoke<AppSettings>("save_settings", { settings }),
  getLogs: () => safeInvoke<TaskLogEntry[]>("get_logs", undefined, []),
  clearLogs: () => safeInvoke<void>("clear_logs"),
  checkAppUpdate: () =>
    safeInvoke<AppUpdateInfo>("check_app_update", undefined, {
      current_version: "3.2.0",
      latest_version: "3.2.0",
      has_update: false,
      release_url: "https://github.com/Henrique1601/GameSaveCraft/releases",
      notes: "",
      asset_name: null,
      download_url: null,
      asset_size: 0,
    }),
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string) =>
    safeInvoke<string>("download_and_install_update", { downloadUrl, assetName }),
  openExternalUrl: async (url: string) => {
    if (isTauri()) {
      await openShell(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  },
  pickFolder: async (title = "Select Folder"): Promise<string | null> => {
    if (!isTauri()) return null;
    const selected = await open({ directory: true, multiple: false, title });
    return typeof selected === "string" ? selected : null;
  },
  pickMultipleGsbaFiles: async (): Promise<string[]> => {
    if (!isTauri()) return [];
    const selected = await open({
      multiple: true,
      title: "Select Legacy .gsba Backup Archive(s)",
      filters: [
        { name: "GameSave Manager Archive", extensions: ["gsba", "7z"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (Array.isArray(selected)) return selected;
    if (typeof selected === "string") return [selected];
    return [];
  },
};
