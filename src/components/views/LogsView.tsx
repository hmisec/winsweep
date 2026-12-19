import { useState, useMemo } from 'react';
import { Search, Download, Trash2 } from 'lucide-react';
import type { ActivityLog, LanguageCode } from '../../types/app';
import { t } from '../../data/i18n';
import { formatDateTime } from '../../utils/speech';
import { downloadTextFile, toCsv } from '../../utils/export';

interface LogsViewProps {
  language: LanguageCode;
  logs: ActivityLog[];
  onClearLogs: () => void;
}

export function LogsView({ language, logs, onClearLogs }: LogsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ActivityLog['category']>('all');

  const filtered = useMemo(() => {
    return logs.filter((log) => {
      if (categoryFilter !== 'all' && log.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          log.title.toLowerCase().includes(q) ||
          log.detail.toLowerCase().includes(q) ||
          log.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, categoryFilter, search]);

  const handleExport = () => {
    const csv = toCsv(
      ['Timestamp', 'Category', 'Severity', 'Title', 'Detail'],
      filtered.map((l) => [l.timestamp, l.category, l.severity, l.title, l.detail])
    );
    downloadTextFile('winsweep-activity-log.csv', csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Activity & Audit Log
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Complete timestamped history of every scan, driver removal, update, rollback, backup, and AI recommendation.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t(language, 'exportCsv')}
          </button>
          <button
            onClick={onClearLogs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter logs..."
            className="w-full ps-9 pe-3 py-1.5 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | ActivityLog['category'])}
          className="px-3 py-1.5 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
        >
          <option value="all">All categories</option>
          <option value="scan">Scan</option>
          <option value="removal">Removal</option>
          <option value="update">Update</option>
          <option value="cleanup">Cleanup</option>
          <option value="backup">Backup</option>
          <option value="scheduler">Scheduler</option>
          <option value="sync">Cloud Sync</option>
          <option value="ai">AI Advice</option>
          <option value="system">System</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800/70">
        {filtered.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {t(language, 'noResults')}
          </div>
        ) : (
          filtered.map((log) => (
            <div key={log.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-semibold uppercase ${
                      log.severity === 'critical'
                        ? 'text-red-600 dark:text-red-400'
                        : log.severity === 'warning'
                        ? 'text-amber-700 dark:text-amber-400'
                        : log.severity === 'success'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {log.severity}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-500 dark:text-slate-400 capitalize">{log.category}</span>
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {log.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{log.detail}</p>
              </div>
              <div className="text-xs font-mono text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                {formatDateTime(log.timestamp)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
