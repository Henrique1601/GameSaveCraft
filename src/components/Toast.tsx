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
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5">
      {toasts.map((t) => {
        const styles =
          t.type === "success"
            ? "border-emerald-500/40 bg-[#0f1c19] text-emerald-200"
            : t.type === "error"
            ? "border-red-500/40 bg-[#1f1215] text-red-200"
            : "border-indigo-500/40 bg-[#121626] text-indigo-200";
        const Icon =
          t.type === "success" ? CheckCircle2 : t.type === "error" ? AlertCircle : Info;
        return (
          <div
            key={t.id}
            className={`flex max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur ${styles}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 leading-snug">{t.text}</span>
            <button
              onClick={() => onDismiss(t.id)}
              className="rounded p-0.5 opacity-60 transition hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
