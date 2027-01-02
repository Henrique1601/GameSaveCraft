import { useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  HardDrive,
  RefreshCw,
  Undo2,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes, storeBadgeClasses } from "../lib/format";
import type { DriveInfo, InstalledGame, LauncherStatus, MovedGameRecord } from "../types";

interface GameMoverViewProps {
  drives: DriveInfo[];
  installedGames: InstalledGame[];
  movedGames: MovedGameRecord[];
  launchers: LauncherStatus;
  onRefresh: () => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function GameMoverView({
  drives,
  installedGames,
  movedGames,
  launchers,
  onRefresh,
  onToast,
}: GameMoverViewProps) {
  const [targetDrive, setTargetDrive] = useState(drives[1]?.mount_point ?? drives[0]?.mount_point ?? "");
  const [movingId, setMovingId] = useState<string | null>(null);

  const handleMove = async (g: InstalledGame) => {
    if (!targetDrive) {
      onToast("error", "Select a target drive first.");
      return;
    }
    if (g.install_path.toUpperCase().startsWith(targetDrive.toUpperCase())) {
      onToast("error", "Game is already on that drive.");
      return;
    }
    setMovingId(g.id);
    try {
      await api.moveGameToDrive(g.name, g.store, g.install_path, targetDrive);
      onToast("success", `Moved ${g.name} to ${targetDrive} via NTFS Junction!`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setMovingId(null);
    }
  };

  const handleUndo = async (m: MovedGameRecord) => {
    setMovingId(m.id);
    try {
      await api.undoMoveGame(m.id);
      onToast("info", `Restored ${m.name} back to its original drive.`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setMovingId(null);
    }
  };

  return (
    <div className="space-y-6 p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Game Mover (Steam Spreader+)</h2>
          <p className="mt-1 text-sm text-slate-400">
            Move entire Steam & Epic installs to another SSD/HD while leaving a seamless NTFS Junction.
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-2 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#141417] px-4 py-2 text-sm text-slate-200 hover:bg-[#1a1a1e]"
        >
          <RefreshCw className="h-4 w-4" /> Refresh Drives
        </button>
      </div>

      {(launchers.steam_running || launchers.epic_running) && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Active launcher detected (
            {[launchers.steam_running && "Steam", launchers.epic_running && "Epic Games"]
              .filter(Boolean)
              .join(", ")}
            ). Close it before moving games to avoid file locks or re-downloads.
          </span>
        </div>
      )}

      {/* Drives */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {drives.map((d) => {
          const used = Math.max(0, d.total_bytes - d.available_bytes);
          const pct = d.total_bytes > 0 ? Math.min(100, Math.round((used / d.total_bytes) * 100)) : 0;
          const isTarget = d.mount_point === targetDrive;
          return (
            <button
              key={d.mount_point}
              onClick={() => setTargetDrive(d.mount_point)}
              className={`rounded-2xl border p-4 text-left transition ${
                isTarget
                  ? "border-white/30 bg-white/[0.05]"
                  : "border-[rgba(255,255,255,0.08)] bg-[#141417] hover:bg-[#1a1a1e]"
              }`}
            >
              <div className="flex items-center justify-between text-sm font-semibold text-white">
                <span className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-zinc-300" />
                  {d.mount_point} {d.label && `(${d.label})`}
                </span>
                {isTarget && (
                  <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-zinc-200">
                    Target
                  </span>
                )}
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]">
                <div
                  className={`h-full rounded-full ${
                    pct > 88 ? "bg-red-500" : pct > 70 ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-slate-400">
                <span>{formatBytes(d.available_bytes)} free</span>
                <span>{formatBytes(d.total_bytes)} total</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Moved Games Undo */}
      {movedGames.length > 0 && (
        <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">
            Moved Games ({movedGames.length})
          </h3>
          <div className="space-y-2">
            {movedGames.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{m.name}</div>
                  <div className="font-mono-path mt-0.5 truncate text-[11px] text-slate-400">
                    {m.original_path} → {m.target_path}
                  </div>
                </div>
                <button
                  onClick={() => handleUndo(m)}
                  disabled={movingId === m.id}
                  className="flex items-center gap-1.5 rounded-xl border border-[rgba(255,255,255,0.08)] px-3 py-1.5 text-slate-200 hover:bg-[#1a1a1e] disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo Move
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Installed Games */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Installed Games ({installedGames.length})
        </h3>
        {installedGames.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No Steam or Epic installed games detected yet.
          </p>
        ) : (
          <div className="space-y-2">
            {installedGames.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-white">{g.name}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${storeBadgeClasses(
                        g.store
                      )}`}
                    >
                      {g.store}
                    </span>
                    {g.is_moved && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Junction Active
                      </span>
                    )}
                  </div>
                  <div className="font-mono-path mt-0.5 truncate text-[11px] text-slate-500">
                    {g.install_path}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {g.size_bytes > 0 && (
                    <span className="font-mono-path text-slate-300">
                      {formatBytes(g.size_bytes)}
                    </span>
                  )}
                  <button
                    onClick={() => handleMove(g)}
                    disabled={g.is_moved || movingId === g.id || !targetDrive}
                    className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1.5 font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-40"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    {movingId === g.id ? "Moving..." : `Move → ${targetDrive || "?"}`}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
