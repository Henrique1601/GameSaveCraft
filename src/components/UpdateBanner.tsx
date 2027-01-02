import { ArrowDownToLine, ExternalLink, X } from "lucide-react";
import { formatBytes } from "../lib/format";
import type { AppUpdateInfo, UpdateDownloadProgress } from "../types";

interface UpdateBannerProps {
  updateInfo: AppUpdateInfo;
  progress: UpdateDownloadProgress | null;
  downloading: boolean;
  onInstall: () => void;
  onOpenNotes: () => void;
  onDismiss: () => void;
}

export function UpdateBanner({
  updateInfo,
  progress,
  downloading,
  onInstall,
  onOpenNotes,
  onDismiss,
}: UpdateBannerProps) {
  const canDirectInstall = Boolean(updateInfo.download_url && updateInfo.asset_name);

  return (
    <div className="border-b border-white/[0.08] bg-[#141417] px-6 py-2.5 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
          <span className="font-semibold text-zinc-100">
            Nova versão v{updateInfo.latest_version} disponível
          </span>
          <span className="tnum text-zinc-500">
            (atual: v{updateInfo.current_version}
            {updateInfo.asset_size ? ` · ${formatBytes(updateInfo.asset_size)}` : ""})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenNotes}
            className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#0e0e10] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.06]"
          >
            <ExternalLink className="h-3 w-3" /> Notas
          </button>
          {canDirectInstall ? (
            <button
              onClick={onInstall}
              disabled={downloading}
              className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
            >
              <ArrowDownToLine className="h-3 w-3" />
              {downloading ? "Baixando..." : "Baixar e Instalar"}
            </button>
          ) : (
            <button
              onClick={onOpenNotes}
              className="rounded-md bg-zinc-100 px-3 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              Abrir Release
            </button>
          )}
          <button
            onClick={onDismiss}
            disabled={downloading}
            className="rounded p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-40"
            title="Fechar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {downloading && progress && (
        <div className="mt-2 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-zinc-100 transition-all duration-150"
              style={{ width: `${Math.min(100, progress.percent)}%` }}
            />
          </div>
          <span className="tnum shrink-0 text-[11px] text-zinc-400">
            {progress.percent.toFixed(0)}% · {formatBytes(progress.downloaded_bytes)} /{" "}
            {formatBytes(progress.total_bytes)}
          </span>
        </div>
      )}
    </div>
  );
}
