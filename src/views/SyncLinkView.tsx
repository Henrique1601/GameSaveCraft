import { useState } from "react";
import { Cloud, FolderOpen, Link2, Unlink } from "lucide-react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import type { CloudProviderInfo, DetectedGame, SyncLinkRecord } from "../types";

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
  const [selectedCloudPath, setSelectedCloudPath] = useState(
    detectedDefault?.path ?? ""
  );
  const [selectedProviderName, setSelectedProviderName] = useState(
    detectedDefault?.name ?? "Custom Folder"
  );

  const handleChooseCustomCloud = async () => {
    const dir = await api.pickFolder("Select Cloud Sync Folder");
    if (dir) {
      setSelectedCloudPath(dir);
      setSelectedProviderName("Custom Folder");
    }
  };

  const handleLink = async (game: DetectedGame) => {
    const dirPath = game.resolved_paths[0]?.path;
    if (!dirPath) {
      onToast("error", "No directory path found for this game.");
      return;
    }
    if (!selectedCloudPath) {
      onToast("error", "Select a cloud folder first.");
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
      onToast("success", `Linked ${game.name} to ${selectedProviderName} via NTFS Junction!`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleUnlink = async (id: string, name: string) => {
    try {
      await api.unlinkGameSave(id, true);
      onToast("info", `Unlinked ${name} and restored local folder (cloud copy kept).`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const unlinkableGames = games.filter((g) => !g.is_linked && g.resolved_paths.length > 0);

  return (
    <div className="space-y-6 p-7">
      <div>
        <h2 className="text-2xl font-bold text-white">Cloud Sync & Link</h2>
        <p className="mt-1 text-sm text-slate-400">
          Move save folders to OneDrive, Google Drive, Dropbox, or any folder and leave a UAC-free NTFS Junction behind.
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
                  {p.detected ? "Detected" : "Not found"}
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
          <div className="mt-2 text-sm font-semibold text-white">Custom Folder</div>
          <div className="font-mono-path mt-1 truncate text-[10px] text-slate-400">
            {selectedProviderName === "Custom Folder" && selectedCloudPath
              ? selectedCloudPath
              : "Pick NAS / synced drive..."}
          </div>
        </button>
      </div>

      {/* Active Links */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Active Synced Links ({links.length})
        </h3>
        {links.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            No saves linked yet. Pick a cloud folder above and link a game below.
          </p>
        ) : (
          <div className="space-y-2.5">
            {links.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242c40] bg-[#0d1018] px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{l.game_name}</span>
                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                      {l.provider_name}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        l.status === "active"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-red-500/15 text-red-300"
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                  <div className="font-mono-path mt-1 truncate text-[11px] text-slate-400">
                    {l.original_path} → {l.cloud_path}
                  </div>
                </div>
                <button
                  onClick={() => handleUnlink(l.id, l.game_name)}
                  disabled={busy}
                  className="flex items-center gap-1.5 rounded-xl border border-[#242c40] px-3 py-1.5 text-slate-300 transition hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-200"
                >
                  <Unlink className="h-3.5 w-3.5" /> Unlink
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Available Games to Link */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Available Saves to Link ({unlinkableGames.length})
        </h3>
        {unlinkableGames.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            All detected games are already linked, or no saves have been scanned yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {unlinkableGames.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#242c40] bg-[#0d1018] px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-white">{g.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {formatBytes(g.total_size_bytes)} · {g.file_count} files
                  </div>
                </div>
                <button
                  onClick={() => handleLink(g)}
                  disabled={busy || !selectedCloudPath}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 font-semibold text-white transition hover:bg-sky-500 disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5" /> Link
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
