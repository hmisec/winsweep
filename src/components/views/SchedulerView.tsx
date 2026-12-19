import { useState } from 'react';
import { CalendarClock, Plus, Trash2, Volume2, Check } from 'lucide-react';
import type { ScheduleTask, LanguageCode } from '../../types/app';
import { t } from '../../data/i18n';
import { formatDateTime } from '../../utils/speech';

interface SchedulerViewProps {
  language: LanguageCode;
  schedules: ScheduleTask[];
  onToggleTask: (id: string) => void;
  onApproveTask: (id: string) => void;
  onDismissTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onAddTask: (task: Omit<ScheduleTask, 'id' | 'pendingApproval' | 'nextRun'>) => void;
  onTestVoice: () => void;
}

export function SchedulerView({
  language,
  schedules,
  onToggleTask,
  onApproveTask,
  onDismissTask,
  onDeleteTask,
  onAddTask,
  onTestVoice,
}: SchedulerViewProps) {
  const [title, setTitle] = useState('');
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [time, setTime] = useState('09:30');
  const [type, setType] = useState<ScheduleTask['type']>('daily_scan');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTask({
      title: title.trim(),
      type,
      frequency,
      time,
      enabled: true,
      requireApproval: true,
    });
    setTitle('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Smart Maintenance Scheduler
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Schedule daily scans and audits. All tasks pause for your explicit confirmation before executing.
          </p>
        </div>

        <button
          onClick={onTestVoice}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Volume2 className="w-3.5 h-3.5" />
          {t(language, 'testVoice')}
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Scheduled Tasks ({schedules.length})
          </h3>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {schedules.map((task) => (
            <div
              key={task.id}
              className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {task.title}
                  </span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="text-xs capitalize text-slate-500 dark:text-slate-400 tabular-nums">
                    {task.frequency} at {task.time}
                  </span>
                  {task.pendingApproval && (
                    <>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        Awaiting confirmation
                      </span>
                    </>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Approval required before run · Next: {formatDateTime(task.nextRun)}
                  {task.lastRun ? ` · Last: ${formatDateTime(task.lastRun)}` : ''}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {task.pendingApproval && (
                  <>
                    <button
                      onClick={() => onApproveTask(task.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold btn-accent whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {t(language, 'approveRun')}
                    </button>
                    <button
                      onClick={() => onDismissTask(task.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {t(language, 'dismiss')}
                    </button>
                  </>
                )}
                <button
                  onClick={() => onToggleTask(task.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
                    task.enabled
                      ? 'bg-accent-soft border-transparent'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  {task.enabled ? 'Active' : 'Paused'}
                </button>
                <button
                  onClick={() => onDeleteTask(task.id)}
                  aria-label="Delete schedule"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Add Maintenance Schedule
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Schedule name (e.g. Evening GPU Audit)"
            className="md:col-span-2 px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ScheduleTask['type'])}
            className="px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="daily_scan">Daily Driver Scan</option>
            <option value="driver_audit">Locked Driver Audit</option>
            <option value="junk_cleanup">Junk File Check</option>
            <option value="backup_check">Recovery Point Check</option>
          </select>
          <div className="flex items-center gap-2">
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as 'daily' | 'weekly' | 'monthly')}
              className="flex-1 px-2.5 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="px-2.5 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            New tasks always prompt for user confirmation before running.
          </span>
          <button
            type="submit"
            disabled={!title.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold btn-accent disabled:opacity-45 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Schedule
          </button>
        </div>
      </form>
    </div>
  );
}
