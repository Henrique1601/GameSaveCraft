export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "agora";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d`;
  return d.toLocaleDateString();
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function storeBadgeClasses(store: string): string {
  switch (store.toLowerCase()) {
    case "steam":
      return "bg-white/[0.04] text-zinc-300 border-white/[0.09]";
    case "non-steam":
      return "bg-amber-500/[0.08] text-amber-300 border-amber-500/20";
    case "epic":
      return "bg-white/[0.04] text-zinc-300 border-white/[0.09]";
    case "gog":
      return "bg-white/[0.04] text-zinc-300 border-white/[0.09]";
    case "emulator":
      return "bg-emerald-500/[0.08] text-emerald-300 border-emerald-500/20";
    case "custom":
      return "bg-zinc-800/80 text-zinc-200 border-white/[0.12]";
    default:
      return "bg-white/[0.03] text-zinc-400 border-white/[0.07]";
  }
}
