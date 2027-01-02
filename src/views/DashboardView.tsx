import {
  ArrowUpRight,
  CloudCog,
  DownloadCloud,
  FileArchive,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { formatBytes, formatRelativeDate } from "../lib/format";
import type {
  BackupSnapshot,
  CloudProviderInfo,
  DetectedGame,
  ManifestStatus,
  SyncLinkRecord,
  TaskLogEntry,
  ViewId,
} from "../types";

interface DashboardViewProps {
  detectedGames: DetectedGame[];
  snapshots: BackupSnapshot[];
  syncLinks: SyncLinkRecord[];
  providers: CloudProviderInfo[];
  logs: TaskLogEntry[];
  manifest: ManifestStatus | null;
  busy: boolean;
  onScan: () => void;
  onBackupAll: () => void;
  onSyncManifest: () => void;
  onNavigate: (view: ViewId) => void;
}

export function DashboardView({
  detectedGames,
  snapshots,
  syncLinks,
  providers,
  logs,
  manifest,
  busy,
  onScan,
  onBackupAll,
  onSyncManifest,
  onNavigate,
}: DashboardViewProps) {
  const totalSaveBytes = detectedGames.reduce((acc, g) => acc + g.total_size_bytes, 0);
  const totalFiles = detectedGames.reduce((acc, g) => acc + g.file_count, 0);
  const totalBackupBytes = snapshots.reduce((acc, s) => acc + s.compressed_size_bytes, 0);
  const detectedClouds = providers.filter((p) => p.detected);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-8 py-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.075] pb-5">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight text-zinc-50">
            Visão Geral
          </h2>
          <p className="mt-0.5 text-[13px] text-zinc-500">
            Snapshots Zstd/CAS, junctions NTFS sem UAC e base aberta Ludusavi.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onScan}
            disabled={busy}
            className="flex items-center gap-2 rounded-md border border-white/[0.1] bg-[#141417] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition hover:bg-[#1a1a1e] disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
            Escanear PC
          </button>
          <button
            onClick={onBackupAll}
            disabled={busy || detectedGames.length === 0}
            className="flex items-center gap-2 rounded-md bg-zinc-100 px-3.5 py-1.5 text-[12px] font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-40"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Backup Geral ({detectedGames.length})
          </button>
        </div>
      </div>

      {/* Hairline 4-column metric strip */}
      <div className="grid grid-cols-2 divide-y divide-white/[0.075] overflow-hidden rounded-lg border border-white/[0.075] bg-[#0e0e10] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Jogos Detectados
          </div>
          <div className="tnum mt-2 text-2xl font-semibold tracking-tight text-zinc-50">
            {detectedGames.length}
          </div>
          <div className="tnum mt-0.5 text-[11px] text-zinc-500">
            {manifest ? `${manifest.total_games.toLocaleString()} regras` : "Starter"}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Saves Ativos
          </div>
          <div className="tnum mt-2 text-2xl font-semibold tracking-tight text-zinc-50">
            {formatBytes(totalSaveBytes)}
          </div>
          <div className="tnum mt-0.5 text-[11px] text-zinc-500">
            {totalFiles.toLocaleString()} arquivos
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Snapshots
          </div>
          <div className="tnum mt-2 text-2xl font-semibold tracking-tight text-zinc-50">
            {snapshots.length}
          </div>
          <div className="tnum mt-0.5 text-[11px] text-zinc-500">
            {formatBytes(totalBackupBytes)} em disco
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Links na Nuvem
          </div>
          <div className="tnum mt-2 text-2xl font-semibold tracking-tight text-zinc-50">
            {syncLinks.length}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-zinc-500">
            {detectedClouds.length > 0
              ? detectedClouds.map((c) => c.name).join(" · ")
              : "Nenhum provedor"}
          </div>
        </div>
      </div>

      {/* Asymmetric Bento: Actions + Activity Table */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Compact Action Rows */}
        <div className="space-y-2 lg:col-span-5">
          <div className="px-0.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Ações Rápidas
          </div>
          <div className="divide-y divide-white/[0.06] overflow-hidden rounded-lg border border-white/[0.075] bg-[#141417]">
            <button
              onClick={onSyncManifest}
              disabled={busy}
              className="group flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-white/[0.03] disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <DownloadCloud className="h-4 w-4 text-zinc-400 group-hover:text-zinc-100" />
                <div>
                  <div className="text-[13px] font-medium text-zinc-100">
                    Atualizar Manifest Ludusavi
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Sincroniza +22.000 regras de jogos PC
                  </div>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-zinc-600 transition group-hover:text-zinc-200" />
            </button>

            <button
              onClick={() => onNavigate("restore")}
              className="group flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-white/[0.03]"
            >
              <div className="flex items-center gap-3">
                <FileArchive className="h-4 w-4 text-zinc-400 group-hover:text-zinc-100" />
                <div>
                  <div className="text-[13px] font-medium text-zinc-100">
                    Importar .gsba em Lote
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Extração multi-engine + parser XML GSM
                  </div>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-zinc-600 transition group-hover:text-zinc-200" />
            </button>

            <button
              onClick={() => onNavigate("synclink")}
              className="group flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-white/[0.03]"
            >
              <div className="flex items-center gap-3">
                <CloudCog className="h-4 w-4 text-zinc-400 group-hover:text-zinc-100" />
                <div>
                  <div className="text-[13px] font-medium text-zinc-100">
                    Linkar Saves na Nuvem
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Seleção múltipla e lote via NTFS Junction
                  </div>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-zinc-600 transition group-hover:text-zinc-200" />
            </button>
          </div>
        </div>

        {/* Right: Scannable Activity Log */}
        <div className="space-y-2 lg:col-span-7">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Atividade Recente
            </span>
            <button
              onClick={() => onNavigate("settings")}
              className="text-[11px] font-medium text-zinc-400 transition hover:text-zinc-100"
            >
              Ver logs →
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-white/[0.075] bg-[#141417]">
            {logs.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12px] text-zinc-500">
                Nenhuma atividade registrada ainda.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {logs.slice(0, 7).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12px]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          log.level === "error"
                            ? "bg-red-500"
                            : log.level === "warning"
                            ? "bg-amber-500"
                            : log.level === "success"
                            ? "bg-emerald-500"
                            : "bg-zinc-500"
                        }`}
                      />
                      <span className="shrink-0 font-medium text-zinc-200">
                        {log.title}
                      </span>
                      <span className="truncate text-zinc-500">{log.details}</span>
                    </div>
                    <span className="tnum shrink-0 text-[11px] text-zinc-600">
                      {formatRelativeDate(log.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
