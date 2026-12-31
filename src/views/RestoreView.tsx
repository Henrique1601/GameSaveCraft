import { useState } from "react";
import {
  ArchiveRestore,
  FileArchive,
  FolderUp,
  Hash,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import type { BackupSnapshot, GsbaPreview } from "../types";

interface RestoreViewProps {
  snapshots: BackupSnapshot[];
  busy: boolean;
  onRestore: (snapshotId: string, createSafety: boolean) => void;
  onDelete: (snapshotId: string) => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function RestoreView({ snapshots, busy, onRestore, onDelete, onToast }: RestoreViewProps) {
  const [createSafety, setCreateSafety] = useState(true);
  const [search, setSearch] = useState("");
  const [gsbaPreview, setGsbaPreview] = useState<GsbaPreview | null>(null);

  const filtered = snapshots.filter(
    (s) =>
      !search.trim() || s.game_name.toLowerCase().includes(search.toLowerCase())
  );

  const handlePickGsba = async () => {
    try {
      const path = await api.pickGsbaFile();
      if (!path) return;
      const preview = await api.inspectGsba(path);
      setGsbaPreview(preview);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleExtractGsba = async () => {
    if (!gsbaPreview) return;
    try {
      const dest = await api.pickFolder("Select Extract Folder (Cancel for default)");
      const msg = await api.importGsba(gsbaPreview.archive_path, dest ?? undefined);
      onToast("success", msg);
      setGsbaPreview(null);
    } catch (err) {
      onToast("error", String(err));
    }
  };

  return (
    <div className="space-y-6 p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Restore & Legacy Import</h2>
          <p className="mt-1 text-sm text-slate-400">
            Verify SHA-256 checksums, restore versioned snapshots, or import old `.gsba` archives.
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#242c40] bg-[#111520] px-3.5 py-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={createSafety}
            onChange={(e) => setCreateSafety(e.target.checked)}
            className="accent-indigo-500"
          />
          Auto pre-restore safety snapshot
        </label>
      </div>

      {/* Legacy .gsba Import Card */}
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-[#121628] to-[#111520] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="rounded-xl bg-indigo-500/15 p-3 text-indigo-400">
              <FileArchive className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Import GameSave Manager (.gsba / .7z)
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Built-in pure-Rust 7z inspector & extractor — zero external `7z.exe` required.
              </p>
            </div>
          </div>
          <button
            onClick={handlePickGsba}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            <FolderUp className="h-4 w-4" />
            Open .gsba Archive
          </button>
        </div>

        {gsbaPreview && (
          <div className="mt-4 rounded-xl border border-[#242c40] bg-[#090b10] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-path text-slate-200">{gsbaPreview.archive_path}</div>
              <div className="text-emerald-400">
                {gsbaPreview.file_count} files · {formatBytes(gsbaPreview.total_size_bytes)}
              </div>
            </div>
            {gsbaPreview.detected_entries.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {gsbaPreview.detected_entries.map((entry) => (
                  <span
                    key={entry}
                    className="rounded-md bg-[#181e2e] px-2 py-0.5 text-[11px] text-slate-300"
                  >
                    {entry}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setGsbaPreview(null)}
                className="rounded-lg border border-[#242c40] px-3 py-1.5 text-slate-300 hover:bg-[#181e2e]"
              >
                Cancel
              </button>
              <button
                onClick={handleExtractGsba}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-500"
              >
                Extract & Import
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Snapshot Timeline */}
      <div className="rounded-2xl border border-[#242c40] bg-[#111520] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">
            Snapshot History ({filtered.length})
          </h3>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by game name..."
            className="w-60 rounded-xl border border-[#242c40] bg-[#090b10] px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-slate-500">
            <ShieldAlert className="h-9 w-9 opacity-30" />
            <p className="text-sm">No snapshots saved yet.</p>
            <p className="text-xs">Head to Backup Saves to create your first snapshot.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#242c40] bg-[#0d1018] px-4 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{s.game_name}</span>
                    <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                      {s.source}
                    </span>
                    {s.note && (
                      <span className="truncate text-xs text-slate-400">“{s.note}”</span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>{formatDateTime(s.created_at)}</span>
                    <span>
                      {s.file_count} files · {formatBytes(s.compressed_size_bytes)} zipped (
                      {formatBytes(s.size_bytes)} raw)
                    </span>
                    <span className="font-mono-path inline-flex items-center gap-1 text-slate-500">
                      <Hash className="h-3 w-3" /> {s.sha256.slice(0, 10)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onRestore(s.id, createSafety)}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" /> Restore
                  </button>
                  <button
                    onClick={() => onDelete(s.id)}
                    disabled={busy}
                    className="rounded-xl border border-[#242c40] p-2 text-slate-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                    title="Delete snapshot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
