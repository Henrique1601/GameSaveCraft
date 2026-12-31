import {
  ArchiveRestore,
  CalendarClock,
  CloudCog,
  FileCode2,
  HardDriveDownload,
  LayoutDashboard,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import type { GameplayWatcherStatus, ManifestStatus, ViewId } from "../types";

interface SidebarProps {
  active: ViewId;
  onSelect: (view: ViewId) => void;
  manifest: ManifestStatus | null;
  watcher: GameplayWatcherStatus;
  detectedCount: number;
}

const NAV_ITEMS: { id: ViewId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "backup", label: "Backup Saves", icon: ShieldCheck },
  { id: "restore", label: "Restore & Import", icon: ArchiveRestore },
  { id: "synclink", label: "Cloud Sync & Link", icon: CloudCog },
  { id: "mover", label: "Game Mover", icon: HardDriveDownload },
  { id: "scheduled", label: "Scheduled", icon: CalendarClock },
  { id: "rules", label: "Custom Rules", icon: FileCode2 },
  { id: "settings", label: "Settings & Logs", icon: Settings2 },
];

export function Sidebar({ active, onSelect, manifest, watcher, detectedCount }: SidebarProps) {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-[#242c40] bg-[#0d1018]">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-[#242c40] px-5 py-5">
        <img src="/favicon.svg" alt="GameSaveCraft" className="h-9 w-9 rounded-xl shadow-lg shadow-indigo-500/20" />
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight text-white">GameSaveCraft</h1>
          <p className="text-[11px] font-medium text-emerald-400">Open-Source · MIT</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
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
                {label}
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
      <div className="space-y-2.5 border-t border-[#242c40] p-4">
        {watcher.active && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <div className="min-w-0">
              <div className="truncate font-semibold">Gameplay Backup Live</div>
              <div className="truncate text-[10px] text-emerald-200/80">
                {watcher.game_ids.length} game(s) · every {watcher.interval_minutes}m
              </div>
            </div>
          </div>
        )}
        <div className="rounded-xl border border-[#242c40] bg-[#111520] px-3 py-2.5 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Manifest DB</span>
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
