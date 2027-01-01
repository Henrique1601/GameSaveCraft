import { useEffect, useState } from "react";
import { Cloud, FolderOpen, GitBranch, Link2, RefreshCw, Unlink } from "lucide-react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import type {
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
    detectedDefault?.name ?? "Custom Folder"
  );
  const [relinkCandidates, setRelinkCandidates] = useState<CloudRelinkCandidate[]>([]);
  const [tools, setTools] = useState<SyncToolStatus>({ git_available: false, rclone_available: false });
  const [gitRemote, setGitRemote] = useState("");
  const [rcloneRemote, setRcloneRemote] = useState("");

  useEffect(() => {
    void api.checkSyncTools().then(setTools);
  }, []);

  const handleChooseCustomCloud = async () => {
    const dir = await api.pickFolder("Select Cloud Sync Folder");
    if (dir) {
      setSelectedCloudPath(dir);
      setSelectedProviderName("Custom Folder");
    }
  };

  const handleLink = async (game: DetectedGame) => {
    const dirPath = game.resolved_paths[0]?.path;
    if (!dirPath || !selectedCloudPath) {
      onToast("error", "Selecione uma pasta na nuvem primeiro.");
      return;
    }
    try {
      await api.linkGameSave(game.id, game.name, dirPath, selectedCloudPath, selectedProviderName);
      onToast("success", `${game.name} linkado em ${selectedProviderName}!`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleUnlink = async (id: string, name: string) => {
    try {
      await api.unlinkGameSave(id, true);
      onToast("info", `${name} deslinkado (cópia na nuvem mantida).`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleScanRelink = async () => {
    if (!selectedCloudPath) {
      onToast("error", "Selecione um provedor de nuvem primeiro.");
      return;
    }
    try {
      const found = await api.scanCloudRelinkable(selectedCloudPath);
      setRelinkCandidates(found);
      onToast("info", `${found.length} pasta(s) encontrada(s) na nuvem.`);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleRelinkOne = async (c: CloudRelinkCandidate) => {
    if (!c.suggested_target_path) {
      onToast("error", "Sem caminho local sugerido para este jogo.");
      return;
    }
    try {
      await api.relinkFromCloud(
        c.cloud_path,
        c.suggested_target_path,
        c.game_name,
        selectedProviderName
      );
      onToast("success", `${c.game_name} relinkado neste PC!`);
      onRefresh();
      void handleScanRelink();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleGitSync = async () => {
    if (!gitRemote.trim()) return;
    try {
      const msg = await api.syncWithGit(gitRemote.trim());
      onToast("success", msg);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleRcloneSync = async () => {
    if (!rcloneRemote.trim()) return;
    try {
      const msg = await api.syncWithRclone(rcloneRemote.trim());
      onToast("success", msg);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const unlinkableGames = games.filter((g) => !g.is_linked && g.resolved_paths.length > 0);

  return (
    <div className="space-y-6 p-7">
      <div>
        <h2 className="text-2xl font-bold text-white">Nuvem & Sync Link</h2>
        <p className="mt-1 text-sm text-slate-400">
          OneDrive, Google Drive, Dropbox, Wizard de Relink para PC novo e Sync via Git/Rclone.
        </p>
      </div>

      {/* Providers */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-4">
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
              className={`rounded-2xl border p-4 text-left transition ${
                isSelected
                  ? "border-indigo-500 bg-indigo-500/10"
                  : p.detected
                  ? "border-[#242c40] bg-[#111520] hover:bg-[#181e2e]"
                  : "cursor-not-allowed border-[#1e2638] bg-[#0d1018] opacity-50"
              }`}
            >
              <div className="flex items-center justify-between">
                <Cloud className="h-4 w-4 text-sky-400" />
                <span
                  className={`text-[10px] font-semibold uppercase ${
                    p.detected ? "text-emerald-400" : "text-slate-500"
                  }`}
                >
                  {p.detected ? "Detectado" : "Ausente"}
                </span>
              </div>
              <div className="mt-2 text-sm font-semibold text-white">{p.name}</div>
              <div className="font-mono-path mt-1 truncate text-[10px] text-slate-400">
                {p.path ?? "—"}
              </div>
            </button>
          );
        })}

        <button
          onClick={handleChooseCustomCloud}
          className="rounded-2xl border border-dashed border-[#334155] bg-[#111520] p-4 text-left transition hover:border-indigo-400 hover:bg-[#181e2e]"
        >
          <FolderOpen className="h-4 w-4 text-indigo-400" />
          <div className="mt-2 text-sm font-semibold text-white">Pasta Customizada</div>
          <div className="font-mono-path mt-1 truncate text-[10px] text-slate-400">
            {selectedProviderName === "Custom Folder" && selectedCloudPath
              ? selectedCloudPath
              : "Escolher pasta..."}
          </div>
        </button>
      </div>

      {/* Relink Wizard (New PC) */}
      <div className="rounded-2xl border border-sky-500/30 bg-[#111520] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Wizard de Relink (PC Novo)</h3>
            <p className="text-xs text-slate-400">
              Escaneia a pasta `GameSaveCraft/` na nuvem e recria junctions em 1 clique.
            </p>
          </div>
          <button
            onClick={handleScanRelink}
            disabled={!selectedCloudPath}
            className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Escanear Nuvem
          </button>
        </div>
        {relinkCandidates.length > 0 && (
          <div className="mt-3 space-y-2">
            {relinkCandidates.map((c) => (
              <div
                key={c.cloud_path}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242c40] bg-[#0d1018] px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{c.game_name}</div>
                  <div className="font-mono-path truncate text-[10px] text-slate-400">
                    {c.suggested_target_path ?? "Sem destino automático"}
                  </div>
                </div>
                <button
                  onClick={() => handleRelinkOne(c)}
                  disabled={c.already_linked || !c.suggested_target_path}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                >
                  {c.already_linked ? "Já Linkado" : "Relinkar"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Git / Rclone Cloud Backup Sync */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <div className="mb-3 flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-white">Sync via Git / Rclone</h3>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[#242c40] bg-[#0d1018] p-3">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-slate-200">Git Remote</span>
              <span className={tools.git_available ? "text-emerald-400" : "text-slate-500"}>
                {tools.git_available ? "git OK" : "não encontrado"}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                value={gitRemote}
                onChange={(e) => setGitRemote(e.target.value)}
                placeholder="https://github.com/user/my-saves.git"
                className="font-mono-path flex-1 rounded-lg border border-[#242c40] bg-[#090b10] px-2.5 py-1.5 text-[11px] text-white outline-none"
              />
              <button
                onClick={handleGitSync}
                disabled={!tools.git_available || !gitRemote.trim()}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Push
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[#242c40] bg-[#0d1018] p-3">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-slate-200">Rclone Target</span>
              <span className={tools.rclone_available ? "text-emerald-400" : "text-slate-500"}>
                {tools.rclone_available ? "rclone OK" : "não instalado"}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                value={rcloneRemote}
                onChange={(e) => setRcloneRemote(e.target.value)}
                placeholder="gdrive:GameSaveCraft"
                className="font-mono-path flex-1 rounded-lg border border-[#242c40] bg-[#090b10] px-2.5 py-1.5 text-[11px] text-white outline-none"
              />
              <button
                onClick={handleRcloneSync}
                disabled={!tools.rclone_available || !rcloneRemote.trim()}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Sync
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Links */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Links Ativos ({links.length})
        </h3>
        {links.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">Nenhum save linkado ainda.</p>
        ) : (
          <div className="space-y-2">
            {links.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242c40] bg-[#0d1018] px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{l.game_name}</div>
                  <div className="font-mono-path truncate text-[11px] text-slate-400">
                    {l.original_path} → {l.cloud_path}
                  </div>
                </div>
                <button
                  onClick={() => handleUnlink(l.id, l.game_name)}
                  disabled={busy}
                  className="flex items-center gap-1.5 rounded-xl border border-[#242c40] px-3 py-1.5 text-slate-300 hover:bg-[#181e2e]"
                >
                  <Unlink className="h-3.5 w-3.5" /> Unlink
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Available Games */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Disponíveis para Link ({unlinkableGames.length})
        </h3>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {unlinkableGames.slice(0, 60).map((g) => (
            <div
              key={g.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#242c40] bg-[#0d1018] px-4 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-white">{g.name}</div>
                <div className="text-[11px] text-slate-500">
                  {formatBytes(g.total_size_bytes)} · {g.file_count} files
                </div>
              </div>
              <button
                onClick={() => handleLink(g)}
                disabled={busy || !selectedCloudPath}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" /> Link
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
