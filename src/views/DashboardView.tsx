import {
  Archive,
  CloudCog,
  DownloadCloud,
  FileArchive,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { formatBytes, formatRelativeDate } from "../lib/format";
import type {
  BackupSnapshot,
  CloudProviderInfo,
  DetectedGame,
  ManifestStatus,
  SyncLinkRecord,
  TaskLogEntry,
  ViewId,
} from "../types";

interface DashboardViewProps {
  detectedGames: DetectedGame[];
  snapshots: BackupSnapshot[];
  syncLinks: SyncLinkRecord[];
  providers: CloudProviderInfo[];
  logs: TaskLogEntry[];
  manifest: ManifestStatus | null;
  busy: boolean;
  onScan: () => void;
  onBackupAll: () => void;
  onSyncManifest: () => void;
  onNavigate: (view: ViewId) => void;
}

export function DashboardView({
  detectedGames,
  snapshots,
  syncLinks,
  providers,
  logs,
  manifest,
  busy,
  onScan,
  onBackupAll,
  onSyncManifest,
  onNavigate,
}: DashboardViewProps) {
  const totalSaveBytes = detectedGames.reduce((acc, g) => acc + g.total_size_bytes, 0);
  const totalBackupBytes = snapshots.reduce((acc, s) => acc + s.compressed_size_bytes, 0);
  const detectedClouds = providers.filter((p) => p.detected);

  return (
    <div className="space-y-6 p-7">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300">
            <Sparkles className="h-3 w-3" /> Command Center
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">
            Welcome to GameSaveCraft
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            UAC-free NTFS junctions, SHA-256 versioned snapshots, and +15,000 open-source game rules.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={onScan}
            disabled={busy}
            className="flex items-center gap-2 rounded-xl border border-[#242c40] bg-[#111520] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-[#181e2e] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            Scan PC
          </button>
          <button
            onClick={onBackupAll}
            disabled={busy || detectedGames.length === 0}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            Backup All ({detectedGames.length})
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Detected Games</span>
            <HardDrive className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-3 text-3xl font-bold text-white">{detectedGames.length}</div>
          <div className="mt-1 text-xs text-slate-500">
            {manifest ? `${manifest.total_games.toLocaleString()} rules indexed` : "Starter catalog"}
          </div>
        </div>

        <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Active Save Data</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3 text-3xl font-bold text-white">{formatBytes(totalSaveBytes)}</div>
          <div className="mt-1 text-xs text-slate-500">
            Across {detectedGames.reduce((acc, g) => acc + g.file_count, 0).toLocaleString()} files
          </div>
        </div>

        <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Snapshots Stored</span>
            <Archive className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-3 text-3xl font-bold text-white">{snapshots.length}</div>
          <div className="mt-1 text-xs text-slate-500">
            {formatBytes(totalBackupBytes)} compressed
          </div>
        </div>

        <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Cloud Links</span>
            <CloudCog className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-3 text-3xl font-bold text-white">{syncLinks.length}</div>
          <div className="mt-1 text-xs text-slate-500">
            {detectedClouds.length > 0
              ? detectedClouds.map((c) => c.name).join(", ")
              : "No cloud drive detected"}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <button
          onClick={onSyncManifest}
          disabled={busy}
          className="group flex items-start gap-4 rounded-2xl border border-[#242c40] bg-[#111520] p-5 text-left transition hover:border-indigo-500/40 hover:bg-[#181e2e] disabled:opacity-50"
        >
          <div className="rounded-xl bg-indigo-500/15 p-3 text-indigo-400 transition group-hover:scale-105">
            <DownloadCloud className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Sync 15k+ Game Manifest</h3>
            <p className="mt-1 text-xs text-slate-400">
              Pull the latest open-source Ludusavi / PCGamingWiki YAML database from GitHub.
            </p>
          </div>
        </button>

        <button
          onClick={() => onNavigate("restore")}
          className="group flex items-start gap-4 rounded-2xl border border-[#242c40] bg-[#111520] p-5 text-left transition hover:border-emerald-500/40 hover:bg-[#181e2e]"
        >
          <div className="rounded-xl bg-emerald-500/15 p-3 text-emerald-400 transition group-hover:scale-105">
            <FileArchive className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Import Legacy .gsba</h3>
            <p className="mt-1 text-xs text-slate-400">
              Inspect and extract old GameSave Manager `.gsba` / `.7z` archives natively in Rust.
            </p>
          </div>
        </button>

        <button
          onClick={() => onNavigate("synclink")}
          className="group flex items-start gap-4 rounded-2xl border border-[#242c40] bg-[#111520] p-5 text-left transition hover:border-sky-500/40 hover:bg-[#181e2e]"
        >
          <div className="rounded-xl bg-sky-500/15 p-3 text-sky-400 transition group-hover:scale-105">
            <CloudCog className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Link Saves to Cloud</h3>
            <p className="mt-1 text-xs text-slate-400">
              Sync saves across PCs with OneDrive, Google Drive, or Dropbox using UAC-free junctions.
            </p>
          </div>
        </button>
      </div>

      {/* Recent Activity */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Recent Activity</h3>
          <button
            onClick={() => onNavigate("settings")}
            className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
          >
            View all logs →
          </button>
        </div>
        {logs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No task logs yet. Run a scan or create your first backup snapshot.
          </p>
        ) : (
          <div className="divide-y divide-[#1e2638]">
            {logs.slice(0, 6).map((log) => (
              <div key={log.id} className="flex items-start justify-between gap-4 py-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        log.level === "error"
                          ? "bg-red-400"
                          : log.level === "warning"
                          ? "bg-amber-400"
                          : log.level === "success"
                          ? "bg-emerald-400"
                          : "bg-indigo-400"
                      }`}
                    />
                    <span className="font-semibold text-slate-200">{log.title}</span>
                    <span className="rounded bg-[#181e2e] px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                      {log.category}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-slate-400">{log.details}</p>
                </div>
                <span className="shrink-0 text-slate-500">
                  {formatRelativeDate(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
