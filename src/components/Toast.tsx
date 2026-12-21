import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  text: string;
}

export function ToastBanner({
  toast,
  onDismiss,
  closeLabel,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
  closeLabel: string;
}) {
  if (!toast) return null;

  const styles: Record<ToastKind, string> = {
    success:
      'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100',
    error:
      'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/90 dark:text-red-100',
    info:
      'border-[#c4d5d9] bg-[#eef5f7] text-[#0f4c5c] dark:border-[#2a454d] dark:bg-[#16282e] dark:text-[#b6dce4]',
  };

  const Icon = toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertTriangle : Info;

  return (
    <div
      role={toast.kind === 'error' ? 'alert' : 'status'}
      aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
      className="no-print fixed inset-x-4 top-16 z-[60] mx-auto max-w-md transition-opacity"
    >
      <div className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-md ${styles[toast.kind]}`}>
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="flex-1 text-sm font-medium leading-snug">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={closeLabel}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
