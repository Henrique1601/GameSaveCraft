import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Database,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Grid,
  HardDrive,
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
  DriveInfo,
  ExitWatcherStatus,
  GameplayWatcherStatus,
  MigrationCandidate,
  SaveHealthReport,
  SaveProfile,
} from "../types";

interface BackupViewProps {
  games: DetectedGame[];
  drives: DriveInfo[];
  scanRoots: string[];
  watcher: GameplayWatcherStatus;
  exitWatcher: ExitWatcherStatus;
  busy: boolean;
  onScan: () => void;
  onAddScanRoots: (roots: string[]) => void;
  onRemoveScanRoot: (root: string) => void;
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
  drives,
  scanRoots,
  watcher,
  exitWatcher,
  busy,
  onScan,
  onAddScanRoots,
  onRemoveScanRoot,
  onBackupSelected,
  onStartWatcher,
  onStopWatcher,
  onToggleExitWatcher,
  onToast,
}: BackupViewProps) {
  const [search, setSearch] = useState("");
  const [storeFilter, setStoreFilter] = useState("All");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [showSources, setShowSources] = useState(false);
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

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    setSelectedIds(
      selectedIds.length === filtered.length ? [] : filtered.map((g) => g.id)
    );
  };

  const handleAddFolders = async () => {
    const folders = await api.pickMultipleFolders("Selecione pastas ou discos de jogos");
    if (folders.length > 0) {
      onAddScanRoots(folders);
    }
  };

  const toggleDriveRoot = (mount: string) => {
    const exists = scanRoots.some((r) => r.toLowerCase() === mount.toLowerCase());
    if (exists) {
      onRemoveScanRoot(mount);
    } else {
      onAddScanRoots([mount]);
    }
  };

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
      setMigrateTarget(
        targets.find((t) => t.path !== focused.resolved_paths[0]?.path)?.path ?? ""
      );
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

  const handleCreateProfile = async () => {
    if (!focused || !profileName.trim()) return;
    try {
      await api.createProfile(focused.id, profileName.trim());
      setProfileName("");
      setProfiles(await api.listProfiles(focused.id));
      onToast("success", `Perfil salvo para ${focused.name}.`);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleSwitchProfile = async (p: SaveProfile) => {
    try {
      const msg = await api.switchProfile(p.id);
      onToast("success", `Perfil "${p.name}" ativado. ${msg}`);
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
    <div className="flex h-full flex-col overflow-hidden bg-[#0a0a0b]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.075] px-6 py-3.5">
        <div>
          <h2 className="text-[16px] font-semibold tracking-tight text-zinc-50">
            Backup de Saves
          </h2>
          <p className="tnum text-[11px] text-zinc-500">
            {games.length} detectados · {selectedIds.length} selecionados
            {scanRoots.length > 0 && ` · ${scanRoots.length} fonte(s) extra`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar jogos..."
              className="w-48 rounded-md border border-white/[0.08] bg-[#141417] py-1.5 pl-8 pr-2.5 text-[12px] text-zinc-100 placeholder-zinc-500 outline-none focus:border-white/25"
            />
          </div>
          <button
            onClick={() => setShowSources((v) => !v)}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-medium transition ${
              showSources || scanRoots.length > 0
                ? "border-white/20 bg-white/[0.06] text-zinc-100"
                : "border-white/[0.08] bg-[#141417] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            Discos & Pastas
          </button>
          <div className="flex rounded-md border border-white/[0.08] bg-[#141417] p-0.5">
            <button
              onClick={() => setViewMode("list")}
              className={`rounded p-1 ${
                viewMode === "list" ? "bg-white/10 text-zinc-100" : "text-zinc-500"
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={`rounded p-1 ${
                viewMode === "grid" ? "bg-white/10 text-zinc-100" : "text-zinc-500"
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            onClick={onScan}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141417] px-2.5 py-1.5 text-[12px] font-medium text-zinc-200 transition hover:bg-[#1a1a1e] disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
            Scan
          </button>
        </div>
      </div>

      {/* Collapsible Batch Scan Roots (Drives & Folders) */}
      {showSources && (
        <div className="space-y-2.5 border-b border-white/[0.075] bg-[#0e0e10] px-6 py-3 text-[12px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Discos:
              </span>
              {drives.map((d) => {
                const active = scanRoots.some(
                  (r) => r.toLowerCase() === d.mount_point.toLowerCase()
                );
                return (
                  <button
                    key={d.mount_point}
                    onClick={() => toggleDriveRoot(d.mount_point)}
                    className={`tnum flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-white/30 bg-zinc-100 text-zinc-950"
                        : "border-white/[0.08] bg-[#141417] text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    <HardDrive className="h-3 w-3" />
                    {d.mount_point} {d.label && `(${d.label})`}
                  </button>
                );
              })}
            </div>
            <button
              onClick={handleAddFolders}
              className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-zinc-200"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Adicionar Pastas (Lote)
            </button>
          </div>
          {scanRoots.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-zinc-500">Ativos:</span>
              {scanRoots.map((root) => (
                <span
                  key={root}
                  className="font-mono-path inline-flex items-center gap-1.5 rounded border border-white/[0.1] bg-[#141417] px-2 py-0.5 text-[11px] text-zinc-300"
                >
                  {root}
                  <button
                    onClick={() => onRemoveScanRoot(root)}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Store Filters */}
      <div className="flex items-center justify-between border-b border-white/[0.075] bg-[#0e0e10] px-6 py-2">
        <div className="flex flex-wrap gap-1">
          {STORES.map((st) => (
            <button
              key={st}
              onClick={() => setStoreFilter(st)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                storeFilter === st
                  ? "bg-white/[0.1] text-zinc-50"
                  : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <button
          onClick={toggleAll}
          className="text-[11px] font-medium text-zinc-400 transition hover:text-zinc-100"
        >
          {selectedIds.length === filtered.length && filtered.length > 0
            ? "Limpar seleção"
            : "Selecionar todos"}
        </button>
      </div>

      {/* Split Pane */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        <div className="overflow-y-auto border-r border-white/[0.075] p-3 lg:col-span-7">
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-zinc-500">
              <ShieldCheck className="h-8 w-8 opacity-30" />
              <p className="text-[13px]">Nenhum save encontrado neste filtro.</p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-3">
              {filtered.map((g) => {
                const checked = selectedIds.includes(g.id);
                const cover = steamCoverUrl(g.steam_id);
                const isFocused = focused?.id === g.id;
                return (
                  <div
                    key={g.id}
                    onClick={() => setFocusedId(g.id)}
                    className={`group cursor-pointer overflow-hidden rounded-lg border bg-[#141417] transition ${
                      isFocused
                        ? "border-white/30"
                        : "border-white/[0.075] hover:border-white/20"
                    }`}
                  >
                    <div className="relative h-24 w-full overflow-hidden bg-[#1a1a1e]">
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
                        <div className="flex h-full items-center justify-center text-zinc-700">
                          <Gamepad2 className="h-7 w-7" />
                        </div>
                      )}
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(g.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-2 top-2 h-3.5 w-3.5 accent-zinc-100"
                      />
                    </div>
                    <div className="p-2.5">
                      <div className="truncate text-[12px] font-medium text-zinc-100">
                        {g.name}
                      </div>
                      <div className="tnum mt-1 flex justify-between text-[10px] text-zinc-500">
                        <span>{g.store}</span>
                        <span>{formatBytes(g.total_size_bytes)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05] overflow-hidden rounded-lg border border-white/[0.075] bg-[#141417]">
              {filtered.map((g) => {
                const checked = selectedIds.includes(g.id);
                const isFocused = focused?.id === g.id;
                const cover = steamCoverUrl(g.steam_id);
                return (
                  <div
                    key={g.id}
                    onClick={() => setFocusedId(g.id)}
                    className={`flex cursor-pointer items-center gap-3 px-3 py-2 transition ${
                      isFocused ? "bg-white/[0.06]" : "hover:bg-white/[0.025]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(g.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-3.5 w-3.5 accent-zinc-100"
                    />
                    <div className="h-8 w-14 shrink-0 overflow-hidden rounded bg-[#1a1a1e]">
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
                        <div className="flex h-full items-center justify-center text-zinc-700">
                          <Gamepad2 className="h-3.5 w-3.5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-zinc-100">
                          {g.name}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${storeBadgeClasses(
                            g.store
                          )}`}
                        >
                          {g.store}
                        </span>
                        {g.is_linked && (
                          <Link2 className="h-3 w-3 text-emerald-400" />
                        )}
                        {g.resolved_registry.length > 0 && (
                          <Database className="h-3 w-3 text-zinc-500" />
                        )}
                        {(g.backup_warning || g.restore_warning) && (
                          <AlertTriangle className="h-3 w-3 text-amber-400" />
                        )}
                      </div>
                      <div className="tnum mt-0.5 flex items-center gap-2.5 text-[11px] text-zinc-500">
                        <span>{g.file_count} arq</span>
                        <span>{formatRelativeDate(g.last_modified)}</span>
                        {g.snapshot_count > 0 && (
                          <span className="text-emerald-400">{g.snapshot_count} snap</span>
                        )}
                      </div>
                    </div>
                    <div className="tnum font-mono-path text-[11px] text-zinc-400">
                      {formatBytes(g.total_size_bytes)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector */}
        <div className="overflow-y-auto bg-[#0e0e10] p-5 lg:col-span-5">
          {!focused ? (
            <div className="flex h-full items-center justify-center text-[12px] text-zinc-500">
              Selecione um jogo para inspecionar caminhos e perfis.
            </div>
          ) : (
            <div className="space-y-4">
              {steamCoverUrl(focused.steam_id) && (
                <img
                  src={steamCoverUrl(focused.steam_id)!}
                  alt={focused.name}
                  className="h-28 w-full rounded-lg object-cover ring-1 ring-white/10"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = "none";
                  }}
                />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold tracking-tight text-zinc-50">
                    {focused.name}
                  </h3>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${storeBadgeClasses(
                      focused.store
                    )}`}
                  >
                    {focused.store}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {focused.is_official ? "Regra oficial" : "Regra customizada"} · Último backup:{" "}
                  {formatRelativeDate(focused.last_backup_at)}
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {health && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                        health.status === "critical"
                          ? "border-red-500/25 bg-red-500/[0.08] text-red-300"
                          : health.status === "warning"
                          ? "border-amber-500/25 bg-amber-500/[0.08] text-amber-300"
                          : "border-emerald-500/20 bg-emerald-500/[0.07] text-emerald-300"
                      }`}
                    >
                      {health.status === "healthy" ? (
                        <ShieldCheck className="h-3 w-3" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      {health.status === "healthy"
                        ? "Íntegro"
                        : health.status === "warning"
                        ? "Atenção"
                        : "Crítico"}
                    </span>
                  )}
                  <button
                    onClick={handleExportBundle}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141417] px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-[#1a1a1e]"
                  >
                    <PackagePlus className="h-3 w-3 text-zinc-400" /> .gscbundle
                  </button>
                  <button
                    onClick={handleOpenMigrator}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141417] px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-[#1a1a1e]"
                  >
                    <ArrowLeftRight className="h-3 w-3 text-zinc-400" /> Migrar Loja
                  </button>
                </div>
                {health && health.issues.length > 0 && (
                  <div className="mt-2 rounded-md border border-amber-500/20 bg-amber-500/[0.06] px-2.5 py-2 text-[11px] text-amber-200">
                    {health.issues.map((issue, idx) => (
                      <div key={idx}>• {issue}</div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  <FolderOpen className="h-3 w-3" /> Diretórios ({focused.resolved_paths.length})
                </div>
                <div className="space-y-1.5">
                  {focused.resolved_paths.map((sp, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-white/[0.075] bg-[#141417] p-2.5 text-[11px]"
                    >
                      <div className="font-mono-path break-all text-zinc-200">{sp.path}</div>
                      <div className="tnum mt-1 flex items-center justify-between text-[10px] text-zinc-500">
                        <span>
                          {sp.file_count} arq · {formatBytes(sp.size_bytes)}
                        </span>
                        {sp.is_junction && (
                          <span className="text-emerald-400">
                            Junction → {sp.junction_target ?? "linkado"}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Save Profiles */}
              <div className="rounded-lg border border-white/[0.075] bg-[#141417] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  <UserCheck className="h-3 w-3" /> Perfis de Save ({profiles.length})
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="Ex.: Vanilla / Mods"
                    className="flex-1 rounded-md border border-white/[0.08] bg-[#0a0a0b] px-2.5 py-1.5 text-[12px] text-zinc-100 outline-none focus:border-white/25"
                  />
                  <button
                    onClick={handleCreateProfile}
                    disabled={!profileName.trim()}
                    className="flex items-center gap-1 rounded-md bg-zinc-100 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-950 disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" /> Salvar
                  </button>
                </div>
                {profiles.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {profiles.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-md border border-white/[0.06] bg-[#0e0e10] px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-zinc-200">{p.name}</div>
                          <div className="tnum text-[10px] text-zinc-500">
                            {p.file_count} arq · {formatBytes(p.size_bytes)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleSwitchProfile(p)}
                            className="rounded border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-zinc-100 hover:bg-white/10"
                          >
                            Ativar
                          </button>
                          <button
                            onClick={() => handleDeleteProfile(p)}
                            className="rounded p-1 text-zinc-500 hover:text-red-400"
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

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.075] bg-[#0e0e10] px-6 py-2.5">
        <div className="flex items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nota opcional..."
            className="w-44 rounded-md border border-white/[0.08] bg-[#141417] px-2.5 py-1.5 text-[12px] text-zinc-100 placeholder-zinc-500 outline-none focus:border-white/25"
          />
          <button
            onClick={() => {
              onBackupSelected(selectedIds, note.trim() || undefined);
              setNote("");
            }}
            disabled={busy || selectedIds.length === 0}
            className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-3.5 py-1.5 text-[12px] font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-35"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Backup ({selectedIds.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleExitWatcher}
            className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition ${
              exitWatcher.active
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-white/[0.08] bg-[#141417] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {exitWatcher.active ? "● Auto-Backup ao Sair ON" : "Auto-Backup ao Sair"}
          </button>

          <div className="flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141417] px-2 py-1">
            <select
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              disabled={watcher.active}
              className="bg-transparent text-[11px] text-zinc-200 outline-none"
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
                className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white"
              >
                <Square className="h-2.5 w-2.5" /> Stop
              </button>
            ) : (
              <button
                onClick={() => onStartWatcher(selectedIds, intervalMinutes)}
                disabled={selectedIds.length === 0}
                className="flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium text-zinc-100 hover:bg-white/20 disabled:opacity-35"
              >
                <Play className="h-2.5 w-2.5" /> Watch
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Store Save Migrator Modal */}
      {migrateOpen && focused && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm"
          onClick={() => setMigrateOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-white/[0.12] bg-[#141417] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-zinc-50">
                Migrar Save entre Lojas — {focused.name}
              </h3>
              <button
                onClick={() => setMigrateOpen(false)}
                className="rounded p-1 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-[12px]">
              <div>
                <label className="mb-1 block text-zinc-400">Origem</label>
                <input
                  value={migrateSource}
                  onChange={(e) => setMigrateSource(e.target.value)}
                  className="font-mono-path w-full rounded-md border border-white/[0.1] bg-[#0a0a0b] px-3 py-2 text-zinc-100 outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Destino</label>
                <select
                  value={migrateTarget}
                  onChange={(e) => setMigrateTarget(e.target.value)}
                  className="font-mono-path w-full rounded-md border border-white/[0.1] bg-[#0a0a0b] px-3 py-2 text-zinc-100 outline-none"
                >
                  {migrationTargets.map((mt) => (
                    <option key={mt.path} value={mt.path}>
                      [{mt.label}] {mt.path} {mt.exists ? `(${mt.file_count} arq)` : "(novo)"}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setMigrateOpen(false)}
                  className="rounded-md border border-white/[0.1] px-3 py-1.5 text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleRunMigration}
                  disabled={!migrateSource || !migrateTarget}
                  className="rounded-md bg-zinc-100 px-3.5 py-1.5 font-semibold text-zinc-950 disabled:opacity-40"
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
