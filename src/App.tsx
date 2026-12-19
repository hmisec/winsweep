import { useState, useEffect, useMemo, useCallback } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  syncWorkspaceProfile,
  fetchWorkspaceProfile,
  saveCloudBackupSnapshot,
  listCloudBackups,
  deleteCloudBackup,
  type CloudBackupRecord,
} from './lib/cloudSync';
import type {
  AppSettings,
  DriverItem,
  DriverUpdateItem,
  UpdateHistoryEntry,
  JunkCategory,
  OptimizationItem,
  RestorePoint,
  ScheduleTask,
  ActivityLog,
  AppNotification,
  NavTab,
  SelectionPreset,
  AIRecommendation,
  LanguageCode,
  ThemePreset,
} from './types/app';
import {
  DEFAULT_SETTINGS,
  INITIAL_DRIVERS,
  INITIAL_UPDATES,
  INITIAL_UPDATE_HISTORY,
  INITIAL_JUNK,
  INITIAL_OPTIMIZATIONS,
  INITIAL_RESTORE_POINTS,
  INITIAL_SCHEDULES,
  INITIAL_LOGS,
  INITIAL_NOTIFICATIONS,
} from './data/seedData';
import { t, getLanguageMeta } from './data/i18n';
import { parsePnputilOutput } from './data/cppEngine';
import { speakReminder, formatMB, formatDateTime } from './utils/speech';
import { downloadTextFile } from './utils/export';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ConfirmModal } from './components/ConfirmModal';
import { WidgetOverlay } from './components/WidgetOverlay';
import { DashboardView } from './components/views/DashboardView';
import { DriversView } from './components/views/DriversView';
import { UpdatesView } from './components/views/UpdatesView';
import { CleanupView } from './components/views/CleanupView';
import { BackupView } from './components/views/BackupView';
import { ReportsView } from './components/views/ReportsView';
import { SchedulerView } from './components/views/SchedulerView';
import { CppEngineView } from './components/views/CppEngineView';
import { LogsView } from './components/views/LogsView';
import { SettingsView } from './components/views/SettingsView';

const STORAGE_KEY = 'winsweep_studio_state_v1';

interface PersistedState {
  settings: AppSettings;
  drivers: DriverItem[];
  updates: DriverUpdateItem[];
  updateHistory: UpdateHistoryEntry[];
  junkItems: JunkCategory[];
  optimizations: OptimizationItem[];
  restorePoints: RestorePoint[];
  schedules: ScheduleTask[];
  logs: ActivityLog[];
  notifications: AppNotification[];
  lastScanAt: string;
  scanCount: number;
  totalReclaimedMB: number;
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        drivers: parsed.drivers ?? INITIAL_DRIVERS,
        updates: parsed.updates ?? INITIAL_UPDATES,
        updateHistory: parsed.updateHistory ?? INITIAL_UPDATE_HISTORY,
        junkItems: parsed.junkItems ?? INITIAL_JUNK,
        optimizations: parsed.optimizations ?? INITIAL_OPTIMIZATIONS,
        restorePoints: parsed.restorePoints ?? INITIAL_RESTORE_POINTS,
        schedules: parsed.schedules ?? INITIAL_SCHEDULES,
        logs: parsed.logs ?? INITIAL_LOGS,
        notifications: parsed.notifications ?? INITIAL_NOTIFICATIONS,
        lastScanAt: parsed.lastScanAt ?? new Date().toISOString(),
        scanCount: parsed.scanCount ?? 1,
        totalReclaimedMB: parsed.totalReclaimedMB ?? 0,
      };
    }
  } catch {
    // Corrupted local storage falls back cleanly to initial state
  }
  return {
    settings: DEFAULT_SETTINGS,
    drivers: INITIAL_DRIVERS,
    updates: INITIAL_UPDATES,
    updateHistory: INITIAL_UPDATE_HISTORY,
    junkItems: INITIAL_JUNK,
    optimizations: INITIAL_OPTIMIZATIONS,
    restorePoints: INITIAL_RESTORE_POINTS,
    schedules: INITIAL_SCHEDULES,
    logs: INITIAL_LOGS,
    notifications: INITIAL_NOTIFICATIONS,
    lastScanAt: new Date().toISOString(),
    scanCount: 1,
    totalReclaimedMB: 0,
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string[];
  severity: 'normal' | 'warning' | 'critical';
  requireAcknowledge?: boolean;
  confirmLabel: string;
  action: () => void;
}

