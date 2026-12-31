import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Database,
  FolderOpen,
  Link2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
} from "lucide-react";
import { formatBytes, formatRelativeDate, storeBadgeClasses } from "../lib/format";
import type { DetectedGame, GameplayWatcherStatus } from "../types";

interface BackupViewProps {
  games: DetectedGame[];
  watcher: GameplayWatcherStatus;
  busy: boolean;
  onScan: () => void;
  onBackupSelected: (ids: string[], note?: string) => void;
  onStartWatcher: (ids: string[], intervalMinutes: number) => void;
  onStopWatcher: () => void;
}

const STORES = ["All", "Steam", "Epic", "GOG", "Custom"];

export function BackupView({
  games,
  watcher,
  busy,
  onScan,
  onBackupSelected,
  onStartWatcher,
  onStopWatcher,
}: BackupViewProps) {
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("All");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [intervalMinutes, setIntervalMinutes] = useState(watcher.interval_minutes || 5);
  const [note, setNote] = useState("");

  const filtered = useMemo(() => {
    return games.filter((g) => {
      const matchStore = storeFilter === "All" || g.store.toLowerCase() === storeFilter.toLowerCase();
      const matchSearch =
        !search.trim() || g.name.toLowerCase().includes(search.toLowerCase());
      return matchStore && matchSearch;
    });
  }, [games, search, storeFilter]);

  const focused = games.find((g) => g.id === focusedId) ?? filtered[0] ?? null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (selectedIds.length === filtered.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((g) => g.id));
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242c40] px-7 py-5">
        <div>
          <h2 className="text-xl font-bold text-white">Backup Saves</h2>
          <p className="text-xs text-slate-400">
            {games.length} detected · {selectedIds.length} selected
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search games..."
              className="w-56 rounded-xl border border-[#242c40] bg-[#111520] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500"
            />
          </div>
          <button
            onClick={onScan}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-xl border border-[#242c40] bg-[#111520] px-3.5 py-2 text-sm text-slate-200 transition hover:bg-[#181e2e] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            Rescan
          </button>
        </div>
      </div>

      {/* Store Filter Pills */}
      <div className="flex items-center justify-between border-b border-[#242c40] bg-[#0d1018] px-7 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {STORES.map((st) => (
            <button
              key={st}
              onClick={() => setStoreFilter(st)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                storeFilter === st
                  ? "bg-indigo-600 text-white"
                  : "bg-[#111520] text-slate-400 hover:bg-[#181e2e] hover:text-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <button
          onClick={toggleAll}
          className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
        >
          {selectedIds.length === filtered.length && filtered.length > 0
            ? "Deselect All"
            : "Select All"}
        </button>
      </div>

      {/* Split View: List + Details */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Game List */}
        <div className="overflow-y-auto border-r border-[#242c40] p-4 lg:col-span-7">
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-slate-500">
              <ShieldCheck className="h-10 w-10 opacity-30" />
              <p className="text-sm">No matching game saves detected.</p>
              <p className="text-xs">
                Click Rescan, sync the 15k+ Ludusavi manifest, or add a Custom Rule.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filtered.map((g) => {
                const checked = selectedIds.includes(g.id);
                const isFocused = focused?.id === g.id;
                return (
                  <div
                    key={g.id}
                    onClick={() => setFocusedId(g.id)}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition ${
                      isFocused
                        ? "border-indigo-500/40 bg-[#181e2e]"
                        : "border-transparent bg-[#111520] hover:border-[#242c40] hover:bg-[#151b29]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(g.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-white">{g.name}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${storeBadgeClasses(
                            g.store
                          )}`}
                        >
                          {g.store}
                        </span>
                        {g.is_linked && (
                          <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                            <Link2 className="h-2.5 w-2.5" /> Linked
                          </span>
                        )}
                        {g.resolved_registry.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300">
                            <Database className="h-2.5 w-2.5" /> Reg
                          </span>
                        )}
                        {(g.backup_warning || g.restore_warning) && (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-[11px] text-slate-400">
                        <span>{g.file_count} files</span>
                        <span>Last modified {formatRelativeDate(g.last_modified)}</span>
                        {g.snapshot_count > 0 && (
                          <span className="text-emerald-400">
                            {g.snapshot_count} snapshot(s)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="font-mono-path text-xs font-semibold text-slate-300">
                      {formatBytes(g.total_size_bytes)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Details Inspector */}
        <div className="overflow-y-auto bg-[#0d1018] p-5 lg:col-span-5">
          {!focused ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              Select a game to inspect its save paths and registry keys.
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-white">{focused.name}</h3>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${storeBadgeClasses(
                      focused.store
                    )}`}
                  >
                    {focused.store}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {focused.is_official ? "Official Manifest Entry" : "Custom User Rule"} · Last
                  backup: {formatRelativeDate(focused.last_backup_at)}
                </p>
              </div>

              {(focused.backup_warning || focused.restore_warning) && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" /> Warning
                  </div>
                  {focused.backup_warning && <p className="mt-1">{focused.backup_warning}</p>}
                  {focused.restore_warning && <p className="mt-1">{focused.restore_warning}</p>}
                </div>
              )}

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <FolderOpen className="h-3.5 w-3.5" /> Detected Directories (
                  {focused.resolved_paths.length})
                </h4>
                <div className="space-y-2">
                  {focused.resolved_paths.map((sp, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-[#242c40] bg-[#111520] p-3 text-xs"
                    >
                      <div className="font-mono-path break-all text-slate-200">{sp.path}</div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {sp.file_count} files · {formatBytes(sp.size_bytes)}
                        </span>
                        {sp.is_junction && (
                          <span className="text-sky-400">
                            Junction → {sp.junction_target ?? "linked"}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {focused.resolved_registry.length > 0 && (
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Database className="h-3.5 w-3.5" /> Registry Keys (
                    {focused.resolved_registry.length})
                  </h4>
                  <div className="space-y-2">
                    {focused.resolved_registry.map((rk, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#242c40] bg-[#111520] p-3 text-xs"
                      >
                        <div className="font-mono-path break-all text-violet-300">
                          {rk.hive}\{rk.key_path}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {rk.value_count} value(s)
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar + Gameplay Backup Watcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#242c40] bg-[#0d1018] px-7 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional snapshot note..."
            className="w-52 rounded-xl border border-[#242c40] bg-[#111520] px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
          />
          <button
            onClick={() => {
              onBackupSelected(selectedIds, note.trim() || undefined);
              setNote("");
            }}
            disabled={busy || selectedIds.length === 0}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            Backup Selected ({selectedIds.length})
          </button>
        </div>

        {/* Gameplay Backup Mode */}
        <div className="flex items-center gap-2 rounded-xl border border-[#242c40] bg-[#111520] px-3 py-1.5">
          <span className="text-xs font-medium text-slate-400">Gameplay Backup</span>
          <select
            value={intervalMinutes}
            onChange={(e) => setIntervalMinutes(Number(e.target.value))}
            disabled={watcher.active}
            className="rounded-lg border border-[#242c40] bg-[#090b10] px-2 py-1 text-xs text-white outline-none"
          >
            <option value={1}>1 min</option>
            <option value={5}>5 min</option>
            <option value={10}>10 min</option>
            <option value={15}>15 min</option>
            <option value={30}>30 min</option>
          </select>
          {watcher.active ? (
            <button
              onClick={onStopWatcher}
              className="flex items-center gap-1.5 rounded-lg bg-red-600/90 px-3 py-1 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Square className="h-3 w-3" /> Stop
            </button>
          ) : (
            <button
              onClick={() => onStartWatcher(selectedIds, intervalMinutes)}
              disabled={selectedIds.length === 0}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <Play className="h-3 w-3" /> Watch
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
