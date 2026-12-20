import { useState } from 'react';
import { ArrowUp, ArrowDown, Volume2, Globe, Cloud, CloudOff, Moon, Sun, Check } from 'lucide-react';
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

type ThemeGroup = 'all' | 'classic' | 'cool' | 'warm' | 'vibrant';

const THEMES: {
  id: ThemePreset;
  name: string;
  group: Exclude<ThemeGroup, 'all'>;
  swatch: string;
  swatchEnd: string;
  lightCanvas: string;
  lightSurface: string;
  darkCanvas: string;
  darkSurface: string;
}[] = [
  { id: 'fluent', name: 'Fluent Slate', group: 'classic', swatch: '#0066cc', swatchEnd: '#2563eb', lightCanvas: '#edf2f8', lightSurface: '#ffffff', darkCanvas: '#080e18', darkSurface: '#0f1927' },
  { id: 'graphite', name: 'Graphite', group: 'classic', swatch: '#27272a', swatchEnd: '#52525b', lightCanvas: '#eaeae8', lightSurface: '#f8f8f7', darkCanvas: '#09090b', darkSurface: '#131316' },
  { id: 'sandstone', name: 'Desert Sand', group: 'classic', swatch: '#a16207', swatchEnd: '#ca8a04', lightCanvas: '#f2ede3', lightSurface: '#fcfaf5', darkCanvas: '#100e0a', darkSurface: '#1c1812' },
  { id: 'sage', name: 'Forest Sage', group: 'cool', swatch: '#0f766e', swatchEnd: '#0d9488', lightCanvas: '#e2eee7', lightSurface: '#f4fbf6', darkCanvas: '#07120f', darkSurface: '#0e201b' },
  { id: 'nordic', name: 'Nordic Frost', group: 'cool', swatch: '#0369a1', swatchEnd: '#0284c7', lightCanvas: '#dcecf7', lightSurface: '#f2f9fe', darkCanvas: '#05111b', darkSurface: '#0b2030' },
  { id: 'ocean', name: 'Deep Ocean', group: 'cool', swatch: '#0e7490', swatchEnd: '#06b6d4', lightCanvas: '#dfeff2', lightSurface: '#f2fbfd', darkCanvas: '#041216', darkSurface: '#0a1f25' },
  { id: 'copper', name: 'Amber Copper', group: 'warm', swatch: '#b45309', swatchEnd: '#d97706', lightCanvas: '#f2e7da', lightSurface: '#fef9f3', darkCanvas: '#130c06', darkSurface: '#20150c' },
  { id: 'sunset', name: 'Sunset Coral', group: 'warm', swatch: '#ea580c', swatchEnd: '#f43f5e', lightCanvas: '#f8ede6', lightSurface: '#fffaf6', darkCanvas: '#140b08', darkSurface: '#21140f' },
  { id: 'moss', name: 'Olive Moss', group: 'warm', swatch: '#4d7c0f', swatchEnd: '#65a30d', lightCanvas: '#ecefe4', lightSurface: '#f9fbf4', darkCanvas: '#0d1009', darkSurface: '#171c10' },
  { id: 'amethyst', name: 'Royal Amethyst', group: 'vibrant', swatch: '#7c3aed', swatchEnd: '#9333ea', lightCanvas: '#eee9f8', lightSurface: '#fbf9ff', darkCanvas: '#0d0817', darkSurface: '#171026' },
  { id: 'rose', name: 'Crimson Rose', group: 'vibrant', swatch: '#be123c', swatchEnd: '#e11d48', lightCanvas: '#f5eaed', lightSurface: '#fff9fa', darkCanvas: '#12080c', darkSurface: '#1e1015' },
  { id: 'cyber', name: 'Aurora Mint', group: 'vibrant', swatch: '#059669', swatchEnd: '#4f46e5', lightCanvas: '#e6eef4', lightSurface: '#f7fbfd', darkCanvas: '#060d17', darkSurface: '#0d1828' },
];

const THEME_GROUP_LABELS: Record<ThemeGroup, { en: string; tr: string }> = {
  all: { en: 'All (12)', tr: 'Tümü (12)' },
  classic: { en: 'Classic', tr: 'Klasik' },
  cool: { en: 'Cool', tr: 'Soğuk' },
  warm: { en: 'Warm', tr: 'Sıcak' },
  vibrant: { en: 'Vibrant', tr: 'Canlı' },
};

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
  const isTr = lang === 'tr';
  const [themeGroup, setThemeGroup] = useState<ThemeGroup>('all');
  const visibleThemes =
    themeGroup === 'all' ? THEMES : THEMES.filter((item) => item.group === themeGroup);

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

        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t(lang, 'themePalette')}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(Object.keys(THEME_GROUP_LABELS) as ThemeGroup[]).map((group) => {
                const selected = themeGroup === group;
                return (
                  <button
                    key={group}
                    onClick={() => setThemeGroup(group)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      selected
                        ? 'bg-accent-soft font-semibold'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isTr ? THEME_GROUP_LABELS[group].tr : THEME_GROUP_LABELS[group].en}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {visibleThemes.map((theme) => {
              const active = settings.theme === theme.id;
              const canvasColor = settings.darkMode ? theme.darkCanvas : theme.lightCanvas;
              const surfaceColor = settings.darkMode ? theme.darkSurface : theme.lightSurface;
              const gradient = `linear-gradient(135deg, ${theme.swatch} 0%, ${theme.swatchEnd} 100%)`;
              return (
                <button
                  key={theme.id}
                  onClick={() => onUpdateSettings({ theme: theme.id })}
                  className={`p-2.5 rounded-xl border text-start transition-all ${
                    active
                      ? 'border-accent bg-accent-soft ring-1 ring-inset'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div
                    className="h-14 rounded-lg mb-2.5 overflow-hidden flex border border-black/10 dark:border-white/10 shadow-sm relative"
                    style={{ backgroundColor: canvasColor }}
                    aria-hidden="true"
                  >
                    <div
                      className="w-1/4 h-full border-e border-black/10 dark:border-white/10 flex flex-col gap-1 p-1.5"
                      style={{ backgroundColor: surfaceColor }}
                    >
                      <div className="h-1.5 w-full rounded-full" style={{ backgroundImage: gradient }} />
                      <div className="h-1 w-3/4 rounded-full bg-current opacity-20" />
                      <div className="h-1 w-2/3 rounded-full bg-current opacity-15" />
                    </div>
                    <div className="flex-1 flex flex-col">
                      <div
                        className="h-3.5 border-b border-black/10 dark:border-white/10 flex items-center justify-end px-1.5"
                        style={{ backgroundColor: surfaceColor }}
                      >
                        <div className="h-1.5 w-5 rounded-full" style={{ backgroundImage: gradient }} />
                      </div>
                      <div className="flex-1 p-1.5 flex flex-col gap-1">
                        <div
                          className="flex-1 rounded border border-black/5 dark:border-white/10"
                          style={{ backgroundColor: surfaceColor }}
                        />
                      </div>
                    </div>
                    {active && (
                      <div
                        className="absolute bottom-1 end-1 w-4 h-4 rounded-full flex items-center justify-center text-white shadow-sm"
                        style={{ backgroundImage: gradient }}
                      >
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {theme.name}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-black/10 dark:border-white/15"
                      style={{ backgroundImage: gradient }}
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
