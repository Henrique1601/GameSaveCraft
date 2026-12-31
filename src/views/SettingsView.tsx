import { useState } from "react";
import { DownloadCloud, FolderOpen, Save, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import type { AppSettings, ManifestStatus, TaskLogEntry } from "../types";

interface SettingsViewProps {
  settings: AppSettings;
  manifest: ManifestStatus | null;
  logs: TaskLogEntry[];
  busy: boolean;
  onSaveSettings: (s: AppSettings) => void;
  onSyncManifest: () => void;
  onClearLogs: () => void;
}

export function SettingsView({
  settings,
  manifest,
  logs,
  busy,
  onSaveSettings,
  onSyncManifest,
  onClearLogs,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [logFilter, setLogFilter] = useState("all");

  const handlePickBackupDir = async () => {
    const dir = await api.pickFolder("Select Backup Storage Folder");
    if (dir) {
      setDraft((prev) => ({ ...prev, backup_dir: dir }));
    }
  };

  const filteredLogs = logs.filter(
    (l) => logFilter === "all" || l.level === logFilter || l.category === logFilter
  );

  return (
    <div className="space-y-6 p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Settings & Task Logs</h2>
          <p className="mt-1 text-sm text-slate-400">
            Configure storage, compression, portable mode, and the open-source Ludusavi database.
          </p>
        </div>
        <button
          onClick={() => onSaveSettings(draft)}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          <Save className="h-4 w-4" /> Save Settings
        </button>
      </div>

      {/* General & Storage */}
      <div className="space-y-4 rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <h3 className="text-sm font-semibold text-white">Backup & Storage</h3>

        <div>
          <label className="mb-1.5 block text-xs text-slate-400">Backup Directory</label>
          <div className="flex gap-2">
            <input
              value={draft.backup_dir}
              onChange={(e) => setDraft({ ...draft, backup_dir: e.target.value })}
              className="font-mono-path flex-1 rounded-xl border border-[#242c40] bg-[#090b10] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
            <button
              onClick={handlePickBackupDir}
              className="flex items-center gap-1.5 rounded-xl border border-[#242c40] bg-[#0d1018] px-3.5 py-2 text-xs text-slate-200 hover:bg-[#181e2e]"
            >
              <FolderOpen className="h-3.5 w-3.5" /> Browse
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 flex justify-between text-xs text-slate-400">
              <span>ZIP Compression Level</span>
              <span className="font-semibold text-indigo-300">{draft.compression_level}</span>
            </label>
            <input
              type="range"
              min={0}
              max={9}
              value={draft.compression_level}
              onChange={(e) =>
                setDraft({ ...draft, compression_level: Number(e.target.value) })
              }
              className="w-full accent-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              Max Snapshots per Game
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={draft.max_snapshots_per_game}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  max_snapshots_per_game: Number(e.target.value),
                })
              }
              className="w-full rounded-xl border border-[#242c40] bg-[#090b10] px-3 py-2 text-sm text-white outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.pre_restore_backup}
              onChange={(e) =>
                setDraft({ ...draft, pre_restore_backup: e.target.checked })
              }
              className="accent-indigo-500"
            />
            Safety snapshot before restore
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.auto_scan_on_startup}
              onChange={(e) =>
                setDraft({ ...draft, auto_scan_on_startup: e.target.checked })
              }
              className="accent-indigo-500"
            />
            Auto-scan on startup
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.portable_mode}
              onChange={(e) =>
                setDraft({ ...draft, portable_mode: e.target.checked })
              }
              className="accent-indigo-500"
            />
            Portable Mode (`portable.flag`)
          </label>
        </div>
      </div>

      {/* Manifest DB */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Open-Source Game Manifest (Ludusavi / PCGamingWiki)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {manifest
                ? `${manifest.total_games.toLocaleString()} rules · ${manifest.source}`
                : "Not loaded"}
            </p>
          </div>
          <button
            onClick={onSyncManifest}
            disabled={busy}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <DownloadCloud className="h-4 w-4" />
            {busy ? "Syncing..." : "Update 15k+ Database"}
          </button>
        </div>
        <input
          value={draft.manifest_url}
          onChange={(e) => setDraft({ ...draft, manifest_url: e.target.value })}
          className="font-mono-path mt-3 w-full rounded-xl border border-[#242c40] bg-[#090b10] px-3 py-2 text-[11px] text-slate-300 outline-none focus:border-indigo-500"
        />
      </div>

      {/* Task Logs */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">
            Task Logs ({filteredLogs.length})
          </h3>
          <div className="flex items-center gap-2">
            <select
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              className="rounded-lg border border-[#242c40] bg-[#090b10] px-2.5 py-1 text-xs text-white outline-none"
            >
              <option value="all">All</option>
              <option value="success">Success</option>
              <option value="error">Errors</option>
              <option value="backup">Backup</option>
              <option value="restore">Restore</option>
              <option value="synclink">Sync & Link</option>
              <option value="mover">Game Mover</option>
            </select>
            <button
              onClick={onClearLogs}
              className="flex items-center gap-1 rounded-lg border border-[#242c40] px-2.5 py-1 text-xs text-slate-400 hover:text-red-300"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          </div>
        </div>
        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {filteredLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No logs recorded.</p>
          ) : (
            filteredLogs.map((l) => (
              <div
                key={l.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-[#1e2638] bg-[#0d1018] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span
                    className={`mr-2 font-semibold uppercase ${
                      l.level === "error"
                        ? "text-red-400"
                        : l.level === "warning"
                        ? "text-amber-400"
                        : l.level === "success"
                        ? "text-emerald-400"
                        : "text-indigo-400"
                    }`}
                  >
                    [{l.category}]
                  </span>
                  <span className="font-medium text-slate-200">{l.title}</span>
                  <span className="ml-2 text-slate-400">{l.details}</span>
                </div>
                <span className="shrink-0 text-[10px] text-slate-500">
                  {formatDateTime(l.timestamp)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
