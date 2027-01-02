import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  FolderOpen,
  GitBranch,
  Link2,
  RefreshCw,
  Search,
  Unlink,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import type {
  BatchSyncResult,
  CloudProviderInfo,
  CloudRelinkCandidate,
  DetectedGame,
  SyncLinkRecord,
  SyncToolStatus,
} from "../types";

interface SyncLinkViewProps {
  providers: CloudProviderInfo[];
  links: SyncLinkRecord[];
  games: DetectedGame[];
  busy: boolean;
  onRefresh: () => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function SyncLinkView({
  providers,
  links,
  games,
  busy,
  onRefresh,
  onToast,
}: SyncLinkViewProps) {
  const detectedDefault = providers.find((p) => p.detected);
  const [selectedCloudPath, setSelectedCloudPath] = useState(detectedDefault?.path ?? "");
  const [selectedProviderName, setSelectedProviderName] = useState(
    detectedDefault?.name ?? "Pasta Customizada"
  );
  const [search, setSearch] = useState("");
  const [selectedGameIds, setSelectedGameIds] = useState<string[]>([]);
  const [selectedLinkIds, setSelectedLinkIds] = useState<string[]>([]);
  const [selectedRelinkPaths, setSelectedRelinkPaths] = useState<string[]>([]);
  const [relinkCandidates, setRelinkCandidates] = useState<CloudRelinkCandidate[]>([]);
  const [batchResult, setBatchResult] = useState<BatchSyncResult | null>(null);
  const [tools, setTools] = useState<SyncToolStatus>({
    git_available: false,
    rclone_available: false,
  });
  const [gitRemote, setGitRemote] = useState("");
  const [rcloneRemote, setRcloneRemote] = useState("");

  useEffect(() => {
    void api.checkSyncTools().then(setTools);
  }, []);

  const unlinkableGames = useMemo(() => {
    return games.filter(
      (g) =>
        !g.is_linked &&
        g.resolved_paths.length > 0 &&
        (!search.trim() || g.name.toLowerCase().includes(search.toLowerCase()))
    );
  }, [games, search]);

  const handleChooseCustomCloud = async () => {
    const dir = await api.pickFolder("Selecione a pasta da nuvem");
    if (dir) {
      setSelectedCloudPath(dir);
      setSelectedProviderName("Pasta Customizada");
    }
  };

  const handleLinkSingle = async (game: DetectedGame) => {
    const dirPath = game.resolved_paths[0]?.path;
    if (!dirPath || !selectedCloudPath) {
      onToast("error", "Selecione um destino na nuvem primeiro.");
      return;
    }
    try {
      await api.linkGameSave(
        game.id,
        game.name,
        dirPath,
        selectedCloudPath,
        selectedProviderName
      );
      onToast("success", `${game.name} linkado em ${selectedProviderName}.`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleLinkBatch = async () => {
    if (!selectedCloudPath) {
      onToast("error", "Selecione um destino na nuvem primeiro.");
      return;
    }
    const items = unlinkableGames
      .filter((g) => selectedGameIds.includes(g.id) && g.resolved_paths[0]?.path)
      .map((g) => ({
        game_id: g.id,
        game_name: g.name,
        original_path: g.resolved_paths[0].path,
      }));
    if (items.length === 0) return;
    const res = await api.linkGameSavesBatch(
      items,
      selectedCloudPath,
      selectedProviderName
    );
    setBatchResult(res);
    setSelectedGameIds([]);
    onToast(
      res.failed === 0 ? "success" : "info",
      `Lote linkado: ${res.succeeded}/${res.total} sucesso(s).`
    );
    onRefresh();
  };

  const handleUnlinkBatch = async () => {
    if (selectedLinkIds.length === 0) return;
    const res = await api.unlinkGameSavesBatch(selectedLinkIds, true);
    setBatchResult(res);
    setSelectedLinkIds([]);
    onToast("info", `Deslinkados: ${res.succeeded}/${res.total}.`);
    onRefresh();
  };

  const handleScanRelink = async () => {
    if (!selectedCloudPath) return;
    const found = await api.scanCloudRelinkable(selectedCloudPath);
    setRelinkCandidates(found);
    setSelectedRelinkPaths([]);
    onToast("info", `${found.length} pasta(s) encontrada(s) na nuvem.`);
  };

  const handleRelinkBatch = async () => {
    const items = relinkCandidates
      .filter(
        (c) =>
          selectedRelinkPaths.includes(c.cloud_path) &&
          !c.already_linked &&
          c.suggested_target_path
      )
      .map((c) => ({
        cloud_folder: c.cloud_path,
        target_original_path: c.suggested_target_path!,
        game_name: c.game_name,
      }));
    if (items.length === 0) return;
    const res = await api.relinkFromCloudBatch(items, selectedProviderName);
    setBatchResult(res);
    setSelectedRelinkPaths([]);
    onToast(
      res.failed === 0 ? "success" : "info",
      `Relinkados: ${res.succeeded}/${res.total}.`
    );
    onRefresh();
    void handleScanRelink();
  };

  const handleGitSync = async () => {
    if (!gitRemote.trim()) return;
    try {
      onToast("success", await api.syncWithGit(gitRemote.trim()));
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleRcloneSync = async () => {
    if (!rcloneRemote.trim()) return;
    try {
      onToast("success", await api.syncWithRclone(rcloneRemote.trim()));
    } catch (err) {
      onToast("error", String(err));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-8 py-7">
      <div className="border-b border-white/[0.075] pb-5">
        <h2 className="text-[20px] font-semibold tracking-tight text-zinc-50">
          Nuvem & Sync Link
        </h2>
        <p className="mt-0.5 text-[13px] text-zinc-500">
          Link, deslink e relink em lote via NTFS Junctions sem UAC.
        </p>
      </div>

      {/* Providers */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
        {providers.map((p) => {
          const isSelected = p.path && p.path === selectedCloudPath;
          return (
            <button
              key={p.id}
              onClick={() => {
                if (p.path) {
                  setSelectedCloudPath(p.path);
                  setSelectedProviderName(p.name);
                }
              }}
              disabled={!p.detected}
              className={`rounded-lg border p-3.5 text-left transition ${
                isSelected
                  ? "border-white/30 bg-white/[0.07]"
                  : p.detected
                  ? "border-white/[0.075] bg-[#141417] hover:border-white/20"
                  : "cursor-not-allowed border-white/[0.05] bg-[#0e0e10] opacity-45"
              }`}
            >
              <div className="flex items-center justify-between">
                <Cloud className="h-3.5 w-3.5 text-zinc-300" />
                <span
                  className={`text-[10px] font-medium uppercase ${
                    p.detected ? "text-emerald-400" : "text-zinc-600"
                  }`}
                >
                  {p.detected ? "Ativo" : "Ausente"}
                </span>
              </div>
              <div className="mt-2 text-[13px] font-medium text-zinc-100">{p.name}</div>
              <div className="font-mono-path mt-0.5 truncate text-[10px] text-zinc-500">
                {p.path ?? "—"}
              </div>
            </button>
          );
        })}

        <button
          onClick={handleChooseCustomCloud}
          className="rounded-lg border border-dashed border-white/[0.15] bg-[#141417] p-3.5 text-left transition hover:border-white/30"
        >
          <FolderOpen className="h-3.5 w-3.5 text-zinc-300" />
          <div className="mt-2 text-[13px] font-medium text-zinc-100">Pasta Customizada</div>
          <div className="font-mono-path mt-0.5 truncate text-[10px] text-zinc-500">
            {selectedProviderName === "Pasta Customizada" && selectedCloudPath
              ? selectedCloudPath
              : "Escolher pasta / NAS..."}
          </div>
        </button>
      </div>

      {/* Batch Result Banner */}
      {batchResult && (
        <div className="rounded-lg border border-white/[0.1] bg-[#141417] p-3.5 text-[12px]">
          <div className="mb-2 flex items-center justify-between font-medium">
            <span className="text-zinc-200">Resultado da operação em lote</span>
            <span className="tnum text-zinc-400">
              {batchResult.succeeded} OK · {batchResult.failed} falha(s) / {batchResult.total}
            </span>
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {batchResult.items.map((item, i) => (
              <div key={i} className="flex items-center gap-2 text-[11px]">
                {item.success ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="h-3 w-3 shrink-0 text-red-400" />
                )}
                <span className="font-medium text-zinc-200">{item.name}</span>
                <span className="truncate text-zinc-500">{item.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Available Saves (Selectable Batch Link) */}
      <div className="overflow-hidden rounded-lg border border-white/[0.075] bg-[#141417]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.075] px-4 py-3">
          <div className="flex items-center gap-3">
            <h3 className="text-[13px] font-semibold text-zinc-100">
              Disponíveis para Link ({unlinkableGames.length})
            </h3>
            <button
              onClick={() =>
                setSelectedGameIds(
                  selectedGameIds.length === unlinkableGames.length
                    ? []
                    : unlinkableGames.map((g) => g.id)
                )
              }
              className="text-[11px] font-medium text-zinc-400 hover:text-zinc-100"
            >
              {selectedGameIds.length === unlinkableGames.length && unlinkableGames.length > 0
                ? "Desmarcar todos"
                : "Selecionar todos"}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar jogo..."
                className="w-44 rounded-md border border-white/[0.08] bg-[#0a0a0b] py-1 pl-8 pr-2.5 text-[12px] text-zinc-100 outline-none focus:border-white/25"
              />
            </div>
            <button
              onClick={handleLinkBatch}
              disabled={busy || !selectedCloudPath || selectedGameIds.length === 0}
              className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-35"
            >
              <Link2 className="h-3.5 w-3.5" />
              Linkar Selecionados ({selectedGameIds.length})
            </button>
          </div>
        </div>
        <div className="max-h-80 divide-y divide-white/[0.05] overflow-y-auto">
          {unlinkableGames.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-zinc-500">
              Todos os jogos detectados já estão linkados ou nenhum foi escaneado.
            </div>
          ) : (
            unlinkableGames.map((g) => {
              const checked = selectedGameIds.includes(g.id);
              return (
                <div
                  key={g.id}
                  className={`flex items-center justify-between gap-3 px-4 py-2 text-[12px] transition ${
                    checked ? "bg-white/[0.05]" : "hover:bg-white/[0.02]"
                  }`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedGameIds((prev) =>
                          prev.includes(g.id)
                            ? prev.filter((x) => x !== g.id)
                            : [...prev, g.id]
                        )
                      }
                      className="h-3.5 w-3.5 accent-zinc-100"
                    />
                    <span className="truncate font-medium text-zinc-200">{g.name}</span>
                    <span className="tnum text-[11px] text-zinc-500">
                      {formatBytes(g.total_size_bytes)} · {g.file_count} arq
                    </span>
                  </label>
                  <button
                    onClick={() => handleLinkSingle(g)}
                    disabled={busy || !selectedCloudPath}
                    className="rounded border border-white/[0.1] bg-[#0e0e10] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.08] disabled:opacity-35"
                  >
                    Linkar
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Active Links (Batch Unlink) */}
      <div className="overflow-hidden rounded-lg border border-white/[0.075] bg-[#141417]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.075] px-4 py-3">
          <h3 className="text-[13px] font-semibold text-zinc-100">
            Links Ativos ({links.length})
          </h3>
          {links.length > 0 && (
            <button
              onClick={handleUnlinkBatch}
              disabled={busy || selectedLinkIds.length === 0}
              className="flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#0e0e10] px-3 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.08] disabled:opacity-35"
            >
              <Unlink className="h-3 w-3" />
              Deslinkar ({selectedLinkIds.length})
            </button>
          )}
        </div>
        {links.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-zinc-500">
            Nenhum save linkado ainda.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {links.map((l) => (
              <label
                key={l.id}
                className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-[12px] hover:bg-white/[0.02]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedLinkIds.includes(l.id)}
                    onChange={() =>
                      setSelectedLinkIds((prev) =>
                        prev.includes(l.id)
                          ? prev.filter((x) => x !== l.id)
                          : [...prev, l.id]
                      )
                    }
                    className="h-3.5 w-3.5 accent-zinc-100"
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-zinc-100">{l.game_name}</div>
                    <div className="font-mono-path truncate text-[10px] text-zinc-500">
                      {l.original_path} → {l.cloud_path}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-medium uppercase text-emerald-400">
                  {l.status}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Relink Wizard (Batch Relink) */}
      <div className="overflow-hidden rounded-lg border border-white/[0.075] bg-[#141417]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.075] px-4 py-3">
          <div>
            <h3 className="text-[13px] font-semibold text-zinc-100">
              Wizard de Relink (PC Novo)
            </h3>
            <p className="text-[11px] text-zinc-500">
              Escaneia a pasta GameSaveCraft/ na nuvem e recria junctions em lote.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleScanRelink}
              disabled={!selectedCloudPath}
              className="flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#0e0e10] px-3 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.08] disabled:opacity-35"
            >
              <RefreshCw className="h-3 w-3" /> Escanear Nuvem
            </button>
            {relinkCandidates.length > 0 && (
              <button
                onClick={handleRelinkBatch}
                disabled={selectedRelinkPaths.length === 0}
                className="rounded-md bg-zinc-100 px-3 py-1 text-[11px] font-semibold text-zinc-950 disabled:opacity-35"
              >
                Relinkar ({selectedRelinkPaths.length})
              </button>
            )}
          </div>
        </div>
        {relinkCandidates.length > 0 && (
          <div className="divide-y divide-white/[0.05]">
            {relinkCandidates.map((c) => (
              <label
                key={c.cloud_path}
                className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-[12px]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    disabled={c.already_linked || !c.suggested_target_path}
                    checked={selectedRelinkPaths.includes(c.cloud_path)}
                    onChange={() =>
                      setSelectedRelinkPaths((prev) =>
                        prev.includes(c.cloud_path)
                          ? prev.filter((x) => x !== c.cloud_path)
                          : [...prev, c.cloud_path]
                      )
                    }
                    className="h-3.5 w-3.5 accent-zinc-100"
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-zinc-200">{c.game_name}</div>
                    <div className="font-mono-path truncate text-[10px] text-zinc-500">
                      {c.suggested_target_path ?? "Sem destino automático"}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] text-zinc-500">
                  {c.already_linked ? "Já linkado" : "Pronto"}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Git / Rclone */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-white/[0.075] bg-[#141417] p-4">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="flex items-center gap-1.5 font-medium text-zinc-200">
              <GitBranch className="h-3.5 w-3.5 text-zinc-400" /> Git Remote
            </span>
            <span className={tools.git_available ? "text-emerald-400" : "text-zinc-600"}>
              {tools.git_available ? "OK" : "ausente"}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              value={gitRemote}
              onChange={(e) => setGitRemote(e.target.value)}
              placeholder="https://github.com/user/saves.git"
              className="font-mono-path flex-1 rounded-md border border-white/[0.08] bg-[#0a0a0b] px-2.5 py-1.5 text-[11px] text-zinc-100 outline-none"
            />
            <button
              onClick={handleGitSync}
              disabled={!tools.git_available || !gitRemote.trim()}
              className="rounded-md bg-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 disabled:opacity-35"
            >
              Push
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.075] bg-[#141417] p-4">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="font-medium text-zinc-200">Rclone Target</span>
            <span className={tools.rclone_available ? "text-emerald-400" : "text-zinc-600"}>
              {tools.rclone_available ? "OK" : "ausente"}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              value={rcloneRemote}
              onChange={(e) => setRcloneRemote(e.target.value)}
              placeholder="gdrive:GameSaveCraft"
              className="font-mono-path flex-1 rounded-md border border-white/[0.08] bg-[#0a0a0b] px-2.5 py-1.5 text-[11px] text-zinc-100 outline-none"
            />
            <button
              onClick={handleRcloneSync}
              disabled={!tools.rclone_available || !rcloneRemote.trim()}
              className="rounded-md bg-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 disabled:opacity-35"
            >
              Sync
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
