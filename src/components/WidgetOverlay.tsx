import { X, RefreshCw, ShieldCheck, HardDrive, Bell, ArrowUpRight } from 'lucide-react';
import type { LanguageCode, NavTab } from '../types/app';
import { t } from '../data/i18n';
import { formatMB } from '../utils/speech';

interface WidgetOverlayProps {
  open: boolean;
  onClose: () => void;
  language: LanguageCode;
  reclaimableMB: number;
  removableCount: number;
  lockedCount: number;
  restorePointCount: number;
  pendingApprovalCount: number;
  onRunScan: () => void;
  onCreateRestorePoint: () => void;
  onNavigate: (tab: NavTab) => void;
}

export function WidgetOverlay({
  open,
  onClose,
  language,
  reclaimableMB,
  removableCount,
  lockedCount,
  restorePointCount,
  pendingApprovalCount,
  onRunScan,
  onCreateRestorePoint,
  onNavigate,
}: WidgetOverlayProps) {
  if (!open) return null;

  return (
    <div className="fixed bottom-4 end-4 z-40 w-[330px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t(language, 'quickWidgets')}
        </span>
        <button
          onClick={onClose}
          aria-label="Close quick widgets"
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 mb-3">
        <button
          onClick={() => onNavigate('drivers')}
          className="text-start p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
            <HardDrive className="w-3.5 h-3.5" />
            <ArrowUpRight className="w-3 h-3" />
          </div>
          <div className="text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMB(reclaimableMB)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {t(language, 'reclaimableSpace')}
          </div>
        </button>

        <button
          onClick={() => onNavigate('backups')}
          className="text-start p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <ArrowUpRight className="w-3 h-3" />
          </div>
          <div className="text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {restorePointCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {t(language, 'restorePoints')}
          </div>
        </button>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 py-2 border-y border-slate-200 dark:border-slate-800 mb-3">
        <span className="tabular-nums">
          {removableCount} {t(language, 'removableDrivers').toLowerCase()}
        </span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">
          {lockedCount} {t(language, 'locked').toLowerCase()}
        </span>
      </div>

      {pendingApprovalCount > 0 && (
        <button
          onClick={() => onNavigate('scheduler')}
          className="w-full flex items-center justify-between px-3 py-2 mb-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-medium"
        >
          <span className="flex items-center gap-2 truncate">
            <Bell className="w-3.5 h-3.5 shrink-0" />
            {pendingApprovalCount} {t(language, 'pendingApprovals')}
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      )}

      <div className="flex items-center gap-2">
        <button
          onClick={onRunScan}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold btn-accent transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {t(language, 'scanNow')}
        </button>
        <button
          onClick={onCreateRestorePoint}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Snapshot
        </button>
      </div>
    </div>
  );
}
