import { Download, FileText } from 'lucide-react';
import type { DriverItem, JunkCategory, LanguageCode } from '../../types/app';
import { t } from '../../data/i18n';
import { formatMB, formatDateTime } from '../../utils/speech';
import { downloadTextFile, toCsv } from '../../utils/export';

interface ReportsViewProps {
  language: LanguageCode;
  drivers: DriverItem[];
  junkItems: JunkCategory[];
  lastScanAt: string;
  scanCount: number;
  totalReclaimedMB: number;
}

export function ReportsView({
  language,
  drivers,
  junkItems,
  lastScanAt,
  scanCount,
  totalReclaimedMB,
}: ReportsViewProps) {
  const live = drivers.filter((d) => !d.removed);
  const removed = drivers.filter((d) => d.removed);
  const orphaned = live.filter((d) => d.status === 'orphaned');
  const superseded = live.filter((d) => d.status === 'superseded');
  const locked = live.filter((d) => d.status === 'locked');
  const protectedDrv = live.filter((d) => d.risk === 'high');

  const classMap = new Map<string, number>();
  for (const d of live) {
    classMap.set(d.className, (classMap.get(d.className) ?? 0) + d.sizeMB);
  }
  const classBreakdown = [...classMap.entries()].sort((a, b) => b[1] - a[1]);
  const maxMB = Math.max(1, classBreakdown[0]?.[1] ?? 1);
  const junkPendingMB = junkItems.filter((j) => !j.cleaned).reduce((s, j) => s + j.sizeMB, 0);

  const exportMarkdown = () => {
    const md = [
      '# WinSweep Driver Studio — Detailed Scan Report',
      `Generated: ${new Date().toISOString()}`,
      `Last Scan: ${lastScanAt}`,
      `Total Scans Run: ${scanCount}`,
      '',
      '## Summary',
      `- Active / Scanned Packages: ${live.length}`,
      `- Orphaned Packages: ${orphaned.length}`,
      `- Superseded Versions: ${superseded.length}`,
      `- Locked / Stubborn Packages: ${locked.length}`,
      `- Boot-Protected Packages: ${protectedDrv.length}`,
      `- Removed This Session/History: ${removed.length}`,
      `- Pending Junk Files: ${formatMB(junkPendingMB)}`,
      `- Total Reclaimed Space: ${formatMB(totalReclaimedMB)}`,
      '',
      '## Driver Packages',
      ...live.map(
        (d) => `- **${d.infName}** (${d.originalName}) · ${d.provider} · v${d.version} · ${d.status} · ${formatMB(d.sizeMB)}`
      ),
    ].join('\n');
    downloadTextFile('winsweep-scan-report.md', md, 'text/markdown;charset=utf-8');
  };

  const exportCsv = () => {
    const csv = toCsv(
      ['INF', 'OriginalName', 'Provider', 'Class', 'Version', 'Date', 'Status', 'Risk', 'SizeMB', 'Locked', 'LeftoverFiles', 'RegistryKeys'],
      live.map((d) => [
        d.infName,
        d.originalName,
        d.provider,
        d.className,
        d.version,
        d.date,
        d.status,
        d.risk,
        d.sizeMB,
        d.locked,
        d.leftoverFiles.length,
        d.registryKeys.length,
      ])
    );
    downloadTextFile('winsweep-scan-report.csv', csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Detailed Scan Report
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Last scan {formatDateTime(lastScanAt)} · {scanCount} total scan(s) recorded
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t(language, 'exportCsv')}
          </button>
          <button
            onClick={exportMarkdown}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold btn-accent whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            {t(language, 'exportReport')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Orphaned', value: orphaned.length, sub: 'Safe to remove' },
          { label: 'Superseded', value: superseded.length, sub: 'Old driver copies' },
          { label: 'Locked', value: locked.length, sub: 'Force uninstall required' },
          { label: 'Reclaimed', value: formatMB(totalReclaimedMB), sub: `${removed.length} removed` },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{metric.label}</div>
            <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {metric.value}
            </div>
            <div className="text-xs text-slate-400 mt-1">{metric.sub}</div>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-5">
          DriverStore Footprint by Device Class
        </h3>
        <div className="space-y-3.5">
          {classBreakdown.map(([cls, sizeMB]) => (
            <div key={cls} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">{cls}</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {formatMB(sizeMB)}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(4, Math.round((sizeMB / maxMB) * 100))}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Registry & Leftover Summary
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="px-5 py-3 text-start">INF</th>
                <th className="px-5 py-3 text-start">Provider</th>
                <th className="px-5 py-3 text-end">Leftover Files</th>
                <th className="px-5 py-3 text-end">Registry Keys</th>
                <th className="px-5 py-3 text-end">Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {live.map((d) => (
                <tr key={d.id}>
                  <td className="px-5 py-2.5 font-mono text-xs text-slate-800 dark:text-slate-200">
                    {d.infName}
                  </td>
                  <td className="px-5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                    {d.provider}
                  </td>
                  <td className="px-5 py-2.5 text-end font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {d.leftoverFiles.length}
                  </td>
                  <td className="px-5 py-2.5 text-end font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {d.registryKeys.length}
                  </td>
                  <td className="px-5 py-2.5 text-end font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {formatMB(d.sizeMB)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