function WinSweepApp() {
  const initial = useMemo(() => loadState(), []);
  const [settings, setSettings] = useState<AppSettings>(initial.settings);
  const [drivers, setDrivers] = useState<DriverItem[]>(initial.drivers);
  const [updates, setUpdates] = useState<DriverUpdateItem[]>(initial.updates);
  const [updateHistory, setUpdateHistory] = useState<UpdateHistoryEntry[]>(initial.updateHistory);
  const [junkItems, setJunkItems] = useState<JunkCategory[]>(initial.junkItems);
  const [optimizations, setOptimizations] = useState<OptimizationItem[]>(initial.optimizations);
  const [restorePoints, setRestorePoints] = useState<RestorePoint[]>(initial.restorePoints);
  const [schedules, setSchedules] = useState<ScheduleTask[]>(initial.schedules);
  const [logs, setLogs] = useState<ActivityLog[]>(initial.logs);
  const [notifications, setNotifications] = useState<AppNotification[]>(initial.notifications);
  const [lastScanAt, setLastScanAt] = useState<string>(initial.lastScanAt);
  const [scanCount, setScanCount] = useState<number>(initial.scanCount);
  const [totalReclaimedMB, setTotalReclaimedMB] = useState<number>(initial.totalReclaimedMB);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedDriverIds, setSelectedDriverIds] = useState<string[]>(() =>
    initial.drivers.filter((d) => !d.removed && d.status === 'orphaned' && d.risk === 'low').map((d) => d.id)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' } | null>(null);

  const [aiRecommendation, setAiRecommendation] = useState<AIRecommendation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupRecord[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);

  const showToast = useCallback((message: string, type: 'info' | 'success' | 'warning' = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const addLog = useCallback(
    (category: ActivityLog['category'], severity: ActivityLog['severity'], title: string, detail: string) => {
      const entry: ActivityLog = {
        id: uid('log'),
        timestamp: new Date().toISOString(),
        category,
        severity,
        title,
        detail,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 200));
    },
    []
  );

  const pushNotification = useCallback(
    (category: AppNotification['category'], title: string, message: string, actionTab?: NavTab) => {
      const shouldNotify =
        (category === 'critical' && settings.notifyCritical) ||
        (category === 'update' && settings.notifyUpdates) ||
        (category === 'scheduler' && settings.notifyScheduler) ||
        (category === 'backup' && settings.notifyBackup) ||
        category === 'system';

      if (!shouldNotify) return;

      const notif: AppNotification = {
        id: uid('notif'),
        timestamp: new Date().toISOString(),
        category,
        title,
        message,
        read: false,
        actionTab,
      };
      setNotifications((prev) => [notif, ...prev].slice(0, 50));

      if (settings.voiceRemindersEnabled) {
        speakReminder(`${title}. ${message}`, settings.language, settings.voiceRate);
      }

      if (
        settings.browserNotificationsEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(title, { body: message });
        } catch {
          // Ignore sandboxed notification restrictions
        }
      }
    },
    [settings]
  );

  // Persist locally for offline-first support
  useEffect(() => {
    try {
      const payload: PersistedState = {
        settings,
        drivers,
        updates,
        updateHistory,
        junkItems,
        optimizations,
        restorePoints,
        schedules,
        logs,
        notifications,
        lastScanAt,
        scanCount,
        totalReclaimedMB,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota issues in restricted browsers
    }
  }, [
    settings,
    drivers,
    updates,
    updateHistory,
    junkItems,
    optimizations,
    restorePoints,
    schedules,
    logs,
    notifications,
    lastScanAt,
    scanCount,
    totalReclaimedMB,
  ]);

  // Apply theme, dark mode, language direction
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('dark', settings.darkMode);
    html.setAttribute('data-theme', settings.theme);
    const meta = getLanguageMeta(settings.language);
    html.setAttribute('lang', meta.code);
    html.setAttribute('dir', meta.dir ?? 'ltr');
  }, [settings.darkMode, settings.theme, settings.language]);

  // Firebase connection test + auth listener
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const backups = await listCloudBackups();
          setCloudBackups(backups);
        } catch {
          // Cloud list may wait until user enables sync or rules finish deploying
        }
      } else {
        setCloudBackups([]);
      }
    });
    return unsub;
  }, []);

  const updateSettings = (partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    if (partial.language) {
      addLog('system', 'info', 'Language changed', `Interface switched to ${partial.language.toUpperCase()}.`);
    }
    if (partial.theme) {
      addLog('system', 'info', 'Theme updated', `Color theme changed to ${partial.theme}.`);
    }
  };

  const liveDrivers = useMemo(() => drivers.filter((d) => !d.removed), [drivers]);
  const removableDrivers = useMemo(() => liveDrivers.filter((d) => d.risk !== 'high'), [liveDrivers]);
  const lockedDrivers = useMemo(() => liveDrivers.filter((d) => d.locked && d.risk !== 'high'), [liveDrivers]);
  const reclaimableDriverMB = useMemo(
    () => liveDrivers.filter((d) => d.status !== 'active').reduce((s, d) => s + d.sizeMB, 0),
    [liveDrivers]
  );
  const reclaimableJunkMB = useMemo(
    () => junkItems.filter((j) => !j.cleaned).reduce((s, j) => s + j.sizeMB, 0),
    [junkItems]
  );
  const memorySavableMB = useMemo(
    () => optimizations.filter((o) => !o.enabled).reduce((s, o) => s + o.memorySavedMB, 0),
    [optimizations]
  );
  const pendingSchedules = useMemo(() => schedules.filter((s) => s.pendingApproval && s.enabled), [schedules]);
  const unreadNotifications = useMemo(() => notifications.filter((n) => !n.read), [notifications]);
  const pendingUpdatesCount = useMemo(
    () => updates.filter((u) => u.status === 'available' || u.status === 'missing').length,
    [updates]
  );

  const createRestorePointInternal = (label: string, type: RestorePoint['type']) => {
    const rp: RestorePoint = {
      id: uid('rp'),
      label,
      type,
      createdAt: new Date().toISOString(),
      sizeMB: Math.round(1450 + liveDrivers.length * 32),
      driverCount: liveDrivers.length,
      windowsBuild: 'Windows 11 24H2 (26100.2605)',
      source: 'local',
    };
    setRestorePoints((prev) => [rp, ...prev]);
    addLog('backup', 'success', 'Restore point created', `${label} (${formatMB(rp.sizeMB)}).`);
    pushNotification('backup', 'Restore point created', label, 'backups');
    return rp;
  };

  const handleRunScan = () => {
    setIsScanning(true);
    setTimeout(() => {
      const now = new Date().toISOString();
      setLastScanAt(now);
      setScanCount((c) => c + 1);
      setIsScanning(false);
      addLog(
        'scan',
        'success',
        'DriverStore scan completed',
        `Found ${removableDrivers.length} removable packages (${lockedDrivers.length} locked) and ${formatMB(reclaimableJunkMB)} of junk files.`
      );
      showToast(`Scan finished: ${removableDrivers.length} removable driver(s) detected.`, 'success');
      if (settings.voiceRemindersEnabled) {
        speakReminder(
          `Scan complete. ${removableDrivers.length} removable drivers found.`,
          settings.language,
          settings.voiceRate
        );
      }
    }, 650);
  };

  const handleApplyPreset = (preset: SelectionPreset) => {
    let ids: string[] = [];
    if (preset === 'minimum') {
      ids = liveDrivers
        .filter((d) => d.status === 'orphaned' && d.risk === 'low' && !d.locked)
        .map((d) => d.id);
    } else if (preset === 'recommended') {
      ids = liveDrivers
        .filter((d) => (d.status === 'orphaned' || d.status === 'superseded') && d.risk === 'low')
        .map((d) => d.id);
    } else {
      ids = liveDrivers
        .filter((d) => d.status !== 'active' && d.risk !== 'high')
        .map((d) => d.id);
    }
    setSelectedDriverIds(ids);
    showToast(`Applied ${preset} preset (${ids.length} selected).`, 'info');
  };

  const handleToggleSelectDriver = (id: string) => {
    setSelectedDriverIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRequestRemoveDrivers = (ids: string[]) => {
    const targets = liveDrivers.filter((d) => ids.includes(d.id) && d.risk !== 'high');
    if (targets.length === 0) return;
    const hasLocked = targets.some((d) => d.locked);
    const totalMB = targets.reduce((s, d) => s + d.sizeMB, 0);

    setConfirmState({
      title: hasLocked ? t(settings.language, 'criticalWarningTitle') : 'Confirm Driver Removal',
      description: `Remove ${targets.length} driver package(s) (${formatMB(totalMB)}) along with all leftover DriverStore files and registry keys.${
        settings.autoBackupEnabled && settings.autoRestoreBeforeDelete
          ? ' An automatic recovery point will be created first.'
          : ''
      }`,
      details: targets.map((d) => `${d.infName} · ${d.originalName} (${d.provider}) ${d.locked ? '[LOCKED]' : ''}`),
      severity: hasLocked ? 'critical' : 'warning',
      requireAcknowledge: hasLocked,
      confirmLabel: `Remove ${targets.length} Package(s)`,
      action: () => {
        if (settings.autoBackupEnabled && settings.autoRestoreBeforeDelete) {
          createRestorePointInternal(
            `Pre-Removal Backup (${targets.length} driver${targets.length > 1 ? 's' : ''})`,
            'pre_removal'
          );
        }
        const removedSet = new Set(targets.map((d) => d.id));
        const now = new Date().toISOString();
        setDrivers((prev) =>
          prev.map((d) => (removedSet.has(d.id) ? { ...d, removed: true, removedAt: now } : d))
        );
        setSelectedDriverIds((prev) => prev.filter((id) => !removedSet.has(id)));
        setTotalReclaimedMB((m) => m + totalMB);
        addLog(
          'removal',
          hasLocked ? 'warning' : 'success',
          `Removed ${targets.length} driver package(s)`,
          `Cleaned ${targets.map((d) => d.infName).join(', ')} and reclaimed ${formatMB(totalMB)}.`
        );
        pushNotification(
          hasLocked ? 'critical' : 'system',
          `Removed ${targets.length} driver package(s)`,
          `Reclaimed ${formatMB(totalMB)}. Export the .ps1 script or C++ engine to apply on Windows 11.`,
          'drivers'
        );
        showToast(`Removed ${targets.length} driver(s) · Reclaimed ${formatMB(totalMB)}.`, 'success');
        setConfirmState(null);
      },
    });
  };

  const handleImportPnputil = (rawText: string) => {
    const imported = parsePnputilOutput(rawText);
    if (imported.length === 0) {
      showToast('No valid pnputil oemXX.inf entries found in file.', 'warning');
      return;
    }
    setDrivers(imported);
    setSelectedDriverIds([]);
    addLog(
      'scan',
      'success',
      'Imported real Windows 11 pnputil export',
      `Loaded ${imported.length} driver packages from uploaded file.`
    );
    showToast(`Imported ${imported.length} real driver packages from your PC.`, 'success');
  };

  const handleInstallUpdate = (updateId: string) => {
    const target = updates.find((u) => u.id === updateId);
    if (!target) return;
    setConfirmState({
      title: 'Confirm Driver Update',
      description: `Install ${target.deviceName} version ${target.availableVersion} (${formatMB(target.sizeMB)})? Current version ${target.currentVersion} will be saved for rollback.`,
      severity: 'normal',
      confirmLabel: t(settings.language, 'installUpdate'),
      action: () => {
        const now = new Date().toISOString();
        setUpdates((prev) =>
          prev.map((u) =>
            u.id === updateId ? { ...u, status: 'installed', previousVersion: u.currentVersion, currentVersion: u.availableVersion, installedAt: now } : u
          )
        );
        setUpdateHistory((prev) => [
          {
            id: uid('hist'),
            driverName: target.deviceName,
            provider: target.provider,
            fromVersion: target.currentVersion,
            toVersion: target.availableVersion,
            action: target.status === 'missing' ? 'installed' : 'updated',
            timestamp: now,
            canRollback: target.status !== 'missing',
          },
          ...prev,
        ]);
        addLog('update', 'success', `Updated ${target.deviceName}`, `${target.currentVersion} → ${target.availableVersion}.`);
        showToast(`Installed ${target.deviceName} v${target.availableVersion}.`, 'success');
        setConfirmState(null);
      },
    });
  };

  const handleRollbackUpdate = (historyId: string) => {
    const entry = updateHistory.find((h) => h.id === historyId);
    if (!entry) return;
    setConfirmState({
      title: 'Confirm Driver Rollback',
      description: `Roll back ${entry.driverName} from ${entry.toVersion} back to ${entry.fromVersion}?`,
      severity: 'warning',
      confirmLabel: t(settings.language, 'rollback'),
      action: () => {
        const now = new Date().toISOString();
        setUpdateHistory((prev) => [
          {
            id: uid('hist'),
            driverName: entry.driverName,
            provider: entry.provider,
            fromVersion: entry.toVersion,
            toVersion: entry.fromVersion,
            action: 'rolled_back',
            timestamp: now,
            canRollback: false,
          },
          ...prev.map((h) => (h.id === historyId ? { ...h, canRollback: false } : h)),
        ]);
        addLog('update', 'warning', `Rolled back ${entry.driverName}`, `Reverted ${entry.toVersion} → ${entry.fromVersion}.`);
        showToast(`Rolled back ${entry.driverName} to ${entry.fromVersion}.`, 'info');
        setConfirmState(null);
      },
    });
  };

  const handleRequestCleanJunk = () => {
    const selected = junkItems.filter((j) => j.selected && !j.cleaned);
    if (selected.length === 0) return;
    const totalMB = selected.reduce((s, j) => s + j.sizeMB, 0);
    const hasMedium = selected.some((j) => j.risk === 'medium');

    setConfirmState({
      title: 'Confirm Junk File Cleanup',
      description: `Permanently clear ${selected.length} selected category(ies) totaling ${formatMB(totalMB)}. This action will be recorded in Activity Log.`,
      details: selected.map((j) => `${j.name} (${formatMB(j.sizeMB)}) · ${j.path}`),
      severity: hasMedium ? 'warning' : 'normal',
      requireAcknowledge: hasMedium,
      confirmLabel: t(settings.language, 'cleanSelected'),
      action: () => {
        const now = new Date().toISOString();
        setJunkItems((prev) =>
          prev.map((j) => (j.selected && !j.cleaned ? { ...j, cleaned: true, selected: false, lastCleaned: now } : j))
        );
        setTotalReclaimedMB((m) => m + totalMB);
        addLog('cleanup', 'success', 'Junk cleanup completed', `Cleared ${selected.length} categories, reclaimed ${formatMB(totalMB)}.`);
        showToast(`Cleaned ${formatMB(totalMB)} of temporary files.`, 'success');
        setConfirmState(null);
      },
    });
  };

  const handleApproveSchedule = (taskId: string) => {
    const task = schedules.find((s) => s.id === taskId);
    if (!task) return;
    const now = new Date().toISOString();
    const nextDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    setSchedules((prev) =>
      prev.map((s) => (s.id === taskId ? { ...s, pendingApproval: false, lastRun: now, nextRun: nextDate } : s))
    );
    setLastScanAt(now);
    setScanCount((c) => c + 1);
    addLog('scheduler', 'success', `Approved & ran: ${task.title}`, 'Executed following explicit user confirmation.');
    showToast(`Executed "${task.title}".`, 'success');
  };

  const handleDismissSchedule = (taskId: string) => {
    setSchedules((prev) => prev.map((s) => (s.id === taskId ? { ...s, pendingApproval: false } : s)));
    addLog('scheduler', 'info', 'Scheduled task postponed', 'User skipped pending approval prompt.');
  };

  const handleRunAiRecommend = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drivers: liveDrivers,
          junkTotalMB: reclaimableJunkMB,
          language: settings.language,
          focus: 'windows11_driver_cleanup',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI recommendation failed.');
      setAiRecommendation({ ...data, generatedAt: new Date().toISOString() });
      addLog('ai', 'success', 'AI recommendations generated', `Verdict: ${String(data.safetyVerdict).toUpperCase()}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate AI recommendations.';
      setAiError(message);
      addLog('ai', 'warning', 'AI recommendation error', message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportBackup = () => {
    const json = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        settings,
        restorePoints,
        schedules,
        updateHistory,
        logs,
        totalReclaimedMB,
      },
      null,
      2
    );
    downloadTextFile('winsweep-backup.json', json, 'application/json;charset=utf-8');
    addLog('backup', 'success', 'Local backup exported', 'Saved winsweep-backup.json.');
  };

  const handleImportBackup = (rawJson: string) => {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed.settings) setSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
      if (Array.isArray(parsed.restorePoints)) setRestorePoints(parsed.restorePoints);
      if (Array.isArray(parsed.schedules)) setSchedules(parsed.schedules);
      if (Array.isArray(parsed.updateHistory)) setUpdateHistory(parsed.updateHistory);
      if (Array.isArray(parsed.logs)) setLogs(parsed.logs);
      addLog('backup', 'success', 'Local backup imported', 'Restored settings, schedules, and history.');
      showToast('Backup imported successfully.', 'success');
    } catch {
      showToast('Invalid JSON backup file.', 'warning');
    }
  };

  const handleSignIn = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setSettings((prev) => ({ ...prev, cloudSyncEnabled: true, offlineMode: false }));
      addLog('sync', 'success', 'Connected cloud sync account', `Signed in as ${cred.user.email}.`);
      const remote = await fetchWorkspaceProfile();
      if (remote && remote.language && remote.theme) {
        showToast('Signed in and connected to cloud workspace.', 'success');
      } else {
        showToast('Signed in. Ready to sync backups.', 'success');
      }
      const backups = await listCloudBackups();
      setCloudBackups(backups);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      showToast(msg, 'warning');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSettings((prev) => ({ ...prev, cloudSyncEnabled: false }));
    addLog('sync', 'info', 'Disconnected cloud sync', 'Returned to local offline storage.');
    showToast('Signed out of cloud sync.', 'info');
  };

  const handleSyncNow = async () => {
    if (!auth.currentUser || settings.offlineMode) return;
    setCloudBusy(true);
    try {
      await syncWorkspaceProfile(settings, {
        totalReclaimedMB,
        removedDriverCount: drivers.filter((d) => d.removed).length,
        scanCount,
        lastScanAt,
      });
      await saveCloudBackupSnapshot(`snap-${Date.now()}`, {
        label: `Cloud Snapshot · ${new Date().toLocaleDateString()}`,
        totalReclaimedMB,
        removedDriverCount: drivers.filter((d) => d.removed).length,
        restorePoints,
        schedules,
        updateHistory,
        recentLogs: logs.slice(0, 20),
      });
      const updated = await listCloudBackups();
      setCloudBackups(updated);
      addLog('sync', 'success', 'Cloud sync completed', 'Uploaded workspace settings and recovery snapshot.');
      showToast('Synced workspace snapshot to cloud.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
      showToast(msg, 'warning');
    } finally {
      setCloudBusy(false);
    }
  };

  const syncLabel = settings.offlineMode
    ? t(settings.language, 'offlineMode')
    : user && settings.cloudSyncEnabled
    ? t(settings.language, 'cloudSynced')
    : t(settings.language, 'localOnly');

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        language={settings.language}
        removableCount={removableDrivers.length}
        pendingUpdatesCount={pendingUpdatesCount}
        pendingApprovalCount={pendingSchedules.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        syncLabel={syncLabel}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          language={settings.language}
          isScanning={isScanning}
          onRunScan={handleRunScan}
          unreadCount={unreadNotifications.length}
          onToggleNotifications={() => setNotificationsOpen(true)}
          widgetDockOpen={settings.widgetDockOpen}
          onToggleWidgets={() => updateSettings({ widgetDockOpen: !settings.widgetDockOpen })}
          darkMode={settings.darkMode}
          onToggleDarkMode={() => updateSettings({ darkMode: !settings.darkMode })}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className={`flex-1 w-full max-w-[1440px] mx-auto ${settings.density === 'compact' ? 'p-4' : 'p-5 lg:p-7'}`}>
          {activeTab === 'dashboard' && (
            <DashboardView
              language={settings.language}
              widgets={settings.widgets}
              reclaimableDriverMB={reclaimableDriverMB}
              reclaimableJunkMB={reclaimableJunkMB}
              totalReclaimedMB={totalReclaimedMB}
              removableCount={removableDrivers.length}
              lockedCount={lockedDrivers.length}
              restorePoints={restorePoints}
              autoBackupEnabled={settings.autoBackupEnabled}
              pendingSchedules={pendingSchedules}
              memorySavableMB={memorySavableMB}
              unreadNotifications={unreadNotifications}
              lastScanAt={lastScanAt}
              aiRecommendation={aiRecommendation}
              aiLoading={aiLoading}
              aiError={aiError}
              onRunAiRecommend={handleRunAiRecommend}
              onApproveSchedule={handleApproveSchedule}
              onDismissSchedule={handleDismissSchedule}
              onApplyPresetAndGo={(preset) => {
                handleApplyPreset(preset);
                setActiveTab('drivers');
              }}
              onCreateRestorePoint={() => createRestorePointInternal('Manual Recovery Checkpoint', 'manual')}
              onNavigate={setActiveTab}
              onRunScan={handleRunScan}
            />
          )}

          {activeTab === 'drivers' && (
            <DriversView
              language={settings.language}
              drivers={drivers}
              selectedIds={selectedDriverIds}
              onToggleSelect={handleToggleSelectDriver}
              onApplyPreset={handleApplyPreset}
              onRequestRemove={handleRequestRemoveDrivers}
              onImportPnputil={handleImportPnputil}
              onResetSample={() => {
                setDrivers(INITIAL_DRIVERS);
                setSelectedDriverIds([]);
                showToast('Sample driver inventory restored.', 'info');
              }}
              autoRestoreBeforeDelete={settings.autoRestoreBeforeDelete}
            />
          )}

          {activeTab === 'updates' && (
            <UpdatesView
              language={settings.language}
              updates={updates}
              history={updateHistory}
              onInstallUpdate={handleInstallUpdate}
              onRollbackUpdate={handleRollbackUpdate}
            />
          )}

          {activeTab === 'cleanup' && (
            <CleanupView
              language={settings.language}
              junkItems={junkItems}
              optimizations={optimizations}
              onToggleJunk={(id) =>
                setJunkItems((prev) => prev.map((j) => (j.id === id ? { ...j, selected: !j.selected } : j)))
              }
              onRequestCleanJunk={handleRequestCleanJunk}
              onToggleOptimization={(id) => {
                setOptimizations((prev) =>
                  prev.map((o) => (o.id === id ? { ...o, enabled: !o.enabled } : o))
                );
                addLog('system', 'info', 'Updated performance rule', `Toggled optimization ${id}.`);
              }}
              onResetJunk={() => setJunkItems(INITIAL_JUNK)}
            />
          )}

          {activeTab === 'backups' && (
            <BackupView
              language={settings.language}
              settings={settings}
              restorePoints={restorePoints}
              user={user}
              cloudBackups={cloudBackups}
              cloudBusy={cloudBusy}
              onCreateRestorePoint={() => createRestorePointInternal('Manual Recovery Checkpoint', 'manual')}
              onDeleteRestorePoint={(id) => {
                setRestorePoints((prev) => prev.filter((r) => r.id !== id));
                addLog('backup', 'warning', 'Restore point deleted', `Removed snapshot ${id}.`);
              }}
              onToggleAutoBackup={() => {
                const next = !settings.autoBackupEnabled;
                updateSettings({ autoBackupEnabled: next, autoRestoreBeforeDelete: next });
                showToast(next ? 'Auto-backup enabled.' : 'Auto-backup feature removed.', 'info');
              }}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onSyncNow={handleSyncNow}
              onDeleteCloudBackup={async (id) => {
                await deleteCloudBackup(id);
                setCloudBackups((prev) => prev.filter((b) => b.id !== id));
              }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              language={settings.language}
              drivers={drivers}
              junkItems={junkItems}
              lastScanAt={lastScanAt}
              scanCount={scanCount}
              totalReclaimedMB={totalReclaimedMB}
            />
          )}

          {activeTab === 'scheduler' && (
            <SchedulerView
              language={settings.language}
              schedules={schedules}
              onToggleTask={(id) =>
                setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)))
              }
              onApproveTask={handleApproveSchedule}
              onDismissTask={handleDismissSchedule}
              onDeleteTask={(id) => setSchedules((prev) => prev.filter((s) => s.id !== id))}
              onAddTask={(task) => {
                setSchedules((prev) => [
                  {
                    ...task,
                    id: uid('sch'),
                    pendingApproval: false,
                    nextRun: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                  },
                  ...prev,
                ]);
                addLog('scheduler', 'info', 'Created schedule', `${task.title} (${task.frequency} at ${task.time}).`);
              }}
              onTestVoice={() => {
                const ok = speakReminder(
                  settings.language === 'tr'
                    ? 'WinSweep sesli hatırlatıcı aktif. Günlük sürücü taramanız onayınızı bekliyor.'
                    : 'WinSweep voice reminder active. Your daily driver scan is awaiting approval.',
                  settings.language,
                  settings.voiceRate
                );
                if (!ok) showToast('Speech synthesis is unavailable in this browser.', 'warning');
              }}
            />
          )}

          {activeTab === 'engine' && (
            <CppEngineView
              language={settings.language}
              drivers={drivers}
              autoRestoreBeforeDelete={settings.autoRestoreBeforeDelete}
            />
          )}

          {activeTab === 'logs' && (
            <LogsView
              language={settings.language}
              logs={logs}
              onClearLogs={() => setLogs([])}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              user={user}
              onUpdateSettings={updateSettings}
              onTestVoice={() => {
                const ok = speakReminder(
                  settings.language === 'tr'
                    ? 'WinSweep sesli bildirim testi başarılı.'
                    : 'WinSweep voice notification test succeeded.',
                  settings.language,
                  settings.voiceRate
                );
                if (!ok) showToast('Speech synthesis is unavailable in this browser.', 'warning');
              }}
              onRequestBrowserNotifications={async () => {
                if (typeof Notification === 'undefined') {
                  showToast('Browser notifications unavailable.', 'warning');
                  return;
                }
                const res = await Notification.requestPermission();
                updateSettings({ browserNotificationsEnabled: res === 'granted' });
                showToast(`Notification permission: ${res}`, 'info');
              }}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onSyncNow={handleSyncNow}
            />
          )}
        </main>
      </div>

      {/* Floating Quick-Access Widget Dock */}
      <WidgetOverlay
        open={settings.widgetDockOpen}
        onClose={() => updateSettings({ widgetDockOpen: false })}
        language={settings.language}
        reclaimableMB={reclaimableDriverMB + reclaimableJunkMB}
        removableCount={removableDrivers.length}
        lockedCount={lockedDrivers.length}
        restorePointCount={restorePoints.length}
        pendingApprovalCount={pendingSchedules.length}
        onRunScan={handleRunScan}
        onCreateRestorePoint={() => createRestorePointInternal('Quick Widget Snapshot', 'manual')}
        onNavigate={(tab) => setActiveTab(tab)}
      />

      {/* Notifications Drawer */}
      {notificationsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50">
          <div className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t(settings.language, 'notifications')}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  {t(settings.language, 'markAllRead')}
                </button>
                <button
                  onClick={() => setNotificationsOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  {t(settings.language, 'noNotifications')}
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => {
                      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                      if (n.actionTab) {
                        setActiveTab(n.actionTab);
                        setNotificationsOpen(false);
                      }
                    }}
                    className={`w-full text-start px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      !n.read ? 'bg-slate-50/80 dark:bg-slate-800/25' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span
                        className={`font-semibold uppercase ${
                          n.category === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : n.category === 'scheduler'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {n.category}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(n.timestamp)}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        severity={confirmState?.severity}
        requireAcknowledge={confirmState?.requireAcknowledge}
        acknowledgeLabel={t(settings.language, 'criticalAcknowledge')}
        confirmLabel={confirmState?.confirmLabel ?? t(settings.language, 'confirm')}
        cancelLabel={t(settings.language, 'cancel')}
        onConfirm={() => confirmState?.action()}
        onCancel={() => setConfirmState(null)}
      />

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-5 start-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100 max-w-[90vw]">
          {toast.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span className="truncate">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WinSweepApp />
    </ErrorBoundary>
  );
}
