import { useEffect, useMemo, useState } from "react";
import { Command, RefreshCw, Search, ShieldCheck } from "lucide-react";
import type { DetectedGame, ViewId } from "../types";
import type { Translations } from "../lib/i18n";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  games: DetectedGame[];
  t: Translations;
  onNavigate: (view: ViewId) => void;
  onScan: () => void;
  onBackupAll: () => void;
}

export function CommandPalette({
  open,
  onClose,
  games,
  t,
  onNavigate,
  onScan,
  onBackupAll,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const navItems: { id: ViewId; label: string }[] = [
    { id: "dashboard", label: t.nav.dashboard },
    { id: "backup", label: t.nav.backup },
    { id: "restore", label: t.nav.restore },
    { id: "synclink", label: t.nav.synclink },
    { id: "mover", label: t.nav.mover },
    { id: "scheduled", label: t.nav.scheduled },
    { id: "rules", label: t.nav.rules },
    { id: "settings", label: t.nav.settings },
  ];

  const matchedGames = useMemo(() => {
    if (!query.trim()) return games.slice(0, 6);
    const q = query.toLowerCase();
    return games.filter((g) => g.name.toLowerCase().includes(q)).slice(0, 10);
  }, [games, query]);

  const matchedNav = useMemo(() => {
    if (!query.trim()) return navItems;
    const q = query.toLowerCase();
    return navItems.filter((n) => n.label.toLowerCase().includes(q));
  }, [navItems, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-24 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#2d374e] bg-[#0f131d] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#242c40] px-4 py-3.5">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 outline-none"
          />
          <kbd className="rounded bg-[#181e2e] px-1.5 py-0.5 text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 space-y-3 overflow-y-auto p-3 text-xs">
          {/* Quick Actions */}
          <div>
            <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Actions
            </div>
            <div className="space-y-1">
              <button
                onClick={() => {
                  onScan();
                  onClose();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-slate-200 hover:bg-[#181e2e]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-indigo-400" />
                {t.scanPc}
              </button>
              <button
                onClick={() => {
                  onBackupAll();
                  onClose();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-slate-200 hover:bg-[#181e2e]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {t.backupAll} ({games.length})
              </button>
            </div>
          </div>

          {/* Navigation */}
          {matchedNav.length > 0 && (
            <div>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Navigation
              </div>
              <div className="grid grid-cols-2 gap-1">
                {matchedNav.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => {
                      onNavigate(n.id);
                      onClose();
                    }}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-slate-300 hover:bg-[#181e2e] hover:text-white"
                  >
                    <Command className="h-3 w-3 text-slate-500" />
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Games */}
          {matchedGames.length > 0 && (
            <div>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Games ({games.length})
              </div>
              <div className="space-y-1">
                {matchedGames.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => {
                      onNavigate("backup");
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-slate-200 hover:bg-[#181e2e]"
                  >
                    <span className="truncate font-medium">{g.name}</span>
                    <span className="text-[10px] text-slate-500">{g.store}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
