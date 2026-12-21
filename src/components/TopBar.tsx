import { Menu, Bell, LayoutGrid, RefreshCw, Sun, Moon, X } from 'lucide-react';
import type { LanguageCode, NavTab } from '../types/app';
import { t } from '../data/i18n';

interface TopBarProps {
  activeTab: NavTab;
  language: LanguageCode;
  isScanning: boolean;
  onRunScan: () => void;
  onCancelScan?: () => void;
  unreadCount: number;
  onToggleNotifications: () => void;
  widgetDockOpen: boolean;
  onToggleWidgets: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  activeTab,
  language,
  isScanning,
  onRunScan,
  onCancelScan,
  unreadCount,
  onToggleNotifications,
  widgetDockOpen,
  onToggleWidgets,
  darkMode,
  onToggleDarkMode,
  onOpenMobileMenu,
}: TopBarProps) {
  const isTr = language === 'tr';
  return (
    <header className="h-16 sticky top-0 z-30 theme-topbar-surface backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 transition-colors duration-150">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
            {t(language, 'appName')}
          </span>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
          <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            {t(language, `nav_${activeTab}`)}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onToggleWidgets}
          title={t(language, 'quickWidgets')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ring-accent ${
            widgetDockOpen
              ? 'bg-accent-soft border-transparent'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t(language, 'quickWidgets')}</span>
        </button>

        <button
          onClick={onToggleDarkMode}
          aria-label={darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}
          title={darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 ring-accent"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          onClick={onToggleNotifications}
          aria-label={t(language, 'notifications')}
          className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 ring-accent"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {isScanning && onCancelScan && (
          <button
            onClick={onCancelScan}
            aria-label={isTr ? 'Taramayı iptal et' : 'Cancel scan'}
            title={isTr ? 'Taramayı iptal et' : 'Cancel scan'}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isTr ? 'İptal' : 'Cancel'}</span>
          </button>
        )}

        <button
          onClick={onRunScan}
          disabled={isScanning}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold btn-accent transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 ring-accent"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
          <span>{isScanning ? t(language, 'scanning') : t(language, 'scanNow')}</span>
        </button>
      </div>
    </header>
  );
}
