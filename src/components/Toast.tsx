import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  text: string;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => {
        const iconColor =
          t.type === "success"
            ? "text-emerald-400"
            : t.type === "error"
            ? "text-red-400"
            : "text-zinc-300";
        const Icon =
          t.type === "success" ? CheckCircle2 : t.type === "error" ? AlertCircle : Info;
        return (
          <div
            key={t.id}
            className="flex max-w-sm items-start gap-2.5 rounded-lg border border-white/[0.12] bg-[#141417]/95 px-3.5 py-2.5 text-[12px] text-zinc-100 shadow-2xl backdrop-blur"
          >
            <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconColor}`} />
            <span className="flex-1 leading-snug">{t.text}</span>
            <button
              onClick={() => onDismiss(t.id)}
              className="rounded p-0.5 text-zinc-500 transition hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
