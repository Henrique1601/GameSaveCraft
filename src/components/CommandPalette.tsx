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
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-24 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-white/[0.12] bg-[#141417] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.075] px-4 py-3">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="flex-1 bg-transparent text-[13px] text-zinc-100 placeholder-zinc-500 outline-none"
          />
          <kbd className="rounded border border-white/[0.08] bg-[#0a0a0b] px-1.5 py-0.5 text-[10px] text-zinc-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 space-y-3 overflow-y-auto p-2 text-[12px]">
          <div>
            <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Ações
            </div>
            <button
              onClick={() => {
                onScan();
                onClose();
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-zinc-200 transition hover:bg-white/[0.06]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-zinc-400" />
              {t.scanPc}
            </button>
            <button
              onClick={() => {
                onBackupAll();
                onClose();
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-zinc-200 transition hover:bg-white/[0.06]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              {t.backupAll} ({games.length})
            </button>
          </div>

          {matchedNav.length > 0 && (
            <div>
              <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Navegação
              </div>
              <div className="grid grid-cols-2 gap-0.5">
                {matchedNav.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => {
                      onNavigate(n.id);
                      onClose();
                    }}
                    className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-50"
                  >
                    <Command className="h-3 w-3 text-zinc-500" />
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedGames.length > 0 && (
            <div>
              <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Jogos ({games.length})
              </div>
              {matchedGames.map((g) => (
                <button
                  key={g.id}
                  onClick={() => {
                    onNavigate("backup");
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-zinc-200 transition hover:bg-white/[0.06]"
                >
                  <span className="truncate font-medium">{g.name}</span>
                  <span className="text-[10px] text-zinc-500">{g.store}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
