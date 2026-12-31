import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Sidebar } from "./components/Sidebar";
import { ToastContainer, type ToastMessage } from "./components/Toast";
import { api, isTauri } from "./lib/api";
import type {
  AppSettings,
  BackupSnapshot,
  CloudProviderInfo,
  DetectedGame,
  DriveInfo,
  GameRule,
  GameplayWatcherStatus,
  InstalledGame,
  LauncherStatus,
  ManifestStatus,
  MovedGameRecord,
  ScheduledTaskConfig,
  SyncLinkRecord,
  TaskLogEntry,
  ViewId,
} from "./types";
import { BackupView } from "./views/BackupView";
import { CustomRulesView } from "./views/CustomRulesView";
import { DashboardView } from "./views/DashboardView";
import { GameMoverView } from "./views/GameMoverView";
import { RestoreView } from "./views/RestoreView";
import { ScheduledView } from "./views/ScheduledView";
import { SettingsView } from "./views/SettingsView";
import { SyncLinkView } from "./views/SyncLinkView";

export function App() {
  const [view, setView] = useState<ViewId>("dashboard");
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [manifest, setManifest] = useState<ManifestStatus | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [detectedGames, setDetectedGames] = useState<DetectedGame[]>([]);
  const [snapshots, setSnapshots] = useState<BackupSnapshot[]>([]);
  const [providers, setProviders] = useState<CloudProviderInfo[]>([]);
  const [syncLinks, setSyncLinks] = useState<SyncLinkRecord[]>([]);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [launchers, setLaunchers] = useState<LauncherStatus>({
    steam_running: false,
    epic_running: false,
  });
  const [installedGames, setInstalledGames] = useState<InstalledGame[]>([]);
  const [movedGames, setMovedGames] = useState<MovedGameRecord[]>([]);
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTaskConfig[]>([]);
  const [customRules, setCustomRules] = useState<GameRule[]>([]);
  const [logs, setLogs] = useState<TaskLogEntry[]>([]);
  const [watcher, setWatcher] = useState<GameplayWatcherStatus>({
    active: false,
    game_ids: [],
    game_names: [],
    interval_minutes: 5,
    last_check_at: null,
    backups_created: 0,
  });

  const pushToast = useCallback((type: "success" | "error" | "info", text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [m, s, snaps, prov, links, dr, ln, moved, tasks, rules, lgs, w] =
        await Promise.all([
          api.getManifestStatus(),
          api.getSettings(),
          api.listSnapshots(),
          api.detectCloudProviders(),
          api.listSyncLinks(),
          api.listDrives(),
          api.checkLaunchers(),
          api.listMovedGames(),
          api.listScheduledTasks(),
          api.listCustomRules(),
          api.getLogs(),
          api.getGameplayStatus(),
        ]);
      setManifest(m);
      setSettings(s);
      setSnapshots(snaps);
      setProviders(prov);
      setSyncLinks(links);
      setDrives(dr);
      setLaunchers(ln);
      setMovedGames(moved);
      setScheduledTasks(tasks);
      setCustomRules(rules);
      setLogs(lgs);
      setWatcher(w);
    } catch (err) {
      pushToast("error", String(err));
    }
  }, [pushToast]);

  const handleScan = useCallback(async () => {
    setBusy(true);
    try {
      const [games, installed, ln, dr] = await Promise.all([
        api.scanGames(),
        api.scanInstalledGames(),
        api.checkLaunchers(),
        api.listDrives(),
      ]);
      setDetectedGames(games);
      setInstalledGames(installed);
      setLaunchers(ln);
      setDrives(dr);
      pushToast("info", `Scan complete: ${games.length} save(s) detected.`);
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setBusy(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void refreshAll().then(() => {
      void handleScan();
    });
  }, [refreshAll, handleScan]);

  useEffect(() => {
    if (!isTauri()) return;
    const unlisten = listen<GameplayWatcherStatus>("gameplay-backup-event", (event) => {
      setWatcher(event.payload);
      void api.listSnapshots().then(setSnapshots);
      void api.getLogs().then(setLogs);
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  const handleBackupSelected = async (ids: string[], note?: string) => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const created = await api.createBackups(ids, note);
      pushToast("success", `Created ${created.length} verified snapshot(s)!`);
      await refreshAll();
      setDetectedGames(await api.scanGames());
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleBackupAll = () => {
    void handleBackupSelected(
      detectedGames.map((g) => g.id),
      "Full PC backup"
    );
  };

  const handleSyncManifest = async () => {
    setBusy(true);
    try {
      const status = await api.syncManifest();
      setManifest(status);
      pushToast(
        "success",
        `Synced ${status.total_games.toLocaleString()} game rules from Ludusavi manifest!`
      );
      await handleScan();
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (snapshotId: string, createSafety: boolean) => {
    setBusy(true);
    try {
      const msg = await api.restoreSnapshot(snapshotId, createSafety);
      pushToast("success", msg);
      await refreshAll();
      setDetectedGames(await api.scanGames());
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    try {
      await api.deleteSnapshot(snapshotId);
      pushToast("info", "Snapshot deleted.");
      await refreshAll();
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleStartWatcher = async (ids: string[], intervalMinutes: number) => {
    try {
      const status = await api.startGameplayBackup(ids, intervalMinutes);
      setWatcher(status);
      pushToast("success", `Gameplay Backup watching ${ids.length} game(s).`);
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleStopWatcher = async () => {
    try {
      const status = await api.stopGameplayBackup();
      setWatcher(status);
      pushToast("info", "Gameplay Backup stopped.");
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    try {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      pushToast("success", "Settings saved.");
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleClearLogs = async () => {
    try {
      await api.clearLogs();
      setLogs([]);
      pushToast("info", "Logs cleared.");
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#090b10] text-slate-100">
      <Sidebar
        active={view}
        onSelect={setView}
        manifest={manifest}
        watcher={watcher}
        detectedCount={detectedGames.length}
      />

      <main className="min-w-0 flex-1 overflow-y-auto">
        {view === "dashboard" && (
          <DashboardView
            detectedGames={detectedGames}
            snapshots={snapshots}
            syncLinks={syncLinks}
            providers={providers}
            logs={logs}
            manifest={manifest}
            busy={busy}
            onScan={handleScan}
            onBackupAll={handleBackupAll}
            onSyncManifest={handleSyncManifest}
            onNavigate={setView}
          />
        )}
        {view === "backup" && (
          <BackupView
            games={detectedGames}
            watcher={watcher}
            busy={busy}
            onScan={handleScan}
            onBackupSelected={handleBackupSelected}
            onStartWatcher={handleStartWatcher}
            onStopWatcher={handleStopWatcher}
          />
        )}
        {view === "restore" && (
          <RestoreView
            snapshots={snapshots}
            busy={busy}
            onRestore={handleRestore}
            onDelete={handleDeleteSnapshot}
            onToast={pushToast}
          />
        )}
        {view === "synclink" && (
          <SyncLinkView
            providers={providers}
            links={syncLinks}
            games={detectedGames}
            busy={busy}
            onRefresh={() => {
              void refreshAll();
              void handleScan();
            }}
            onToast={pushToast}
          />
        )}
        {view === "mover" && (
          <GameMoverView
            drives={drives}
            installedGames={installedGames}
            movedGames={movedGames}
            launchers={launchers}
            onRefresh={() => {
              void refreshAll();
              void handleScan();
            }}
            onToast={pushToast}
          />
        )}
        {view === "scheduled" && (
          <ScheduledView
            tasks={scheduledTasks}
            onRefresh={refreshAll}
            onToast={pushToast}
          />
        )}
        {view === "rules" && (
          <CustomRulesView
            rules={customRules}
            onRefresh={() => {
              void refreshAll();
              void handleScan();
            }}
            onToast={pushToast}
          />
        )}
        {view === "settings" && settings && (
          <SettingsView
            settings={settings}
            manifest={manifest}
            logs={logs}
            busy={busy}
            onSaveSettings={handleSaveSettings}
            onSyncManifest={handleSyncManifest}
            onClearLogs={handleClearLogs}
          />
        )}
      </main>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default App;
