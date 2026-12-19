import {
  HardDrive,
  Cpu,
  ShieldCheck,
  CalendarClock,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  SlidersHorizontal,
  Gauge,
} from 'lucide-react';
import type {
  LanguageCode,
  NavTab,
  WidgetConfig,
  AIRecommendation,
  ScheduleTask,
  RestorePoint,
  AppNotification,
  SelectionPreset,
} from '../../types/app';
import { t } from '../../data/i18n';
import { formatMB, formatDateTime } from '../../utils/speech';

interface DashboardViewProps {
  language: LanguageCode;
  widgets: WidgetConfig[];
  reclaimableDriverMB: number;
  reclaimableJunkMB: number;
  totalReclaimedMB: number;
  removableCount: number;
  lockedCount: number;
  restorePoints: RestorePoint[];
  autoBackupEnabled: boolean;
  pendingSchedules: ScheduleTask[];
  memorySavableMB: number;
  unreadNotifications: AppNotification[];
  lastScanAt: string;
  aiRecommendation: AIRecommendation | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAiRecommend: () => void;
  onApproveSchedule: (id: string) => void;
  onDismissSchedule: (id: string) => void;
  onApplyPresetAndGo: (preset: SelectionPreset) => void;
  onCreateRestorePoint: () => void;
  onNavigate: (tab: NavTab) => void;
  onRunScan: () => void;
}

