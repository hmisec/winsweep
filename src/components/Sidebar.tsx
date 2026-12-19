import {
  LayoutDashboard,
  Cpu,
  ArrowDownToLine,
  Trash2,
  ShieldCheck,
  FileBarChart2,
  CalendarClock,
  FileKey2,
  ScrollText,
  Settings,
  X,
} from 'lucide-react';
import type { NavTab, LanguageCode } from '../types/app';
import { t } from '../data/i18n';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  language: LanguageCode;
  removableCount: number;
  registryCount?: number;
  pendingUpdatesCount: number;
  pendingApprovalCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  syncLabel: string;
}

const NAV_ITEMS: { id: NavTab; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'drivers', icon: Cpu },
  { id: 'registry', icon: FileKey2 },
  { id: 'updates', icon: ArrowDownToLine },
  { id: 'cleanup', icon: Trash2 },
  { id: 'backups', icon: ShieldCheck },
  { id: 'reports', icon: FileBarChart2 },
  { id: 'scheduler', icon: CalendarClock },
  { id: 'logs', icon: ScrollText },
  { id: 'settings', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  language,
  removableCount,
  registryCount = 0,
  pendingUpdatesCount,
  pendingApprovalCount,
  mobileOpen,
  onCloseMobile,
  syncLabel,
}: SidebarProps) {
  const getCount = (id: NavTab): number => {
    if (id === 'drivers') return removableCount;
    if (id === 'registry') return registryCount;
    if (id === 'updates') return pendingUpdatesCount;
    if (id === 'scheduler') return pendingApprovalCount;
    return 0;
  };

  const navContent = (
    <div className="flex flex-col h-full theme-sidebar-surface border-e border-slate-200 dark:border-slate-800 transition-colors duration-150">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg btn-accent flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
            {t(language, 'appName')}
          </span>
        </div>
        <button
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const count = getCount(item.id);
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ring-accent ${
                active
                  ? 'bg-accent-soft'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(language, `nav_${item.id}`)}</span>
              </span>
              {count > 0 && (
                <span
                  className={`text-xs tabular-nums ${
                    active ? 'font-semibold' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate">{syncLabel}</span>
          <span className="tabular-nums text-slate-400 dark:text-slate-500">Win 11</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">{navContent}</aside>
        </div>
      )}
    </>
  );
}
