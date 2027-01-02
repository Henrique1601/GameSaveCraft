import { useState } from "react";
import {
  ArchiveRestore,
  CheckCircle2,
  FileArchive,
  FileDiff,
  FolderOpen,
  FolderUp,
  Hash,
  Lock,
  PackageOpen,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import type { BackupSnapshot, GsbaBatchResult, SnapshotFileDiff } from "../types";

interface RestoreViewProps {
  snapshots: BackupSnapshot[];
  busy: boolean;
  onRestore: (snapshotId: string, createSafety: boolean) => void;
  onDelete: (snapshotId: string) => void;
  onRefresh: () => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function RestoreView({
  snapshots,
  busy,
  onRestore,
  onDelete,
  onRefresh,
  onToast,
}: RestoreViewProps) {
  const [createSafety, setCreateSafety] = useState(true);
  const [convertToSnapshots, setConvertToSnapshots] = useState(true);
  const [search, setSearch] = useState("");
  const [batchResult, setBatchResult] = useState<GsbaBatchResult | null>(null);
  const [importing, setImporting] = useState(false);

  // Diff Modal state
  const [diffSnapshot, setDiffSnapshot] = useState<BackupSnapshot | null>(null);
  const [diffEntries, setDiffEntries] = useState<SnapshotFileDiff[]>([]);
  const [selectedDiffEntries, setSelectedDiffEntries] = useState<string[]>([]);

  const filtered = snapshots.filter(
    (s) => !search.trim() || s.game_name.toLowerCase().includes(search.toLowerCase())
  );

  const runBatchImport = async (paths: string[]) => {
    if (paths.length === 0) return;
    setImporting(true);
    setBatchResult(null);
    try {
      const res = await api.importGsbaBatch(paths, undefined, convertToSnapshots);
      setBatchResult(res);
      onToast(
        res.failed === 0 ? "success" : "info",
        `Lote finalizado: ${res.succeeded}/${res.total} importados (${res.failed} falha(s)).`
      );
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setImporting(false);
    }
  };

  const handleImportFiles = async () => {
    const paths = await api.pickMultipleGsbaFiles();
    await runBatchImport(paths);
  };

  const handleImportFolder = async () => {
    const folder = await api.pickFolder("Selecione a pasta com arquivos .gsba");
    if (!folder) return;
    const found = await api.scanGsbaFolder(folder);
    if (found.length === 0) {
      onToast("info", "Nenhum arquivo .gsba ou .7z encontrado nessa pasta.");
      return;
    }
    await runBatchImport(found);
  };

  const handleImportBundle = async () => {
    const bundlePath = await api.pickBundleFile();
    if (!bundlePath) return;
    try {
      const msg = await api.importSaveBundle(bundlePath, false);
      onToast("success", msg);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleOpenDiff = async (snap: BackupSnapshot) => {
    try {
      const diffs = await api.inspectSnapshotDiff(snap.id);
      setDiffSnapshot(snap);
      setDiffEntries(diffs);
      setSelectedDiffEntries(diffs.map((d) => d.archive_entry));
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleSelectiveRestore = async () => {
    if (!diffSnapshot || selectedDiffEntries.length === 0) return;
    try {
      const msg = await api.restoreSnapshotSelective(
        diffSnapshot.id,
        selectedDiffEntries,
        createSafety
      );
      onToast("success", msg);
      setDiffSnapshot(null);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  return (
    <div className="space-y-6 p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Restaurar & Importar .gsba</h2>
          <p className="mt-1 text-sm text-slate-400">
            Verifique SHA-256, faça diff seletivo por arquivo ou importe lotes legados `.gsba`.
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#141417] px-3.5 py-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={createSafety}
            onChange={(e) => setCreateSafety(e.target.checked)}
            className="accent-zinc-100"
          />
          Backup de segurança antes de restaurar
        </label>
      </div>

      {/* Batch .gsba Import Card */}
      <div className="rounded-2xl border border-white/[0.12] bg-gradient-to-r from-[#141417] to-[#111113] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="rounded-xl bg-white/[0.06] p-3 text-zinc-300">
              <FileArchive className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Importar GameSave Manager (.gsba / .7z) em Lote
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Multi-engine automático: ZIP + sevenz-rust + Windows bsdtar + 7z CLI fallback.
              </p>
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
                <input
                  type="checkbox"
                  checked={convertToSnapshots}
                  onChange={(e) => setConvertToSnapshots(e.target.checked)}
                  className="accent-zinc-100"
                />
                Converter automaticamente para snapshots do GameSaveCraft
              </label>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleImportFiles}
              disabled={importing}
              className="flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
            >
              <FolderUp className="h-4 w-4" />
              {importing ? "Importando..." : "Selecionar Arquivo(s)"}
            </button>
            <button
              onClick={handleImportFolder}
              disabled={importing}
              className="flex items-center gap-2 rounded-xl border border-white/[0.14] bg-[#1a1a1e] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-200/20 disabled:opacity-50"
            >
              <FolderOpen className="h-4 w-4" />
              Importar Pasta
            </button>
            <button
              onClick={handleImportBundle}
              className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <PackageOpen className="h-4 w-4" />
              .gscbundle
            </button>
          </div>
        </div>

        {batchResult && (
          <div className="mt-4 space-y-2 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] p-4 text-xs">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-white">Resultado do Lote</span>
              <span className="text-emerald-400">
                {batchResult.succeeded} OK · {batchResult.failed} falha(s) / {batchResult.total}
              </span>
            </div>
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {batchResult.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-[rgba(255,255,255,0.06)] bg-[#0e0e10] px-3 py-2"
                >
                  {item.success ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                  )}
                  <div className="min-w-0">
                    <div className="font-mono-path truncate text-[11px] text-slate-200">
                      {item.path}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] ${
                        item.success ? "text-emerald-300/80" : "text-red-300/90"
                      }`}
                    >
                      {item.message}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Snapshot Timeline */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">
            Histórico de Snapshots ({filtered.length})
          </h3>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nome..."
            className="w-60 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-white/30"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-slate-500">
            <ShieldAlert className="h-9 w-9 opacity-30" />
            <p className="text-sm">Nenhum snapshot salvo ainda.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-4 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{s.game_name}</span>
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-200">
                      {s.source}
                    </span>
                    {s.codec && (
                      <span className="rounded bg-slate-700/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                        {s.codec}
                      </span>
                    )}
                    {s.deduplicated && (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                        CAS
                      </span>
                    )}
                    {s.encrypted && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Lock className="h-2.5 w-2.5" /> AES-256
                      </span>
                    )}
                    {s.note && <span className="truncate text-xs text-slate-400">“{s.note}”</span>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>{formatDateTime(s.created_at)}</span>
                    <span>
                      {s.file_count} files · {formatBytes(s.compressed_size_bytes)} zipped (
                      {formatBytes(s.size_bytes)} raw)
                    </span>
                    <span className="font-mono-path inline-flex items-center gap-1">
                      <Hash className="h-3 w-3" /> {s.sha256.slice(0, 10)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleOpenDiff(s)}
                    className="flex items-center gap-1.5 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#141417] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1a1a1e]"
                  >
                    <FileDiff className="h-3.5 w-3.5 text-zinc-300" /> Diff
                  </button>
                  <button
                    onClick={() => onRestore(s.id, createSafety)}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" /> Restaurar
                  </button>
                  <button
                    onClick={() => onDelete(s.id)}
                    disabled={busy}
                    className="rounded-xl border border-[rgba(255,255,255,0.08)] p-2 text-slate-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Diff & Selective Restore Modal */}
      {diffSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          onClick={() => setDiffSnapshot(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[rgba(255,255,255,0.14)] bg-[#141417] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.08)] px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  Diff & Restauração Seletiva — {diffSnapshot.game_name}
                </h3>
                <p className="text-xs text-slate-400">
                  {selectedDiffEntries.length}/{diffEntries.length} arquivo(s) selecionados
                </p>
              </div>
              <button
                onClick={() => setDiffSnapshot(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[#1a1a1e] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-4 text-xs">
              {diffEntries.map((d) => {
                const checked = selectedDiffEntries.includes(d.archive_entry);
                const badge =
                  d.status === "modified"
                    ? "bg-amber-500/15 text-amber-300"
                    : d.status === "missing_on_disk"
                    ? "bg-red-500/15 text-red-300"
                    : "bg-emerald-500/15 text-emerald-300";
                return (
                  <label
                    key={d.archive_entry}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#141417] px-3 py-2"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedDiffEntries((prev) =>
                          prev.includes(d.archive_entry)
                            ? prev.filter((x) => x !== d.archive_entry)
                            : [...prev, d.archive_entry]
                        )
                      }
                      className="accent-zinc-100"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono-path truncate text-slate-200">{d.target_path}</div>
                      <div className="text-[10px] text-slate-500">
                        Archive: {formatBytes(d.archive_size)} · Disco:{" "}
                        {d.disk_size != null ? formatBytes(d.disk_size) : "ausente"}
                      </div>
                    </div>
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${badge}`}>
                      {d.status === "missing_on_disk"
                        ? "Ausente"
                        : d.status === "modified"
                        ? "Modificado"
                        : "Igual"}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-[rgba(255,255,255,0.08)] px-5 py-3.5">
              <button
                onClick={() =>
                  setSelectedDiffEntries(
                    selectedDiffEntries.length === diffEntries.length
                      ? []
                      : diffEntries.map((d) => d.archive_entry)
                  )
                }
                className="text-xs font-medium text-zinc-300 hover:text-zinc-200"
              >
                Alternar todos
              </button>
              <button
                onClick={handleSelectiveRestore}
                disabled={selectedDiffEntries.length === 0}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                Restaurar Selecionados ({selectedDiffEntries.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
