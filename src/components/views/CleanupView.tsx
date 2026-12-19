import { Trash2, FolderOpen, Gauge, CheckCircle2 } from 'lucide-react';
import type { JunkCategory, OptimizationItem, LanguageCode } from '../../types/app';
import { t } from '../../data/i18n';
import { formatMB } from '../../utils/speech';

interface CleanupViewProps {
  language: LanguageCode;
  junkItems: JunkCategory[];
  optimizations: OptimizationItem[];
  onToggleJunk: (id: string) => void;
  onRequestCleanJunk: () => void;
  onToggleOptimization: (id: string) => void;
  onResetJunk: () => void;
}

export function CleanupView({
  language,
  junkItems,
  optimizations,
  onToggleJunk,
  onRequestCleanJunk,
  onToggleOptimization,
  onResetJunk,
}: CleanupViewProps) {
  const selected = junkItems.filter((j) => j.selected && !j.cleaned);
  const selectedMB = selected.reduce((sum, j) => sum + j.sizeMB, 0);
  const selectedFiles = selected.reduce((sum, j) => sum + j.fileCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Junk Cleanup & Performance Tools
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Every file deletion requires explicit confirmation and records a full entry in Activity Log.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {junkItems.every((j) => j.cleaned) && (
            <button
              onClick={onResetJunk}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Rescan Categories
            </button>
          )}
          <button
            onClick={onRequestCleanJunk}
            disabled={selected.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold btn-accent transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t(language, 'cleanSelected')} ({formatMB(selectedMB)})
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-slate-100">
            <FolderOpen className="w-4 h-4 text-slate-400" />
            Leftover & Temporary File Explorer
          </span>
          <span className="tabular-nums">
            Selected: {selectedFiles.toLocaleString()} files · {formatMB(selectedMB)}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {junkItems.map((item) => (
            <label
              key={item.id}
              className={`px-5 py-4 flex items-start justify-between gap-4 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors ${
                item.cleaned ? 'opacity-60 cursor-default' : ''
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <input
                  type="checkbox"
                  checked={item.selected && !item.cleaned}
                  disabled={item.cleaned}
                  onChange={() => onToggleJunk(item.id)}
                  className="mt-1 rounded border-slate-300 dark:border-slate-600"
                />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.name}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span
                      className={`text-xs ${
                        item.risk === 'medium'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.risk === 'medium' ? t(language, 'riskMedium') : t(language, 'riskLow')}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.path}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{item.description}</p>
                </div>
              </div>

              <div className="text-end shrink-0 tabular-nums">
                {item.cleaned ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Cleaned
                  </span>
                ) : (
                  <>
                    <div className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {formatMB(item.sizeMB)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.fileCount.toLocaleString()} files
                    </div>
                  </>
                )}
              </div>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Performance & Resource Optimization
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {optimizations.map((opt) => (
            <div
              key={opt.id}
              className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {opt.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {opt.category} · Impact: {opt.impact}
                  {opt.memorySavedMB > 0 ? ` · ~${opt.memorySavedMB} MB RAM saved` : ''}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{opt.description}</p>
              </div>
              <button
                onClick={() => onToggleOptimization(opt.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  opt.enabled
                    ? 'bg-accent-soft border-transparent'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt.enabled ? 'Enabled' : 'Enable'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