export function DashboardView({
  language,
  widgets,
  reclaimableDriverMB,
  reclaimableJunkMB,
  totalReclaimedMB,
  removableCount,
  lockedCount,
  restorePoints,
  autoBackupEnabled,
  pendingSchedules,
  memorySavableMB,
  unreadNotifications,
  lastScanAt,
  aiRecommendation,
  aiLoading,
  aiError,
  onRunAiRecommend,
  onApproveSchedule,
  onDismissSchedule,
  onApplyPresetAndGo,
  onCreateRestorePoint,
  onNavigate,
  onRunScan,
}: DashboardViewProps) {
  const orderedWidgets = [...widgets].filter((w) => w.visible).sort((a, b) => a.order - b.order);
  const totalReclaimable = reclaimableDriverMB + reclaimableJunkMB;

  const renderWidget = (w: WidgetConfig) => {
    switch (w.id) {
      case 'disk':
        return (
          <div
            key={w.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {t(language, 'reclaimableSpace')}
                </span>
                <HardDrive className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {formatMB(totalReclaimable)}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Drivers {formatMB(reclaimableDriverMB)}</span>
                <span aria-hidden="true">·</span>
                <span>Junk {formatMB(reclaimableJunkMB)}</span>
                <span aria-hidden="true">·</span>
                <span>Freed {formatMB(totalReclaimedMB)}</span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden me-3">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((reclaimableDriverMB / Math.max(1, totalReclaimable)) * 100))}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
              </div>
              <button
                onClick={() => onNavigate('cleanup')}
                className="text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
              >
                {t(language, 'nav_cleanup')}
              </button>
            </div>
          </div>
        );

      case 'scan':
        return (
          <div
            key={w.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {t(language, 'removableDrivers')}
                </span>
                <Cpu className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {removableCount}
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{lockedCount} {t(language, 'locked').toLowerCase()}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDateTime(lastScanAt)}</span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
              {(['minimum', 'recommended', 'standard'] as SelectionPreset[]).map((preset) => (
                <button
                  key={preset}
                  onClick={() => onApplyPresetAndGo(preset)}
                  className="flex-1 px-2 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {t(language, `preset${preset.charAt(0).toUpperCase() + preset.slice(1)}`)}
                </button>
              ))}
            </div>
          </div>
        );

      case 'restore':
        return (
          <div
            key={w.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {t(language, 'restorePoints')}
                </span>
                <ShieldCheck className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {restorePoints.length}
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {autoBackupEnabled ? 'Auto-recovery active' : 'Manual recovery mode'}
                {restorePoints[0] ? ` · Latest ${formatDateTime(restorePoints[0].createdAt)}` : ''}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                onClick={onCreateRestorePoint}
                className="text-xs font-semibold text-accent hover:underline whitespace-nowrap"
              >
                {t(language, 'createRestorePoint')}
              </button>
              <button
                onClick={() => onNavigate('backups')}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
              >
                Manage
              </button>
            </div>
          </div>
        );

      case 'schedule':
        return (
          <div
            key={w.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {t(language, 'nav_scheduler')}
                </span>
                <CalendarClock className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {pendingSchedules.length}
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {pendingSchedules.length > 0
                  ? `${pendingSchedules[0].title} awaiting confirmation`
                  : 'All scheduled tasks up to date'}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <button
                onClick={() => onNavigate('scheduler')}
                className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                Open scheduler <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        );

      case 'optimization':
        return (
          <div
            key={w.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  Memory Headroom
                </span>
                <Gauge className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {memorySavableMB} MB
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Potential RAM & DriverStore cache savings available
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => onNavigate('cleanup')}
                className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                Review optimizations <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        );

      case 'alerts':
        return (
          <div
            key={w.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {t(language, 'notifications')}
                </span>
                <AlertTriangle className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {unreadNotifications.length}
              </div>
              <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                {unreadNotifications[0]?.title ?? t(language, 'noNotifications')}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => onNavigate('logs')}
                className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                View activity log <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="space-y-6">
      {pendingSchedules.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              {t(language, 'dailyScanTitle')}
            </h2>
            <p className="text-xs text-amber-800/80 dark:text-amber-300/80 max-w-2xl">
              {t(language, 'dailyScanSubtitle')}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onDismissSchedule(pendingSchedules[0].id)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors whitespace-nowrap"
            >
              {t(language, 'dismiss')}
            </button>
            <button
              onClick={() => onApproveSchedule(pendingSchedules[0].id)}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white transition-colors whitespace-nowrap"
            >
              {t(language, 'approveRun')}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Windows 11 Driver & System Overview
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect orphaned DriverStore packages, schedule confirmed cleanups, and export native C++20 or PowerShell removal tooling.
          </p>
        </div>
        <button
          onClick={() => onNavigate('settings')}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Customize widgets
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {orderedWidgets.map(renderWidget)}
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-accent-soft flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t(language, 'aiRecommendations')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {aiRecommendation
                  ? `Last generated ${formatDateTime(aiRecommendation.generatedAt)}`
                  : t(language, 'aiPromptHint')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onRunScan}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {t(language, 'scanNow')}
            </button>
            <button
              onClick={onRunAiRecommend}
              disabled={aiLoading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold btn-accent transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiLoading ? t(language, 'analyzing') : t(language, 'askAiAnalyze')}
            </button>
          </div>
        </div>

        {aiError && (
          <div className="mt-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3.5 text-sm text-red-700 dark:text-red-300">
            {aiError}
          </div>
        )}

        {aiRecommendation ? (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Safety assessment ·{' '}
                  <span
                    className={
                      aiRecommendation.safetyVerdict === 'safe'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : aiRecommendation.safetyVerdict === 'critical'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {aiRecommendation.safetyVerdict.toUpperCase()}
                  </span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {aiRecommendation.summary}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Recommended removal sequence
                </h4>
                <ol className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
                  {aiRecommendation.recommendedOrder.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="space-y-4 border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:ps-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Priority INFs to clean
                </h4>
                <div className="font-mono text-xs text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
                  {aiRecommendation.priorityInfs.map((inf) => (
                    <span key={inf}>{inf}</span>
                  ))}
                </div>
              </div>

              {aiRecommendation.warnings.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1.5">
                    Cautions
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    {aiRecommendation.warnings.map((warn, i) => (
                      <li key={i}>• {warn}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Maintenance tip
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {aiRecommendation.optimizationTip}
                </p>
              </div>
            </div>
          </div>
        ) : (
          !aiLoading && (
            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <button
                onClick={() => onNavigate('drivers')}
                className="text-start py-3 border-b md:border-b-0 md:border-e border-slate-200 dark:border-slate-800 pe-4 hover:opacity-80 transition-opacity"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  1. Review driver inventory
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Filter orphaned, superseded, and locked OEM packages or import your real pnputil output.
                </div>
              </button>
              <button
                onClick={() => onNavigate('backups')}
                className="text-start py-3 border-b md:border-b-0 md:border-e border-slate-200 dark:border-slate-800 pe-4 hover:opacity-80 transition-opacity"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Snapshot recovery point
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Keep a rollback checkpoint ready locally or synced to your optional cloud workspace.
                </div>
              </button>
              <button
                onClick={() => onNavigate('engine')}
                className="text-start py-3 hover:opacity-80 transition-opacity"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  3. Run the C++20 engine
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Download the native SetupAPI/pnputil C++ source or a ready-made PowerShell removal script.
                </div>
              </button>
            </div>
          )
        )}
      </section>
    </div>
  );
}
