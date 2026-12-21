import { useState, useMemo, useRef } from 'react';
import {
  Search,
  Trash2,
  Download,
  Upload,
  Sparkles,
  Lock,
  ShieldAlert,
  Copy,
  Check,
  X,
  RefreshCw,
} from 'lucide-react';
import type {
  DriverItem,
  DriverStatus,
  SelectionPreset,
  LanguageCode,
  AIDriverExplanation,
  SystemHardwareInfo,
} from '../../types/app';
import { t } from '../../data/i18n';
import { formatMB } from '../../utils/speech';
import { generateRemovalScript, isCriticalDriverClass, POWERSHELL_SYSTEM_EXPORT_CMD } from '../../utils/systemScanner';
import { downloadTextFile } from '../../utils/export';

interface DriversViewProps {
  language: LanguageCode;
  drivers: DriverItem[];
  systemInfo: SystemHardwareInfo;
  selectedIds: string[];
  isNativeDesktop: boolean;
  isScanning: boolean;
  onRunScan: () => void;
  onToggleSelect: (id: string) => void;
  onApplyPreset: (preset: SelectionPreset) => void;
  onRequestRemove: (ids: string[]) => void;
  onImportFile: (rawText: string) => void;
  autoRestoreBeforeDelete: boolean;
}

export function DriversView({
  language,
  drivers,
  systemInfo,
  selectedIds,
  isNativeDesktop,
  isScanning,
  onRunScan,
  onToggleSelect,
  onApplyPreset,
  onRequestRemove,
  onImportFile,
  autoRestoreBeforeDelete,
}: DriversViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DriverStatus>('all');
  const [activeDriver, setActiveDriver] = useState<DriverItem | null>(null);
  const [aiExplain, setAiExplain] = useState<AIDriverExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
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

  const handleExportPs1 = () => {
    const targets =
      selectedDrivers.length > 0
        ? selectedDrivers
        : liveDrivers.filter(
            (d) => d.risk !== 'high' && d.status !== 'active' && !isCriticalDriverClass(d.className)
          );
    if (targets.length === 0) return;
    const script = generateRemovalScript(targets, autoRestoreBeforeDelete, false, true);
    downloadTextFile('winsweep-remove-drivers.ps1', script, 'text/plain;charset=utf-8');
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(POWERSHELL_SYSTEM_EXPORT_CMD);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportFile(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleInspect = (driver: DriverItem) => {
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
      if (!res.ok) throw new Error(data.error || 'Failed to analyze driver.');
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
            DriverStore Manager
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {systemInfo.detected && systemInfo.gpus.length > 0
              ? `Detected hardware: ${systemInfo.gpus.map((g) => g.name).join(', ')} · Showing only real scanned/imported packages.`
              : 'Displays strictly real drivers from your Windows 11 PC — never fake NVIDIA/AMD entries.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.txt,.log"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import System / pnputil
          </button>
          <button
            onClick={handleExportPs1}
            disabled={liveDrivers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 whitespace-nowrap"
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

      {liveDrivers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="max-w-2xl space-y-1.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isNativeDesktop ? 'Ready to scan your Windows 11 PC' : 'Load your real Windows 11 drivers (takes 5 seconds)'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {isNativeDesktop
                ? 'Click Run Scan to read your real CPU, GPU (AMD/NVIDIA/Intel), Motherboard, active PnP bindings, and DriverStore packages directly.'
                : 'Web browsers cannot read C:\\Windows\\System32\\DriverStore directly for security reasons. Run this read-only PowerShell command on your PC, then upload the generated winsweep-system.json file — your exact AMD/Intel/NVIDIA hardware and real oemXX.inf drivers will appear.'}
            </p>
          </div>

          {!isNativeDesktop && (
            <div className="space-y-2.5">
              <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
                {POWERSHELL_SYSTEM_EXPORT_CMD}
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleCopyCommand}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCmd ? t(language, 'copied') : 'Copy PowerShell Command'}
                </button>
                <button
                  onClick={() => downloadTextFile('Scan-My-PC.ps1', POWERSHELL_SYSTEM_EXPORT_CMD)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Scan-My-PC.ps1
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold btn-accent"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload winsweep-system.json / pnputil .txt
                </button>
              </div>
            </div>
          )}

          {isNativeDesktop && (
            <button
              onClick={onRunScan}
              disabled={isScanning}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold btn-accent disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
              {isScanning ? t(language, 'scanning') : 'Scan This Windows 11 PC'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:flex-none">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(language, 'searchDrivers')}
                  className="w-full sm:w-64 ps-9 pe-3 py-1.5 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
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
                  {filtered.map((driver) => {
                    const checked = selectedIds.includes(driver.id);
                    const isProtected =
                      driver.risk === 'high' ||
                      driver.status === 'active' ||
                      isCriticalDriverClass(driver.className);
                    return (
                      <tr key={driver.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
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
                          <button onClick={() => handleInspect(driver)} className="text-start group">
                            <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:underline">
                              {driver.originalName}
                            </div>
                            <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              {driver.infName} · {driver.signedBy}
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
                            {driver.risk === 'high' && <ShieldAlert className="w-3.5 h-3.5" />}
                            {driver.risk !== 'high' && driver.locked && <Lock className="w-3.5 h-3.5" />}
                            {driver.risk === 'high' ? t(language, 'protected') : statusText(driver.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {driver.sizeMB > 0 ? formatMB(driver.sizeMB) : '—'}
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
                              className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-35"
                            >
                              {t(language, 'removeOneClick')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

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
                  <strong>Protection reason:</strong> {activeDriver.lockReason}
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
                  <dt className="text-slate-400">Date</dt>
                  <dd className="text-slate-800 dark:text-slate-200 mt-0.5">{activeDriver.date}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Signer</dt>
                  <dd className="text-slate-800 dark:text-slate-200 mt-0.5">{activeDriver.signedBy}</dd>
                </div>
              </dl>

              <div className="pt-2 space-y-3">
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
                {aiError && <p className="text-xs text-red-600 dark:text-red-400">{aiError}</p>}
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
          </div>
        </div>
      )}
    </div>
  );
}
