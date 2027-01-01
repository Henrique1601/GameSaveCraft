import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  AppUpdateInfo,
  BackupSnapshot,
  CloudProviderInfo,
  CloudRelinkCandidate,
  DetectedGame,
  DriveInfo,
  ExitWatcherStatus,
  GameRule,
  GameplayWatcherStatus,
  GsbaBatchResult,
  GsbaPreview,
  InstalledGame,
  LauncherStatus,
  ManifestStatus,
  MovedGameRecord,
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
      current_version: "1.0.0",
      latest_version: "1.0.0",
      has_update: false,
      release_url: "https://github.com/Henrique1601/GameSaveCraft/releases",
      notes: "",
    }),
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
