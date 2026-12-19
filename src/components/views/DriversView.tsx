import { useState, useMemo, useRef } from 'react';
import {
  Search,
  Trash2,
  Download,
  Upload,
  Sparkles,
  Lock,
  ShieldAlert,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  DriverItem,
  DriverStatus,
  SelectionPreset,
  LanguageCode,
  AIDriverExplanation,
} from '../../types/app';
import { t } from '../../data/i18n';
import { formatMB } from '../../utils/speech';
import { generateRemovalScript } from '../../data/cppEngine';
import { downloadTextFile } from '../../utils/export';

interface DriversViewProps {
  language: LanguageCode;
  drivers: DriverItem[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onApplyPreset: (preset: SelectionPreset) => void;
  onRequestRemove: (ids: string[]) => void;
  onImportPnputil: (rawText: string) => void;
  onResetSample: () => void;
  autoRestoreBeforeDelete: boolean;
}

export function DriversView({
  language,
  drivers,
  selectedIds,
  onToggleSelect,
  onApplyPreset,
  onRequestRemove,
  onImportPnputil,
  onResetSample,
  autoRestoreBeforeDelete,
}: DriversViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DriverStatus>('all');
  const [activeDriver, setActiveDriver] = useState<DriverItem | null>(null);
  const [aiExplain, setAiExplain] = useState<AIDriverExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const liveDrivers = useMemo(() => drivers.filter((d) => !d.removed), [drivers]);

  const filtered = useMemo(() => {
    return liveDrivers.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.infName.toLowerCase().includes(q) ||
          d.originalName.toLowerCase().includes(q) ||
          d.provider.toLowerCase().includes(q) ||
          d.className.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [liveDrivers, statusFilter, search]);

  const selectedDrivers = useMemo(
    () => liveDrivers.filter((d) => selectedIds.includes(d.id)),
    [liveDrivers, selectedIds]
  );

  const selectedMB = selectedDrivers.reduce((sum, d) => sum + d.sizeMB, 0);

  const handleExportPs1 = () => {
    const targets = selectedDrivers.length > 0 ? selectedDrivers : liveDrivers.filter((d) => d.risk !== 'high');
    if (targets.length === 0) return;
    const script = generateRemovalScript(targets, autoRestoreBeforeDelete);
    downloadTextFile('winsweep-remove-drivers.ps1', script, 'text/plain;charset=utf-8');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportPnputil(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleInspect = async (driver: DriverItem) => {
    setActiveDriver(driver);
    setAiExplain(null);
    setAiError(null);
  };

  const handleAskAiDriver = async (driver: DriverItem) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/explain-driver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ driver, language }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze driver.');
      }
      setAiExplain(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI endpoint.');
    } finally {
      setAiLoading(false);
    }
  };

  const statusText = (s: DriverStatus) => {
    if (s === 'orphaned') return t(language, 'orphaned');
    if (s === 'superseded') return t(language, 'superseded');
    if (s === 'locked') return t(language, 'locked');
    return t(language, 'active');
  };

  const statusColor = (d: DriverItem) => {
    if (d.risk === 'high') return 'text-red-700 dark:text-red-400';
    if (d.status === 'locked') return 'text-amber-700 dark:text-amber-400';
    return 'text-slate-600 dark:text-slate-400';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            DriverStore Cleanup Manager
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Identify orphaned, superseded, and locked Windows 11 driver packages. Import a real{' '}
            <code className="font-mono text-xs px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
              pnputil /enum-drivers
            </code>{' '}
            export to inspect your own PC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.log"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {t(language, 'importPnputil')}
          </button>
          <button
            onClick={handleExportPs1}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t(language, 'exportScript')}
          </button>
          <button
            onClick={() => onRequestRemove(selectedIds)}
            disabled={selectedIds.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t(language, 'removeSelected')} ({selectedIds.length})
          </button>
        </div>
      </div>

      {/* Controls row: search, segmented filters, presets */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(language, 'searchDrivers')}
              className="w-full sm:w-64 ps-9 pe-3 py-1.5 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 overflow-x-auto">
            {(['all', 'orphaned', 'superseded', 'locked', 'active'] as const).map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t(language, status)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">Preset:</span>
          {(['minimum', 'recommended', 'standard'] as SelectionPreset[]).map((preset) => (
            <button
              key={preset}
              onClick={() => onApplyPreset(preset)}
              className="px-2.5 py-1.5 rounded-lg font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {t(language, `preset${preset.charAt(0).toUpperCase() + preset.slice(1)}`)}
            </button>
          ))}
        </div>
      </div>

      {selectedDrivers.length > 0 && (
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 px-1 tabular-nums">
          <span>
            {selectedDrivers.length} package(s) selected · Reclaiming{' '}
            <strong className="text-slate-900 dark:text-slate-100">{formatMB(selectedMB)}</strong>{' '}
            plus registry & temp leftovers
          </span>
          <button
            onClick={onResetSample}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <RotateCcw className="w-3 h-3" />
            {t(language, 'resetDemoData')}
          </button>
        </div>
      )}

      {/* Main data table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="w-10 px-4 py-3 text-start"></th>
                <th className="px-4 py-3 text-start">Package / INF</th>
                <th className="px-4 py-3 text-start">Provider · Class</th>
                <th className="px-4 py-3 text-start">Version</th>
                <th className="px-4 py-3 text-start">State</th>
                <th className="px-4 py-3 text-end">Size</th>
                <th className="px-4 py-3 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                    <p className="mb-3">{liveDrivers.length === 0 ? t(language, 'emptyDrivers') : t(language, 'noResults')}</p>
                    <button
                      onClick={onResetSample}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {t(language, 'resetDemoData')}
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((driver) => {
                  const checked = selectedIds.includes(driver.id);
                  const isProtected = driver.risk === 'high';
                  return (
                    <tr
                      key={driver.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                        checked ? 'bg-slate-50/90 dark:bg-slate-800/30' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isProtected}
                          onChange={() => onToggleSelect(driver.id)}
                          aria-label={`Select ${driver.infName}`}
                          className="rounded border-slate-300 dark:border-slate-600 disabled:opacity-40"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => handleInspect(driver)}
                          className="text-start group"
                        >
                          <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:underline">
                            {driver.originalName}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {driver.infName} · {driver.leftoverFiles.length} files · {driver.registryKeys.length} reg keys
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <div>{driver.provider}</div>
                        <div className="text-xs text-slate-400 dark:text-slate-500">
                          {driver.className} · {driver.date}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {driver.version}
                      </td>
                      <td className={`px-4 py-3 text-xs font-medium ${statusColor(driver)}`}>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          {isProtected && <ShieldAlert className="w-3.5 h-3.5" />}
                          {!isProtected && driver.locked && <Lock className="w-3.5 h-3.5" />}
                          {isProtected ? t(language, 'protected') : statusText(driver.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatMB(driver.sizeMB)}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleInspect(driver)}
                            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            Details
                          </button>
                          <button
                            disabled={isProtected}
                            onClick={() => onRequestRemove([driver.id])}
                            className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-35 transition-colors"
                          >
                            {t(language, 'removeOneClick')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspector Drawer */}
      {activeDriver && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50">
          <div className="w-full max-w-lg h-full bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 p-6 overflow-y-auto flex flex-col">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {activeDriver.infName} · {activeDriver.className}
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeDriver.originalName}
                </h3>
              </div>
              <button
                onClick={() => setActiveDriver(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-5 space-y-5 flex-1">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeDriver.description}
              </p>

              {activeDriver.lockReason && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Lock reason:</strong> {activeDriver.lockReason}
                </div>
              )}

              <dl className="grid grid-cols-2 gap-3 text-xs border-y border-slate-200 dark:border-slate-800 py-4">
                <div>
                  <dt className="text-slate-400">Provider</dt>
                  <dd className="text-slate-800 dark:text-slate-200 font-medium mt-0.5">{activeDriver.provider}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Version</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">{activeDriver.version}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Hardware ID</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 break-all">{activeDriver.hardwareId}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Signer</dt>
                  <dd className="text-slate-800 dark:text-slate-200 mt-0.5">{activeDriver.signedBy}</dd>
                </div>
              </dl>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  DriverStore path
                </h4>
                <div className="font-mono text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 break-all text-slate-700 dark:text-slate-300">
                  {activeDriver.driverStorePath}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Associated leftover files ({activeDriver.leftoverFiles.length})
                </h4>
                <ul className="font-mono text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                  {activeDriver.leftoverFiles.map((f) => (
                    <li key={f} className="break-all">• {f}</li>
                  ))}
                  {activeDriver.leftoverFiles.length === 0 && <li>None detected.</li>}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Registry residue ({activeDriver.registryKeys.length})
                </h4>
                <ul className="font-mono text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                  {activeDriver.registryKeys.map((k) => (
                    <li key={k} className="break-all">• {k}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    AI Safety Analysis
                  </span>
                  <button
                    onClick={() => handleAskAiDriver(activeDriver)}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold btn-accent disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiLoading ? t(language, 'analyzing') : t(language, 'askAiAnalyze')}
                  </button>
                </div>

                {aiError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{aiError}</p>
                )}

                {aiExplain && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                    <p><strong>Purpose:</strong> {aiExplain.purpose}</p>
                    <p><strong>Risk level:</strong> {aiExplain.removalRisk.toUpperCase()}</p>
                    <p><strong>Locked context:</strong> {aiExplain.lockedReason}</p>
                    <p className="font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded p-2">
                      {aiExplain.commandAdvice}
                    </p>
                    <p><strong>Recommendation:</strong> {aiExplain.recommendation}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  const script = generateRemovalScript([activeDriver], autoRestoreBeforeDelete);
                  downloadTextFile(`remove-${activeDriver.infName}.ps1`, script);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t(language, 'exportScript')}
              </button>
              <button
                disabled={activeDriver.risk === 'high'}
                onClick={() => {
                  const id = activeDriver.id;
                  setActiveDriver(null);
                  onRequestRemove([id]);
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-40"
              >
                {t(language, 'removeOneClick')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
