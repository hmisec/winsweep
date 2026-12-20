import { useState, useEffect } from 'react';
import { AlertTriangle, X, ShieldAlert } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  severity?: 'normal' | 'warning' | 'critical';
  requireAcknowledge?: boolean;
  acknowledgeLabel?: string;
  extraOptionLabel?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: (extraChecked: boolean) => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  details = [],
  severity = 'warning',
  requireAcknowledge = false,
  acknowledgeLabel,
  extraOptionLabel,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [acked, setAcked] = useState(false);
  const [extraChecked, setExtraChecked] = useState(false);

  useEffect(() => {
    if (open) {
      setAcked(false);
      setExtraChecked(false);
    }
  }, [open]);

  if (!open) return null;

  const isCritical = severity === 'critical';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isCritical
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400'
                  : 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
              }`}
            >
              {isCritical ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
          </div>
          <button
            onClick={onCancel}
            aria-label={cancelLabel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
          {description}
        </p>

        {details.length > 0 && (
          <div className="mb-4 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
            <ul className="space-y-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
              {details.map((item, idx) => (
                <li key={idx} className="truncate">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {extraOptionLabel && (
          <label className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300 mb-3 cursor-pointer select-none rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3">
            <input
              type="checkbox"
              checked={extraChecked}
              onChange={(e) => setExtraChecked(e.target.checked)}
              className="mt-0.5 rounded border-amber-400 dark:border-amber-700"
            />
            <span>{extraOptionLabel}</span>
          </label>
        )}

        {requireAcknowledge && acknowledgeLabel && (
          <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 mb-5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acked}
              onChange={(e) => setAcked(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-600"
            />
            <span>{acknowledgeLabel}</span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2.5">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            onClick={() => onConfirm(extraChecked)}
            disabled={requireAcknowledge && !acked}
            className={`px-4 py-2 rounded-lg text-sm font-semibold text-white transition-colors disabled:opacity-45 whitespace-nowrap ${
              isCritical
                ? 'bg-red-600 hover:bg-red-700'
                : 'btn-accent'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
