import {
  ArchiveRestore,
  CalendarClock,
  CloudCog,
  FileCode2,
  HardDriveDownload,
  LayoutDashboard,
  Search,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import type { ExitWatcherStatus, GameplayWatcherStatus, ManifestStatus, ViewId } from "../types";
import type { Translations } from "../lib/i18n";

interface SidebarProps {
  active: ViewId;
  onSelect: (view: ViewId) => void;
  manifest: ManifestStatus | null;
  watcher: GameplayWatcherStatus;
  exitWatcher: ExitWatcherStatus;
  detectedCount: number;
  t: Translations;
  onOpenPalette: () => void;
}

const NAV_IDS: { id: ViewId; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "dashboard", icon: LayoutDashboard },
  { id: "backup", icon: ShieldCheck },
  { id: "restore", icon: ArchiveRestore },
  { id: "synclink", icon: CloudCog },
  { id: "mover", icon: HardDriveDownload },
  { id: "scheduled", icon: CalendarClock },
  { id: "rules", icon: FileCode2 },
  { id: "settings", icon: Settings2 },
];

export function Sidebar({
  active,
  onSelect,
  manifest,
  watcher,
  exitWatcher,
  detectedCount,
  t,
  onOpenPalette,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-[#242c40] bg-[#0d1018]">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-[#242c40] px-5 py-4">
        <img
          src="/favicon.svg"
          alt="GameSaveCraft"
          className="h-9 w-9 rounded-xl shadow-lg shadow-indigo-500/20"
        />
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight text-white">
            GameSaveCraft
          </h1>
          <p className="text-[11px] font-medium text-emerald-400">v2.0 · Open-Source</p>
        </div>
      </div>

      {/* Ctrl+K Quick Command */}
      <div className="px-3 pt-3">
        <button
          onClick={onOpenPalette}
          className="flex w-full items-center justify-between rounded-xl border border-[#242c40] bg-[#111520] px-3 py-2 text-xs text-slate-400 transition hover:border-indigo-500/40 hover:text-slate-200"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" /> {t.quickCommand}
          </span>
          <kbd className="rounded bg-[#181e2e] px-1.5 py-0.5 text-[10px] text-slate-400">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {NAV_IDS.map(({ id, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30"
                  : "text-slate-400 hover:bg-[#181e2e] hover:text-slate-100"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`h-4 w-4 ${isActive ? "text-indigo-400" : "text-slate-500"}`} />
                {t.nav[id]}
              </span>
              {id === "backup" && detectedCount > 0 && (
                <span className="rounded-md bg-[#181e2e] px-1.5 py-0.5 text-[11px] font-semibold text-slate-300">
                  {detectedCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Live Status Footer */}
      <div className="space-y-2 border-t border-[#242c40] p-3.5">
        {exitWatcher.active && (
          <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-[11px] text-indigo-200">
            <span className="h-2 w-2 rounded-full bg-indigo-400" />
            <span className="truncate font-medium">
              Exit Watcher ({exitWatcher.watched_games_count})
            </span>
          </div>
        )}
        {watcher.active && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <div className="min-w-0">
              <div className="truncate font-semibold">Gameplay Backup Live</div>
              <div className="truncate text-[10px] text-emerald-200/80">
                {watcher.game_ids.length} game(s) · {watcher.interval_minutes}m
              </div>
            </div>
          </div>
        )}
        <div className="rounded-xl border border-[#242c40] bg-[#111520] px-3 py-2.5 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>{t.manifestDb}</span>
            <span className="font-mono-path font-semibold text-indigo-300">
              {manifest ? manifest.total_games.toLocaleString() : "—"}
            </span>
          </div>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {manifest?.source ?? "Loading..."}
          </p>
        </div>
      </div>
    </aside>
  );
}
