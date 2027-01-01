import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Database,
  FolderOpen,
  Gamepad2,
  Grid,
  Link2,
  List,
  PackagePlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes, formatRelativeDate, storeBadgeClasses } from "../lib/format";
import type {
  DetectedGame,
  ExitWatcherStatus,
  GameplayWatcherStatus,
  MigrationCandidate,
  SaveHealthReport,
  SaveProfile,
} from "../types";

interface BackupViewProps {
  games: DetectedGame[];
  watcher: GameplayWatcherStatus;
  exitWatcher: ExitWatcherStatus;
  busy: boolean;
  onScan: () => void;
  onBackupSelected: (ids: string[], note?: string) => void;
  onStartWatcher: (ids: string[], intervalMinutes: number) => void;
  onStopWatcher: () => void;
  onToggleExitWatcher: () => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

const STORES = ["All", "Steam", "Non-Steam", "Epic", "GOG", "Emulator", "Custom"];

function steamCoverUrl(steamId?: number | null): string | null {
  if (!steamId) return null;
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamId}/header.jpg`;
}

export function BackupView({
  games,
  watcher,
  exitWatcher,
  busy,
  onScan,
  onBackupSelected,
  onStartWatcher,
  onStopWatcher,
  onToggleExitWatcher,
  onToast,
}: BackupViewProps) {
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("All");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [intervalMinutes, setIntervalMinutes] = useState(watcher.interval_minutes || 5);
  const [note, setNote] = useState("");
  const [profiles, setProfiles] = useState<SaveProfile[]>([]);
  const [profileName, setProfileName] = useState("");
  const [health, setHealth] = useState<SaveHealthReport | null>(null);
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [migrationTargets, setMigrationTargets] = useState<MigrationCandidate[]>([]);
  const [migrateSource, setMigrateSource] = useState("");
  const [migrateTarget, setMigrateTarget] = useState("");

  const filtered = useMemo(() => {
    return games.filter((g) => {
      const matchStore =
        storeFilter === "All" || g.store.toLowerCase() === storeFilter.toLowerCase();
      const matchSearch =
        !search.trim() || g.name.toLowerCase().includes(search.toLowerCase());
      return matchStore && matchSearch;
    });
  }, [games, search, storeFilter]);

  const focused = games.find((g) => g.id === focusedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (!focused) {
      setProfiles([]);
      setHealth(null);
      return;
    }
    void api.listProfiles(focused.id).then(setProfiles);
    void api.checkGameHealth(focused.id).then(setHealth).catch(() => setHealth(null));
  }, [focused?.id]);

  const handleExportBundle = async () => {
    if (!focused) return;
    const dest = await api.saveBundleFile(focused.name.replace(/[^a-zA-Z0-9_-]+/g, "_"));
    if (!dest) return;
    try {
      const msg = await api.exportSaveBundle(focused.id, dest);
      onToast("success", msg);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleOpenMigrator = async () => {
    if (!focused) return;
    try {
      const targets = await api.listMigrationTargets(focused.id);
      setMigrationTargets(targets);
      setMigrateSource(focused.resolved_paths[0]?.path ?? "");
      setMigrateTarget(targets.find((t) => t.path !== focused.resolved_paths[0]?.path)?.path ?? "");
      setMigrateOpen(true);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleRunMigration = async () => {
    if (!focused || !migrateSource || !migrateTarget) return;
    try {
      const msg = await api.migrateSaveFolder(migrateSource, migrateTarget, focused.name);
      onToast("success", msg);
      setMigrateOpen(false);
      onScan();
    } catch (err) {
      onToast("error", String(err));
    }
  };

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

  const handleCreateProfile = async () => {
    if (!focused || !profileName.trim()) return;
    try {
      await api.createProfile(focused.id, profileName.trim());
      setProfileName("");
      setProfiles(await api.listProfiles(focused.id));
      onToast("success", `Perfil salvo para ${focused.name}!`);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleSwitchProfile = async (p: SaveProfile) => {
    try {
      const msg = await api.switchProfile(p.id);
      onToast("success", `Perfil "${p.name}" ativado! ${msg}`);
      onScan();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleDeleteProfile = async (p: SaveProfile) => {
    if (!focused) return;
    try {
      await api.deleteProfile(p.id);
      setProfiles(await api.listProfiles(focused.id));
      onToast("info", `Perfil "${p.name}" removido.`);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242c40] px-7 py-4">
        <div>
          <h2 className="text-xl font-bold text-white">Backup de Saves</h2>
          <p className="text-xs text-slate-400">
            {games.length} detectados · {selectedIds.length} selecionados
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar jogos..."
              className="w-52 rounded-xl border border-[#242c40] bg-[#111520] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex rounded-xl border border-[#242c40] bg-[#111520] p-0.5">
            <button
              onClick={() => setViewMode("list")}
              className={`rounded-lg p-1.5 ${
                viewMode === "list" ? "bg-indigo-600 text-white" : "text-slate-400"
              }`}
              title="Lista"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={`rounded-lg p-1.5 ${
                viewMode === "grid" ? "bg-indigo-600 text-white" : "text-slate-400"
              }`}
              title="Capas"
            >
              <Grid className="h-4 w-4" />
            </button>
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
            ? "Desmarcar Todos"
            : "Selecionar Todos"}
        </button>
      </div>

      {/* Split View: List/Grid + Details */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        <div className="overflow-y-auto border-r border-[#242c40] p-4 lg:col-span-7">
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-slate-500">
              <ShieldCheck className="h-10 w-10 opacity-30" />
              <p className="text-sm">Nenhum save encontrado neste filtro.</p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              {filtered.map((g) => {
                const checked = selectedIds.includes(g.id);
                const cover = steamCoverUrl(g.steam_id);
                const isFocused = focused?.id === g.id;
                return (
                  <div
                    key={g.id}
                    onClick={() => setFocusedId(g.id)}
                    className={`group cursor-pointer overflow-hidden rounded-2xl border bg-[#111520] transition ${
                      isFocused
                        ? "border-indigo-500 ring-1 ring-indigo-500/40"
                        : "border-[#242c40] hover:border-indigo-500/40"
                    }`}
                  >
                    <div className="relative h-24 w-full overflow-hidden bg-gradient-to-br from-[#1e1b4b] to-[#090b10]">
                      {cover ? (
                        <img
                          src={cover}
                          alt={g.name}
                          className="h-full w-full object-cover opacity-90 transition group-hover:scale-105"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-indigo-400/40">
                          <Gamepad2 className="h-8 w-8" />
                        </div>
                      )}
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(g.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-2 top-2 h-4 w-4 rounded accent-indigo-500"
                      />
                      <span
                        className={`absolute right-2 top-2 rounded border px-1.5 py-0.5 text-[9px] font-semibold backdrop-blur ${storeBadgeClasses(
                          g.store
                        )}`}
                      >
                        {g.store}
                      </span>
                    </div>
                    <div className="p-2.5">
                      <div className="truncate text-xs font-semibold text-white">{g.name}</div>
                      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                        <span>{g.file_count} files</span>
                        <span className="font-mono-path">{formatBytes(g.total_size_bytes)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filtered.map((g) => {
                const checked = selectedIds.includes(g.id);
                const isFocused = focused?.id === g.id;
                const cover = steamCoverUrl(g.steam_id);
                return (
                  <div
                    key={g.id}
                    onClick={() => setFocusedId(g.id)}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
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
                      className="h-4 w-4 rounded accent-indigo-500"
                    />
                    <div className="h-9 w-16 shrink-0 overflow-hidden rounded-lg bg-[#1e1b4b]/60">
                      {cover ? (
                        <img
                          src={cover}
                          alt={g.name}
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-indigo-300/40">
                          <Gamepad2 className="h-4 w-4" />
                        </div>
                      )}
                    </div>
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
                        <span>{formatRelativeDate(g.last_modified)}</span>
                        {g.snapshot_count > 0 && (
                          <span className="text-emerald-400">{g.snapshot_count} snapshot(s)</span>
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

        {/* Details Inspector + Save Profiles */}
        <div className="overflow-y-auto bg-[#0d1018] p-5 lg:col-span-5">
          {!focused ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              Selecione um jogo para ver detalhes e perfis.
            </div>
          ) : (
            <div className="space-y-4">
              {steamCoverUrl(focused.steam_id) && (
                <img
                  src={steamCoverUrl(focused.steam_id)!}
                  alt={focused.name}
                  className="h-28 w-full rounded-xl object-cover shadow-lg"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = "none";
                  }}
                />
              )}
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
                  {focused.is_official ? "Regra Oficial" : "Regra Customizada"} · Último backup:{" "}
                  {formatRelativeDate(focused.last_backup_at)}
                </p>
                {/* Action pills: Save Guardian + Bundle + Store Migrator */}
                <div className="mt-3 flex flex-wrap gap-2">
                  {health && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                        health.status === "critical"
                          ? "bg-red-500/15 text-red-300"
                          : health.status === "warning"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {health.status === "healthy" ? (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      )}
                      {health.status === "healthy"
                        ? "Guardian: Íntegro"
                        : health.status === "warning"
                        ? "Guardian: Atenção"
                        : "Guardian: Crítico"}
                    </span>
                  )}
                  <button
                    onClick={handleExportBundle}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#242c40] bg-[#111520] px-2.5 py-1 text-[11px] font-medium text-indigo-300 hover:bg-[#181e2e]"
                  >
                    <PackagePlus className="h-3.5 w-3.5" /> Exportar .gscbundle
                  </button>
                  <button
                    onClick={handleOpenMigrator}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#242c40] bg-[#111520] px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-[#181e2e]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" /> Migrar Loja
                  </button>
                </div>
                {health && health.issues.length > 0 && (
                  <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                    {health.issues.map((issue, idx) => (
                      <div key={idx}>• {issue}</div>
                    ))}
                  </div>
                )}
              </div>

              {(focused.backup_warning || focused.restore_warning) && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" /> Aviso
                  </div>
                  {focused.backup_warning && <p className="mt-1">{focused.backup_warning}</p>}
                  {focused.restore_warning && <p className="mt-1">{focused.restore_warning}</p>}
                </div>
              )}

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <FolderOpen className="h-3.5 w-3.5" /> Diretórios ({focused.resolved_paths.length})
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

              {/* Save Profiles */}
              <div className="rounded-xl border border-[#242c40] bg-[#111520] p-3.5">
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  <UserCheck className="h-3.5 w-3.5" /> Perfis de Save ({profiles.length})
                </h4>
                <div className="flex gap-2">
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="Ex.: Run Vanilla / Com Mods"
                    className="flex-1 rounded-lg border border-[#242c40] bg-[#090b10] px-2.5 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
                  />
                  <button
                    onClick={handleCreateProfile}
                    disabled={!profileName.trim()}
                    className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" /> Salvar
                  </button>
                </div>
                {profiles.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {profiles.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-[#242c40] bg-[#0d1018] px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-200">{p.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {p.file_count} files · {formatBytes(p.size_bytes)}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => handleSwitchProfile(p)}
                            className="rounded bg-emerald-600/90 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                          >
                            Ativar
                          </button>
                          <button
                            onClick={() => handleDeleteProfile(p)}
                            className="rounded p-1 text-slate-400 hover:text-red-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#242c40] bg-[#0d1018] px-7 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nota opcional..."
            className="w-44 rounded-xl border border-[#242c40] bg-[#111520] px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
          />
          <button
            onClick={() => {
              onBackupSelected(selectedIds, note.trim() || undefined);
              setNote("");
            }}
            disabled={busy || selectedIds.length === 0}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            Backup ({selectedIds.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onToggleExitWatcher}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              exitWatcher.active
                ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-200"
                : "border-[#242c40] bg-[#111520] text-slate-400 hover:text-slate-200"
            }`}
          >
            {exitWatcher.active ? "● Auto-Backup ao Sair ON" : "Auto-Backup ao Sair OFF"}
          </button>

          <div className="flex items-center gap-2 rounded-xl border border-[#242c40] bg-[#111520] px-2.5 py-1.5">
            <span className="text-[11px] text-slate-400">Timer</span>
            <select
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              disabled={watcher.active}
              className="rounded border border-[#242c40] bg-[#090b10] px-1.5 py-0.5 text-xs text-white outline-none"
            >
              <option value={1}>1m</option>
              <option value={5}>5m</option>
              <option value={10}>10m</option>
              <option value={15}>15m</option>
              <option value={30}>30m</option>
            </select>
            {watcher.active ? (
              <button
                onClick={onStopWatcher}
                className="flex items-center gap-1 rounded-lg bg-red-600/90 px-2.5 py-1 text-xs font-semibold text-white"
              >
                <Square className="h-3 w-3" /> Stop
              </button>
            ) : (
              <button
                onClick={() => onStartWatcher(selectedIds, intervalMinutes)}
                disabled={selectedIds.length === 0}
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
              >
                <Play className="h-3 w-3" /> Watch
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Store Save Migrator Modal */}
      {migrateOpen && focused && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          onClick={() => setMigrateOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-[#2d374e] bg-[#0f131d] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                Migrar Save entre Lojas — {focused.name}
              </h3>
              <button
                onClick={() => setMigrateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-[#181e2e]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-slate-400">Origem (atual)</label>
                <input
                  value={migrateSource}
                  onChange={(e) => setMigrateSource(e.target.value)}
                  className="font-mono-path w-full rounded-xl border border-[#242c40] bg-[#090b10] px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Destino sugerido</label>
                <select
                  value={migrateTarget}
                  onChange={(e) => setMigrateTarget(e.target.value)}
                  className="font-mono-path w-full rounded-xl border border-[#242c40] bg-[#090b10] px-3 py-2 text-white outline-none"
                >
                  {migrationTargets.map((mt) => (
                    <option key={mt.path} value={mt.path}>
                      [{mt.label}] {mt.path} {mt.exists ? `(${mt.file_count} files)` : "(novo)"}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-slate-500">
                Se o destino já tiver arquivos, um backup de segurança é criado automaticamente em `_PreMigration/`.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setMigrateOpen(false)}
                  className="rounded-xl border border-[#242c40] px-3.5 py-2 text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleRunMigration}
                  disabled={!migrateSource || !migrateTarget}
                  className="rounded-xl bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                >
                  Migrar Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
