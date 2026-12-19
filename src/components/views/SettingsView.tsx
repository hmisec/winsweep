import { ArrowUp, ArrowDown, Volume2, Globe, Cloud, CloudOff, Moon, Sun } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppSettings, ThemePreset, LanguageCode, WidgetConfig } from '../../types/app';
import { LANGUAGES, t } from '../../data/i18n';

interface SettingsViewProps {
  settings: AppSettings;
  user: User | null;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onTestVoice: () => void;
  onRequestBrowserNotifications: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
}

const THEMES: {
  id: ThemePreset;
  name: string;
  swatch: string;
  lightCanvas: string;
  lightSurface: string;
  darkCanvas: string;
  darkSurface: string;
}[] = [
  { id: 'fluent', name: 'Fluent Slate', swatch: '#0067c0', lightCanvas: '#eef3f9', lightSurface: '#ffffff', darkCanvas: '#090f18', darkSurface: '#101927' },
  { id: 'graphite', name: 'Graphite', swatch: '#27272a', lightCanvas: '#ececef', lightSurface: '#f8f8f9', darkCanvas: '#0a0a0c', darkSurface: '#151518' },
  { id: 'sage', name: 'Forest Sage', swatch: '#0f766e', lightCanvas: '#e5efe9', lightSurface: '#f5fbf7', darkCanvas: '#081310', darkSurface: '#10221d' },
  { id: 'copper', name: 'Amber Copper', swatch: '#b45309', lightCanvas: '#f4ebe0', lightSurface: '#fdf8f2', darkCanvas: '#140d07', darkSurface: '#21160d' },
  { id: 'nordic', name: 'Nordic Frost', swatch: '#0369a1', lightCanvas: '#e1eff8', lightSurface: '#f3f9fd', darkCanvas: '#06131d', darkSurface: '#0d2233' },
];

const WIDGET_LABELS: Record<WidgetConfig['id'], string> = {
  disk: 'Reclaimable Disk Space',
  scan: 'Removable Drivers & Presets',
  restore: 'System Restore Points',
  schedule: 'Scheduled Maintenance',
  optimization: 'Memory Headroom',
  alerts: 'Unread Alerts',
};

