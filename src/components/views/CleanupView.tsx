import { Trash2, FolderOpen, Gauge, CheckCircle2, ShieldCheck, AlertTriangle } from 'lucide-react';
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
  const isTr = language === 'tr';
  const selected = junkItems.filter((j) => j.selected && !j.cleaned);
  const selectedMB = selected.reduce((sum, j) => sum + j.sizeMB, 0);
  const selectedFiles = selected.reduce((sum, j) => sum + j.fileCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isTr ? 'Gereksiz Dosya Temizliği ve Performans Araçları' : 'Junk Cleanup & Performance Tools'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isTr
              ? 'Her dosya silme işlemi açık onayınızı ister ve tüm detaylarıyla İşlem Günlüğü’ne kaydedilir. Aşağıda her öğenin ne sildiği ve güvenliği açıkça belirtilmiştir.'
              : 'Every file deletion requires explicit confirmation and records a full entry in Activity Log. Each item explains what it removes and why it is safe.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {junkItems.every((j) => j.cleaned) && (
            <button
              onClick={onResetJunk}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {isTr ? 'Kategorileri Yeniden Tara' : 'Rescan Categories'}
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

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden theme-card">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-slate-100">
            <FolderOpen className="w-4 h-4 text-accent" />
            {isTr ? 'Artık ve Geçici Dosya Temizliği' : 'Leftover & Temporary File Explorer'}
          </span>
          <span className="tabular-nums">
            {isTr ? 'Seçili' : 'Selected'}: {selectedFiles.toLocaleString()} {isTr ? 'dosya' : 'files'} · {formatMB(selectedMB)}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {junkItems.map((item) => {
            const title = isTr && item.nameTr ? item.nameTr : item.name;
            const desc = isTr && item.descriptionTr ? item.descriptionTr : item.description;
            const removes = isTr && item.whatItRemovesTr ? item.whatItRemovesTr : item.whatItRemoves;
            const safeNote = isTr && item.safeNoteTr ? item.safeNoteTr : item.safeNote;
            return (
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
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {title}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span
                        className={`text-xs font-medium ${
                          item.risk === 'medium'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {item.risk === 'medium' ? t(language, 'riskMedium') : t(language, 'riskLow')}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.path}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {desc}
                    </p>
                    {removes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {isTr ? 'Ne silinir: ' : 'What gets removed: '}
                        </span>
                        {removes}
                      </p>
                    )}
                    {safeNote && (
                      <p className="inline-flex items-start gap-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-100/75 dark:bg-slate-800/60 px-2.5 py-1.5 rounded-lg">
                        {item.risk === 'medium' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <span>{safeNote}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-end shrink-0 tabular-nums">
                  {item.cleaned ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isTr ? 'Temizlendi' : 'Cleaned'}
                    </span>
                  ) : (
                    <>
                      <div className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {formatMB(item.sizeMB)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.fileCount.toLocaleString()} {isTr ? 'dosya' : 'files'}
                      </div>
                    </>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden theme-card">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-accent" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isTr ? 'Performans ve Kaynak Optimizasyonu' : 'Performance & Resource Optimization'}
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {optimizations.map((opt) => {
            const title = isTr && opt.nameTr ? opt.nameTr : opt.name;
            const desc = isTr && opt.descriptionTr ? opt.descriptionTr : opt.description;
            const benefit = isTr && opt.benefitNoteTr ? opt.benefitNoteTr : opt.benefitNote;
            return (
              <div
                key={opt.id}
                className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {opt.category} · {isTr ? 'Etki' : 'Impact'}: {opt.impact}
                    {opt.memorySavedMB > 0
                      ? isTr
                        ? ` · ~${opt.memorySavedMB} MB RAM tasarrufu`
                        : ` · ~${opt.memorySavedMB} MB RAM saved`
                      : ''}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {desc}
                  </p>
                  {benefit && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {isTr ? 'Ne fayda sağlar: ' : 'Why enable it: '}
                      </span>
                      {benefit}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => onToggleOptimization(opt.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 mt-0.5 ${
                    opt.enabled
                      ? 'bg-accent-soft border-transparent font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.enabled ? (isTr ? 'Etkin' : 'Enabled') : isTr ? 'Etkinleştir' : 'Enable'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
