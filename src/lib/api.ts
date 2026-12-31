import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  BackupSnapshot,
  CloudProviderInfo,
  DetectedGame,
  DriveInfo,
  GameRule,
  GameplayWatcherStatus,
  GsbaPreview,
  InstalledGame,
  LauncherStatus,
  ManifestStatus,
  MovedGameRecord,
  ScheduledTaskConfig,
  SyncLinkRecord,
  TaskLogEntry,
} from "../types";

export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>, fallback?: T): Promise<T> {
  if (!isTauri()) {
    if (fallback !== undefined) return fallback;
    throw new Error("Tauri desktop runtime is not active. Run GameSaveCraft desktop app to execute this action.");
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
  restoreSnapshot: (snapshotId: string, createPreRestore?: boolean) =>
    safeInvoke<string>("restore_snapshot", {
      snapshotId,
      createPreRestore: createPreRestore ?? null,
    }),
  deleteSnapshot: (snapshotId: string) =>
    safeInvoke<void>("delete_snapshot", { snapshotId }),
  inspectGsba: (path: string) => safeInvoke<GsbaPreview>("inspect_gsba", { path }),
  importGsba: (path: string, targetDir?: string) =>
    safeInvoke<string>("import_gsba", { path, targetDir: targetDir ?? null }),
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
  detectCloudProviders: () =>
    safeInvoke<CloudProviderInfo[]>("detect_cloud_providers", undefined, []),
  listSyncLinks: () => safeInvoke<SyncLinkRecord[]>("list_sync_links", undefined, []),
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
  pickFolder: async (title = "Select Folder"): Promise<string | null> => {
    if (!isTauri()) return null;
    const selected = await open({ directory: true, multiple: false, title });
    return typeof selected === "string" ? selected : null;
  },
  pickGsbaFile: async (): Promise<string | null> => {
    if (!isTauri()) return null;
    const selected = await open({
      multiple: false,
      title: "Select Legacy .gsba Backup Archive",
      filters: [
        { name: "GameSave Manager Archive", extensions: ["gsba", "7z"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    return typeof selected === "string" ? selected : null;
  },
};