export function SettingsView({
  settings,
  user,
  onUpdateSettings,
  onTestVoice,
  onRequestBrowserNotifications,
  onSignIn,
  onSignOut,
  onSyncNow,
}: SettingsViewProps) {
  const lang = settings.language;

  const moveWidget = (id: WidgetConfig['id'], dir: -1 | 1) => {
    const sorted = [...settings.widgets].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((w) => w.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[target];
    sorted[target] = temp;
    onUpdateSettings({
      widgets: sorted.map((w, i) => ({ ...w, order: i })),
    });
  };

  const toggleWidget = (id: WidgetConfig['id']) => {
    onUpdateSettings({
      widgets: settings.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)),
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t(lang, 'nav_settings')}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Configure world languages, themes, voice reminders, cloud sync, removable auto-backup, and dashboard widgets.
        </p>
      </div>

      {/* Language & Region */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t(lang, 'language')}
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {LANGUAGES.map((item) => {
            const active = settings.language === item.code;
            return (
              <button
                key={item.code}
                onClick={() => onUpdateSettings({ language: item.code as LanguageCode })}
                className={`px-3 py-2 rounded-lg text-start border transition-colors ${
                  active
                    ? 'bg-accent-soft border-transparent font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="text-sm truncate">{item.nativeLabel}</div>
                <div className="text-[11px] opacity-75 truncate">{item.label}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Appearance & Themes */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t(lang, 'appearance')}
        </h3>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {settings.darkMode ? t(lang, 'darkMode') : t(lang, 'lightMode')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Switch between crisp daylight and low-glare dark surfaces.
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              onClick={() => onUpdateSettings({ darkMode: false })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                !settings.darkMode
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              onClick={() => onUpdateSettings({ darkMode: true })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                settings.darkMode
                  ? 'bg-slate-900 text-slate-100 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {t(lang, 'themePalette')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {THEMES.map((theme) => {
              const active = settings.theme === theme.id;
              const canvasColor = settings.darkMode ? theme.darkCanvas : theme.lightCanvas;
              const surfaceColor = settings.darkMode ? theme.darkSurface : theme.lightSurface;
              return (
                <button
                  key={theme.id}
                  onClick={() => onUpdateSettings({ theme: theme.id })}
                  className={`p-2.5 rounded-xl border text-start transition-all ${
                    active
                      ? 'border-accent bg-accent-soft scale-[1.01]'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div
                    className="h-14 rounded-lg mb-2.5 overflow-hidden flex border border-black/10 dark:border-white/10 shadow-sm"
                    style={{ backgroundColor: canvasColor }}
                    aria-hidden="true"
                  >
                    <div
                      className="w-1/4 h-full border-e border-black/10 dark:border-white/10 flex flex-col gap-1 p-1.5"
                      style={{ backgroundColor: surfaceColor }}
                    >
                      <div className="h-1.5 w-full rounded-full opacity-75" style={{ backgroundColor: theme.swatch }} />
                      <div className="h-1 w-3/4 rounded-full bg-current opacity-20" />
                      <div className="h-1 w-2/3 rounded-full bg-current opacity-15" />
                    </div>
                    <div className="flex-1 flex flex-col">
                      <div
                        className="h-3.5 border-b border-black/10 dark:border-white/10 flex items-center justify-end px-1.5"
                        style={{ backgroundColor: surfaceColor }}
                      >
                        <div className="h-1.5 w-4 rounded-full" style={{ backgroundColor: theme.swatch }} />
                      </div>
                      <div className="flex-1 p-1.5 flex flex-col gap-1">
                        <div
                          className="flex-1 rounded border border-black/5 dark:border-white/10"
                          style={{ backgroundColor: surfaceColor }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {theme.name}
                    </span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: theme.swatch }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Auto-Backup & Cloud Sync */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t(lang, 'autoBackupSection')} & {t(lang, 'cloudSyncSection')}
        </h3>

        <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t(lang, 'autoBackupToggle')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Toggle off anytime to remove automatic backup behavior completely.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.autoBackupEnabled}
            onChange={(e) => onUpdateSettings({ autoBackupEnabled: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-2 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t(lang, 'autoRestoreToggle')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Saves a local recovery checkpoint before permanently uninstalling drivers.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.autoRestoreBeforeDelete}
            onChange={(e) => onUpdateSettings({ autoRestoreBeforeDelete: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-2 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t(lang, 'enableOfflineMode')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Work strictly offline with local storage only and pause cloud uploads.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.offlineMode}
            onChange={(e) => onUpdateSettings({ offlineMode: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            {user && !settings.offlineMode ? (
              <Cloud className="w-4 h-4 text-accent" />
            ) : (
              <CloudOff className="w-4 h-4 text-slate-400" />
            )}
            <span>
              {user ? `Signed in: ${user.email}` : 'Not connected to cloud backup yet'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <button
                  onClick={onSyncNow}
                  disabled={settings.offlineMode}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold btn-accent disabled:opacity-45"
                >
                  {t(lang, 'syncNow')}
                </button>
                <button
                  onClick={onSignOut}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t(lang, 'signOut')}
                </button>
              </>
            ) : (
              <button
                onClick={onSignIn}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold btn-accent"
              >
                {t(lang, 'signInGoogle')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Voice Reminders & Notifications */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t(lang, 'voiceSection')}
          </h3>
          <button
            onClick={onTestVoice}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Volume2 className="w-3.5 h-3.5" />
            {t(lang, 'testVoice')}
          </button>
        </div>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <span className="text-sm text-slate-700 dark:text-slate-300">{t(lang, 'enableVoice')}</span>
          <input
            type="checkbox"
            checked={settings.voiceRemindersEnabled}
            onChange={(e) => onUpdateSettings({ voiceRemindersEnabled: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
        </label>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t(lang, 'voiceRate')} ({settings.voiceRate.toFixed(1)}x)
          </span>
          <input
            type="range"
            min="0.7"
            max="1.5"
            step="0.1"
            value={settings.voiceRate}
            onChange={(e) => onUpdateSettings({ voiceRate: Number(e.target.value) })}
            className="w-40"
          />
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-slate-700 dark:text-slate-300">
            {t(lang, 'browserAlerts')}
          </span>
          <button
            onClick={onRequestBrowserNotifications}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {settings.browserNotificationsEnabled ? 'Enabled' : 'Request Permission'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
          {(
            [
              ['notifyCritical', 'Critical warnings'],
              ['notifyUpdates', 'Driver updates'],
              ['notifyScheduler', 'Scheduled scans'],
              ['notifyBackup', 'Backup status'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={(e) => onUpdateSettings({ [key]: e.target.checked })}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Customizable Dashboard Widgets */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t(lang, 'widgetSection')}
        </h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {[...settings.widgets]
            .sort((a, b) => a.order - b.order)
            .map((w, idx, arr) => (
              <div key={w.id} className="py-2.5 flex items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={w.visible}
                    onChange={() => toggleWidget(w.id)}
                    className="rounded border-slate-300 dark:border-slate-600"
                  />
                  <span>{WIDGET_LABELS[w.id]}</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => moveWidget(w.id, -1)}
                    disabled={idx === 0}
                    aria-label="Move widget up"
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => moveWidget(w.id, 1)}
                    disabled={idx === arr.length - 1}
                    aria-label="Move widget down"
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}
