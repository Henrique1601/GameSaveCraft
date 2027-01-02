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
import type {
  AppUpdateInfo,
  ExitWatcherStatus,
  GameplayWatcherStatus,
  ManifestStatus,
  ViewId,
} from "../types";
import type { Translations } from "../lib/i18n";

interface SidebarProps {
  active: ViewId;
  onSelect: (view: ViewId) => void;
  manifest: ManifestStatus | null;
  watcher: GameplayWatcherStatus;
  exitWatcher: ExitWatcherStatus;
  detectedCount: number;
  updateInfo: AppUpdateInfo | null;
  onShowUpdate: () => void;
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
  updateInfo,
  onShowUpdate,
  t,
  onOpenPalette,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-white/[0.075] bg-[#0e0e10]">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-4 py-4">
        <img
          src="/favicon.svg"
          alt="GameSaveCraft"
          className="h-7 w-7 rounded-md ring-1 ring-white/10"
        />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px] font-semibold tracking-tight text-zinc-100">
            GameSaveCraft
          </div>
          <div className="tnum text-[10px] font-medium text-zinc-500">v3.2 · MIT</div>
        </div>
      </div>

      {/* Ctrl+K Quick Command */}
      <div className="px-3 pb-2">
        <button
          onClick={onOpenPalette}
          className="flex w-full items-center justify-between rounded-md border border-white/[0.075] bg-[#141417] px-2.5 py-1.5 text-[12px] text-zinc-400 transition hover:border-white/[0.14] hover:text-zinc-200"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-zinc-500" /> {t.quickCommand}
          </span>
          <kbd className="rounded border border-white/[0.08] bg-[#0a0a0b] px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
        {NAV_IDS.map(({ id, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={`group relative flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] font-medium transition ${
                isActive
                  ? "bg-white/[0.07] text-zinc-50"
                  : "text-zinc-400 hover:bg-white/[0.035] hover:text-zinc-200"
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-zinc-100" />
              )}
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-3.5 w-3.5 transition ${
                    isActive ? "text-zinc-100" : "text-zinc-500 group-hover:text-zinc-300"
                  }`}
                />
                {t.nav[id]}
              </span>
              {id === "backup" && detectedCount > 0 && (
                <span className="tnum text-[11px] font-medium text-zinc-500">
                  {detectedCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Live Status Footer */}
      <div className="space-y-1.5 border-t border-white/[0.075] p-3">
        {updateInfo?.has_update && (
          <button
            onClick={onShowUpdate}
            className="flex w-full items-center gap-2 rounded-md border border-emerald-500/25 bg-emerald-500/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/[0.14]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="truncate">Atualização v{updateInfo.latest_version}</span>
          </button>
        )}
        {exitWatcher.active && (
          <div className="flex items-center gap-2 rounded-md border border-white/[0.075] bg-[#141417] px-2.5 py-1.5 text-[11px] text-zinc-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span className="tnum truncate">
              Exit Watcher ({exitWatcher.watched_games_count})
            </span>
          </div>
        )}
        {watcher.active && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/[0.07] px-2.5 py-1.5 text-[11px] text-emerald-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            <span className="tnum truncate">
              Live · {watcher.game_ids.length} jogo(s) / {watcher.interval_minutes}m
            </span>
          </div>
        )}
        <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-zinc-500">
          <span className="truncate">{t.manifestDb}</span>
          <span className="tnum font-mono-path font-medium text-zinc-300">
            {manifest ? manifest.total_games.toLocaleString() : "—"}
          </span>
        </div>
      </div>
    </aside>
  );
}
