import { useEffect, useState } from "react";
import { DownloadCloud, FolderOpen, Lock, RefreshCw, Save, Trash2, Unlock } from "lucide-react";
import { api } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import type {
  AppLanguage,
  AppSettings,
  AppUpdateInfo,
  CasStats,
  EncryptionStatus,
  ManifestStatus,
  TaskLogEntry,
} from "../types";

interface SettingsViewProps {
  settings: AppSettings;
  manifest: ManifestStatus | null;
  logs: TaskLogEntry[];
  busy: boolean;
  updateInfo: AppUpdateInfo | null;
  onSaveSettings: (s: AppSettings) => void;
  onSyncManifest: () => void;
  onClearLogs: () => void;
  onCheckUpdate: () => Promise<void>;
  onInstallUpdate: () => void;
}

export function SettingsView({
  settings,
  manifest,
  logs,
  busy,
  updateInfo,
  onSaveSettings,
  onSyncManifest,
  onClearLogs,
  onCheckUpdate,
  onInstallUpdate,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [logFilter, setLogFilter] = useState("all");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [casStats, setCasStats] = useState<CasStats | null>(null);
  const [encStatus, setEncStatus] = useState<EncryptionStatus>({ enabled: false, unlocked: false });
  const [masterPwd, setMasterPwd] = useState("");

  useEffect(() => {
    void api.getCasStats().then(setCasStats);
    void api.getEncryptionStatus().then(setEncStatus);
  }, []);

  const handleUnlock = async () => {
    if (!masterPwd) return;
    const st = await api.setMasterPassword(masterPwd);
    setEncStatus(st);
    setMasterPwd("");
  };

  const handleLock = async () => {
    setEncStatus(await api.clearMasterPassword());
  };

  const handlePickBackupDir = async () => {
    const dir = await api.pickFolder("Select Backup Storage Folder");
    if (dir) {
      setDraft((prev) => ({ ...prev, backup_dir: dir }));
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      await onCheckUpdate();
    } finally {
      setCheckingUpdate(false);
    }
  };

  const filteredLogs = logs.filter(
    (l) => logFilter === "all" || l.level === logFilter || l.category === logFilter
  );

  return (
    <div className="space-y-6 p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Configurações & Logs</h2>
          <p className="mt-1 text-sm text-slate-400">
            Idioma, bandeja do sistema, backup ao sair, atualizações e base Ludusavi.
          </p>
        </div>
        <button
          onClick={() => onSaveSettings(draft)}
          className="flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
        >
          <Save className="h-4 w-4" /> Salvar
        </button>
      </div>

      {/* General & Storage */}
      <div className="space-y-4 rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">Preferências & Armazenamento</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Idioma</span>
            <select
              value={draft.language}
              onChange={(e) =>
                setDraft({ ...draft, language: e.target.value as AppLanguage })
              }
              className="rounded-lg border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-2.5 py-1 text-xs text-white outline-none"
            >
              <option value="pt-BR">Português (BR)</option>
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-slate-400">Pasta de Backups</label>
          <div className="flex gap-2">
            <input
              value={draft.backup_dir}
              onChange={(e) => setDraft({ ...draft, backup_dir: e.target.value })}
              className="font-mono-path flex-1 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-xs text-white outline-none focus:border-white/30"
            />
            <button
              onClick={handlePickBackupDir}
              className="flex items-center gap-1.5 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-3.5 py-2 text-xs text-slate-200 hover:bg-[#1a1a1e]"
            >
              <FolderOpen className="h-3.5 w-3.5" /> Procurar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">Codec de Compressão</label>
            <select
              value={draft.compression_codec || "zstd"}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  compression_codec: e.target.value as "zstd" | "deflate" | "store",
                })
              }
              className="w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-xs text-white outline-none"
            >
              <option value="zstd">Zstd (Recomendado — rápido & menor)</option>
              <option value="deflate">Deflate (ZIP clássico)</option>
              <option value="store">Sem compressão</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 flex justify-between text-xs text-slate-400">
              <span>Nível de Compressão</span>
              <span className="font-semibold text-zinc-200">{draft.compression_level}</span>
            </label>
            <input
              type="range"
              min={0}
              max={9}
              value={draft.compression_level}
              onChange={(e) =>
                setDraft({ ...draft, compression_level: Number(e.target.value) })
              }
              className="w-full accent-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              Máximo de Snapshots por Jogo
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={draft.max_snapshots_per_game}
              onChange={(e) =>
                setDraft({ ...draft, max_snapshots_per_game: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.deduplicate_blobs}
              onChange={(e) => setDraft({ ...draft, deduplicate_blobs: e.target.checked })}
              className="accent-zinc-100"
            />
            Deduplicação CAS (`_cas/*.zst`)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.guardian_enabled}
              onChange={(e) => setDraft({ ...draft, guardian_enabled: e.target.checked })}
              className="accent-zinc-100"
            />
            Save Guardian (anti-corrupção)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.detect_steamemu}
              onChange={(e) => setDraft({ ...draft, detect_steamemu: e.target.checked })}
              className="accent-zinc-100"
            />
            Detectar Non-Steam / SteamEmu (RUNE/Goldberg/GSE)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.encryption_enabled}
              onChange={(e) => setDraft({ ...draft, encryption_enabled: e.target.checked })}
              className="accent-zinc-100"
            />
            Criptografia AES-256-GCM
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.pre_restore_backup}
              onChange={(e) =>
                setDraft({ ...draft, pre_restore_backup: e.target.checked })
              }
              className="accent-zinc-100"
            />
            Safety snapshot antes de restaurar
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.minimize_to_tray}
              onChange={(e) =>
                setDraft({ ...draft, minimize_to_tray: e.target.checked })
              }
              className="accent-zinc-100"
            />
            Minimizar para bandeja do Windows
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.auto_backup_on_exit}
              onChange={(e) =>
                setDraft({ ...draft, auto_backup_on_exit: e.target.checked })
              }
              className="accent-zinc-100"
            />
            Auto-backup ao fechar o jogo
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.auto_check_updates !== false}
              onChange={(e) =>
                setDraft({ ...draft, auto_check_updates: e.target.checked })
              }
              className="accent-zinc-100"
            />
            Verificar atualizações ao iniciar
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.portable_mode}
              onChange={(e) =>
                setDraft({ ...draft, portable_mode: e.target.checked })
              }
              className="accent-zinc-100"
            />
            Modo Portátil (`portable.flag`)
          </label>
        </div>
      </div>

      {/* CAS Stats & AES-256-GCM Vault */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5 text-xs">
          <h3 className="text-sm font-semibold text-white">Economia CAS + Zstd</h3>
          {casStats ? (
            <div className="mt-2 space-y-1 text-slate-400">
              <div>Blobs únicos: <span className="font-semibold text-white">{casStats.total_blobs}</span></div>
              <div>Em disco: <span className="font-semibold text-white">{formatBytes(casStats.total_bytes_on_disk)}</span></div>
              <div>Economizado: <span className="font-semibold text-emerald-400">{formatBytes(casStats.saved_bytes)}</span></div>
            </div>
          ) : (
            <p className="mt-2 text-slate-500">Sem blobs CAS ainda.</p>
          )}
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-[#141417] p-5 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Cofre Zero-Knowledge (AES-256-GCM)</h3>
            <span className={encStatus.unlocked ? "text-emerald-400" : "text-amber-400"}>
              {encStatus.unlocked ? "Desbloqueado" : "Bloqueado"}
            </span>
          </div>
          <div className="mt-3 flex gap-2">
            {encStatus.unlocked ? (
              <button
                onClick={handleLock}
                className="flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 font-semibold text-white hover:bg-amber-500"
              >
                <Lock className="h-3.5 w-3.5" /> Bloquear Cofre
              </button>
            ) : (
              <>
                <input
                  type="password"
                  value={masterPwd}
                  onChange={(e) => setMasterPwd(e.target.value)}
                  placeholder="Senha mestra da sessão..."
                  className="flex-1 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-white outline-none"
                />
                <button
                  onClick={handleUnlock}
                  disabled={!masterPwd}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <Unlock className="h-3.5 w-3.5" /> Destravar
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Updates */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <div>
          <h3 className="text-sm font-semibold text-white">Atualizações (GitHub Releases)</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {updateInfo
              ? updateInfo.has_update
                ? `Nova versão disponível: v${updateInfo.latest_version} (atual: v${updateInfo.current_version})`
                : `Você já está na última versão (v${updateInfo.current_version}).`
              : "Verifique se há uma nova release publicada."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {updateInfo?.has_update && updateInfo.download_url && (
            <button
              onClick={onInstallUpdate}
              className="rounded-md bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
            >
              Baixar e Instalar v{updateInfo.latest_version}
            </button>
          )}
          <button
            onClick={handleCheckUpdate}
            disabled={checkingUpdate}
            className="flex items-center gap-2 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-[#1a1a1e]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
            Verificar Atualizações
          </button>
        </div>
      </div>

      {/* Manifest DB */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Open-Source Game Manifest (Ludusavi / PCGamingWiki)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {manifest
                ? `${manifest.total_games.toLocaleString()} regras · ${manifest.source}`
                : "Não carregado"}
            </p>
          </div>
          <button
            onClick={onSyncManifest}
            disabled={busy}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <DownloadCloud className="h-4 w-4" />
            {busy ? "Sincronizando..." : "Atualizar Base (+22k)"}
          </button>
        </div>
        <input
          value={draft.manifest_url}
          onChange={(e) => setDraft({ ...draft, manifest_url: e.target.value })}
          className="font-mono-path mt-3 w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-[11px] text-slate-300 outline-none focus:border-white/30"
        />
      </div>

      {/* Task Logs */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">Logs ({filteredLogs.length})</h3>
          <div className="flex items-center gap-2">
            <select
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              className="rounded-lg border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-2.5 py-1 text-xs text-white outline-none"
            >
              <option value="all">Todos</option>
              <option value="success">Sucesso</option>
              <option value="error">Erros</option>
              <option value="backup">Backup</option>
              <option value="restore">Restore</option>
              <option value="synclink">Sync Link</option>
            </select>
            <button
              onClick={onClearLogs}
              className="flex items-center gap-1 rounded-lg border border-[rgba(255,255,255,0.08)] px-2.5 py-1 text-xs text-slate-400 hover:text-red-300"
            >
              <Trash2 className="h-3 w-3" /> Limpar
            </button>
          </div>
        </div>
        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {filteredLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Sem logs registrados.</p>
          ) : (
            filteredLogs.map((l) => (
              <div
                key={l.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-[rgba(255,255,255,0.06)] bg-[#0e0e10] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span
                    className={`mr-2 font-semibold uppercase ${
                      l.level === "error"
                        ? "text-red-400"
                        : l.level === "warning"
                        ? "text-amber-400"
                        : l.level === "success"
                        ? "text-emerald-400"
                        : "text-zinc-300"
                    }`}
                  >
                    [{l.category}]
                  </span>
                  <span className="font-medium text-slate-200">{l.title}</span>
                  <span className="ml-2 text-slate-400">{l.details}</span>
                </div>
                <span className="shrink-0 text-[10px] text-slate-500">
                  {formatDateTime(l.timestamp)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
