import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { CommandPalette } from "./components/CommandPalette";
import { Sidebar } from "./components/Sidebar";
import { ToastContainer, type ToastMessage } from "./components/Toast";
import { UpdateBanner } from "./components/UpdateBanner";
import { api, isTauri } from "./lib/api";
import { getTranslations } from "./lib/i18n";
import type {
  AppSettings,
  AppUpdateInfo,
  BackupSnapshot,
  CloudProviderInfo,
  DetectedGame,
  DriveInfo,
  ExitWatcherStatus,
  GameRule,
  GameplayWatcherStatus,
  InstalledGame,
  LauncherStatus,
  ManifestStatus,
  MovedGameRecord,
  ScheduledTaskConfig,
  SyncLinkRecord,
  TaskLogEntry,
  UpdateDownloadProgress,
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
  const [paletteOpen, setPaletteOpen] = useState(false);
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
  const [exitWatcher, setExitWatcher] = useState<ExitWatcherStatus>({
    active: false,
    watched_games_count: 0,
    last_detected_game: null,
    backups_created: 0,
  });
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [showUpdateBanner, setShowUpdateBanner] = useState(true);
  const [updateDownloading, setUpdateDownloading] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateDownloadProgress | null>(null);

  const t = getTranslations(settings?.language);

  const pushToast = useCallback((type: "success" | "error" | "info", text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [m, s, snaps, prov, links, dr, ln, moved, tasks, rules, lgs, w, ew] =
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
          api.getExitWatcherStatus(),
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
      setExitWatcher(ew);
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
      pushToast("info", `Scan concluído: ${games.length} save(s) detectado(s).`);
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setBusy(false);
    }
  }, [pushToast]);

  const handleBackupSelected = useCallback(
    async (ids: string[], note?: string) => {
      if (ids.length === 0) return;
      setBusy(true);
      try {
        const created = await api.createBackups(ids, note);
        pushToast("success", `${created.length} snapshot(s) criado(s)!`);
        await refreshAll();
        setDetectedGames(await api.scanGames());
      } catch (err) {
        pushToast("error", String(err));
      } finally {
        setBusy(false);
      }
    },
    [pushToast, refreshAll]
  );

  const handleBackupAll = useCallback(() => {
    void handleBackupSelected(
      detectedGames.map((g) => g.id),
      "Full PC backup"
    );
  }, [detectedGames, handleBackupSelected]);

  const handleCheckUpdate = useCallback(async () => {
    try {
      const info = await api.checkAppUpdate();
      setUpdateInfo(info);
      if (info.has_update) {
        setShowUpdateBanner(true);
      }
    } catch {
      // silent if offline
    }
  }, []);

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo?.download_url || !updateInfo.asset_name) return;
    setUpdateDownloading(true);
    setUpdateProgress({ downloaded_bytes: 0, total_bytes: updateInfo.asset_size ?? 0, percent: 0 });
    try {
      const msg = await api.downloadAndInstallUpdate(
        updateInfo.download_url,
        updateInfo.asset_name
      );
      pushToast("success", msg);
    } catch (err) {
      pushToast("error", String(err));
      setUpdateDownloading(false);
    }
  }, [pushToast, updateInfo]);

  useEffect(() => {
    void refreshAll().then(() => {
      void handleScan();
      void handleCheckUpdate();
    });
  }, [refreshAll, handleScan, handleCheckUpdate]);

  // Ctrl+K Command Palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Backend events
  useEffect(() => {
    if (!isTauri()) return;
    const u1 = listen<GameplayWatcherStatus>("gameplay-backup-event", (event) => {
      setWatcher(event.payload);
      void api.listSnapshots().then(setSnapshots);
      void api.getLogs().then(setLogs);
    });
    const u2 = listen<ExitWatcherStatus>("exit-watcher-event", (event) => {
      setExitWatcher(event.payload);
      void api.listSnapshots().then(setSnapshots);
      void api.getLogs().then(setLogs);
      if (event.payload.last_detected_game) {
        pushToast("success", `Auto-backup criado ao fechar ${event.payload.last_detected_game}!`);
      }
    });
    const u3 = listen("tray-backup-all", () => {
      void handleBackupAll();
    });
    const u4 = listen<UpdateDownloadProgress>("update-download-progress", (event) => {
      setUpdateProgress(event.payload);
    });
    return () => {
      void u1.then((fn) => fn());
      void u2.then((fn) => fn());
      void u3.then((fn) => fn());
      void u4.then((fn) => fn());
    };
  }, [handleBackupAll, pushToast]);

  const handleSyncManifest = async () => {
    setBusy(true);
    try {
      const status = await api.syncManifest();
      setManifest(status);
      pushToast("success", `${status.total_games.toLocaleString()} regras sincronizadas!`);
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
      pushToast("info", "Snapshot removido.");
      await refreshAll();
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleStartWatcher = async (ids: string[], intervalMinutes: number) => {
    try {
      setWatcher(await api.startGameplayBackup(ids, intervalMinutes));
      pushToast("success", `Gameplay Backup monitorando ${ids.length} jogo(s).`);
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleStopWatcher = async () => {
    try {
      setWatcher(await api.stopGameplayBackup());
      pushToast("info", "Gameplay Backup parado.");
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleToggleExitWatcher = async () => {
    try {
      const status = exitWatcher.active
        ? await api.stopExitWatcher()
        : await api.startExitWatcher();
      setExitWatcher(status);
      pushToast(
        "info",
        status.active
          ? `Auto-Backup ao sair ativo (${status.watched_games_count} jogos).`
          : "Auto-Backup ao sair desativado."
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    try {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      pushToast("success", "Configurações salvas.");
      setLogs(await api.getLogs());
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleClearLogs = async () => {
    try {
      await api.clearLogs();
      setLogs([]);
      pushToast("info", "Logs limpos.");
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleAddScanRoots = async (roots: string[]) => {
    try {
      const updated = await api.addScanRoots(roots);
      setSettings(updated);
      pushToast("success", `${roots.length} fonte(s) de scan adicionada(s).`);
      await handleScan();
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleRemoveScanRoot = async (root: string) => {
    try {
      const updated = await api.removeScanRoot(root);
      setSettings(updated);
      pushToast("info", `Fonte removida: ${root}`);
      await handleScan();
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0a0a0b] text-zinc-100">
      <Sidebar
        active={view}
        onSelect={setView}
        manifest={manifest}
        watcher={watcher}
        exitWatcher={exitWatcher}
        detectedCount={detectedGames.length}
        updateInfo={updateInfo}
        onShowUpdate={() => setShowUpdateBanner(true)}
        t={t}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      <main className="min-w-0 flex-1 overflow-y-auto">
        {updateInfo?.has_update && showUpdateBanner && (
          <UpdateBanner
            updateInfo={updateInfo}
            progress={updateProgress}
            downloading={updateDownloading}
            onInstall={() => {
              void handleInstallUpdate();
            }}
            onOpenNotes={() => {
              void api.openExternalUrl(updateInfo.release_url);
            }}
            onDismiss={() => setShowUpdateBanner(false)}
          />
        )}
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
            drives={drives}
            scanRoots={settings?.custom_scan_roots ?? []}
            watcher={watcher}
            exitWatcher={exitWatcher}
            busy={busy}
            onScan={handleScan}
            onAddScanRoots={handleAddScanRoots}
            onRemoveScanRoot={handleRemoveScanRoot}
            onBackupSelected={handleBackupSelected}
            onStartWatcher={handleStartWatcher}
            onStopWatcher={handleStopWatcher}
            onToggleExitWatcher={handleToggleExitWatcher}
            onToast={pushToast}
          />
        )}
        {view === "restore" && (
          <RestoreView
            snapshots={snapshots}
            busy={busy}
            onRestore={handleRestore}
            onDelete={handleDeleteSnapshot}
            onRefresh={refreshAll}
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
            updateInfo={updateInfo}
            onSaveSettings={handleSaveSettings}
            onSyncManifest={handleSyncManifest}
            onClearLogs={handleClearLogs}
            onCheckUpdate={handleCheckUpdate}
            onInstallUpdate={() => {
              void handleInstallUpdate();
            }}
          />
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        games={detectedGames}
        t={t}
        onNavigate={setView}
        onScan={handleScan}
        onBackupAll={handleBackupAll}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </div>
  );
}

export default App;
