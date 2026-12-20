import { useRef } from 'react';
import {
  ShieldCheck,
  Cloud,
  CloudOff,
  Download,
  Upload,
  Trash2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { RestorePoint, AppSettings, LanguageCode } from '../../types/app';
import type { CloudBackupRecord } from '../../lib/cloudSync';
import { t } from '../../data/i18n';
import { formatMB, formatDateTime } from '../../utils/speech';
import { HashVerifierWidget } from '../HashVerifierWidget';

interface BackupViewProps {
  language: LanguageCode;
  settings: AppSettings;
  restorePoints: RestorePoint[];
  user: User | null;
  cloudBackups: CloudBackupRecord[];
  cloudBusy: boolean;
  onCreateRestorePoint: () => void;
  onDeleteRestorePoint: (id: string) => void;
  onToggleAutoBackup: () => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
  onDeleteCloudBackup: (id: string) => void;
}

export function BackupView({
  language,
  settings,
  restorePoints,
  user,
  cloudBackups,
  cloudBusy,
  onCreateRestorePoint,
  onDeleteRestorePoint,
  onToggleAutoBackup,
  onExportBackup,
  onImportBackup,
  onSignIn,
  onSignOut,
  onSyncNow,
  onDeleteCloudBackup,
}: BackupViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Backup, Recovery Points & Cloud Sync
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Create recovery checkpoints anytime, remove automatic backups whenever you prefer, and opt into cloud sync across devices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleFile} />
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {t(language, 'importBackup')}
          </button>
          <button
            onClick={onExportBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t(language, 'exportBackup')}
          </button>
          <button
            onClick={onCreateRestorePoint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold btn-accent whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(language, 'createRestorePoint')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(language, 'autoBackupSection')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {settings.autoBackupEnabled
                  ? 'Automatic recovery points are created before risky removals and on weekly checks. You can disable or remove this feature anytime.'
                  : 'Automatic backup feature is currently removed/disabled. Only manual snapshots you trigger will be kept.'}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end">
            <button
              onClick={onToggleAutoBackup}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                settings.autoBackupEnabled
                  ? 'border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
                  : 'btn-accent border-transparent'
              }`}
            >
              {settings.autoBackupEnabled
                ? t(language, 'removeAutoBackup')
                : t(language, 'restoreAutoBackup')}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            {user && settings.cloudSyncEnabled && !settings.offlineMode ? (
              <Cloud className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            ) : (
              <CloudOff className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(language, 'cloudSyncSection')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                {user
                  ? `Signed in as ${user.email} · ${settings.offlineMode ? 'Offline mode active' : 'Ready to sync'}`
                  : 'Optional cloud backup lets you keep preferences, reports, and snapshots synced across devices.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {user ? (
              <>
                <button
                  onClick={onSyncNow}
                  disabled={cloudBusy || settings.offlineMode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold btn-accent disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudBusy ? 'animate-spin' : ''}`} />
                  {t(language, 'syncNow')}
                </button>
                <button
                  onClick={onSignOut}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {t(language, 'signOut')}
                </button>
              </>
            ) : (
              <button
                onClick={onSignIn}
                className="px-4 py-2 rounded-lg text-xs font-semibold btn-accent whitespace-nowrap"
              >
                {t(language, 'signInGoogle')}
              </button>
            )}
          </div>
        </div>
      </div>

      <HashVerifierWidget language={language} />

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Local System Restore Points ({restorePoints.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {restorePoints.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No restore points saved yet. Create one before removing locked drivers.
            </div>
          ) : (
            restorePoints.map((rp) => (
              <div
                key={rp.id}
                className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {rp.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {rp.type.replace('_', ' ')} · {rp.windowsBuild} · {rp.driverCount} packages · {formatMB(rp.sizeMB)} · {formatDateTime(rp.createdAt)}
                  </div>
                </div>
                <button
                  onClick={() => onDeleteRestorePoint(rp.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                  aria-label="Delete restore point"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {user && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cloud Backup Snapshots ({cloudBackups.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {cloudBackups.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Click &ldquo;{t(language, 'syncNow')}&rdquo; to save your first cloud snapshot.
              </div>
            ) : (
              cloudBackups.map((cb) => (
                <div
                  key={cb.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {cb.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {cb.summaryNote} · {formatMB(cb.totalReclaimedMB)} reclaimed
                    </div>
                  </div>
                  <button
                    onClick={() => onDeleteCloudBackup(cb.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    aria-label="Delete cloud snapshot"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
