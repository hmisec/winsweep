import { ArrowDownToLine, RotateCcw, CheckCircle2, ExternalLink } from 'lucide-react';
import type { DriverUpdateItem, UpdateHistoryEntry, LanguageCode, SystemHardwareInfo } from '../../types/app';
import { t } from '../../data/i18n';
import { formatDateTime } from '../../utils/speech';

interface UpdatesViewProps {
  language: LanguageCode;
  updates: DriverUpdateItem[];
  history: UpdateHistoryEntry[];
  systemInfo: SystemHardwareInfo;
  onInstallUpdate: (id: string) => void;
  onRollbackUpdate: (historyId: string) => void;
}

function getVendorSupportUrl(provider: string): string {
  const p = provider.toLowerCase();
  if (p.includes('amd') || p.includes('radeon')) return 'https://www.amd.com/en/support';
  if (p.includes('nvidia')) return 'https://www.nvidia.com/drivers';
  if (p.includes('intel')) return 'https://www.intel.com/content/www/us/en/download-center/home.html';
  if (p.includes('realtek')) return 'https://www.realtek.com/Download/Index?cate_id=193';
  return 'https://www.catalog.update.microsoft.com/';
}

export function UpdatesView({
  language,
  updates,
  history,
  systemInfo,
  onInstallUpdate,
  onRollbackUpdate,
}: UpdatesViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Driver Update Manager & Rollback
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {systemInfo.detected && systemInfo.gpus.length > 0
            ? `Matched strictly to your detected hardware (${systemInfo.gpus.map((g) => g.vendor).join(', ')}).`
            : 'Scan your Windows 11 PC or import your system report to check updates matching your real hardware vendor.'}
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Vendor-Matched Updates ({updates.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Official WHQL Support Links
          </span>
        </div>

        {updates.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No fake driver updates are shown. Run the native PC scan inside the Windows 11 `.exe` or import `winsweep-system.json` in the Drivers tab to see recommendations matching your exact AMD / Intel / NVIDIA hardware.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {updates.map((upd) => {
              const done = upd.status === 'installed';
              return (
                <div
                  key={upd.id}
                  className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {upd.deviceName}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span
                        className={`text-xs font-medium ${
                          upd.priority === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : upd.priority === 'recommended'
                            ? 'text-accent'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {upd.priority}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {upd.provider} · Current: {upd.currentVersion} · Target: {upd.availableVersion}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
                      {upd.changelog}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={getVendorSupportUrl(upd.provider)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Official Page
                    </a>
                    {done ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        Logged
                      </span>
                    ) : (
                      <button
                        onClick={() => onInstallUpdate(upd.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold btn-accent whitespace-nowrap"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                        Mark Updated
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t(language, 'updateHistory')}
          </h3>
        </div>
        {history.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No update history recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3 text-start">Driver</th>
                  <th className="px-5 py-3 text-start">Transition</th>
                  <th className="px-5 py-3 text-start">Event</th>
                  <th className="px-5 py-3 text-start">Timestamp</th>
                  <th className="px-5 py-3 text-end">Recovery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {history.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{entry.driverName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{entry.provider}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {entry.fromVersion} → {entry.toVersion}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300 capitalize">
                      {entry.action.replace('_', ' ')}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateTime(entry.timestamp)}
                    </td>
                    <td className="px-5 py-3 text-end whitespace-nowrap">
                      {entry.canRollback && entry.action !== 'rolled_back' ? (
                        <button
                          onClick={() => onRollbackUpdate(entry.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {t(language, 'rollback')}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
