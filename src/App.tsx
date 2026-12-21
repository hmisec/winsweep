import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  RegistryKeyItem,
  RegistryBackupEntry,
  SelectionPreset,
  AIRecommendation,
  SystemHardwareInfo,
  OperationSummary,
} from './types/app';
import {
  DEFAULT_SETTINGS,
  EMPTY_SYSTEM_INFO,
  INITIAL_DRIVERS,
  INITIAL_UPDATES,
  INITIAL_UPDATE_HISTORY,
  INITIAL_JUNK,
  INITIAL_OPTIMIZATIONS,
  INITIAL_RESTORE_POINTS,
  INITIAL_SCHEDULES,
  INITIAL_LOGS,
  INITIAL_NOTIFICATIONS,
  buildUpdatesFromRealDrivers,
} from './data/seedData';
import { t, getLanguageMeta } from './data/i18n';
import {
  parsePnputilOutputAsync,
  parseSystemImportAsync,
  detectBrowserGpu,
  parseRegistryImport,
  generateRegistryRemovalReg,
  isCriticalDriverClass,
} from './utils/systemScanner';
import { speakReminder, formatMB, formatDateTime } from './utils/speech';
import { downloadTextFile } from './utils/export';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ConfirmModal } from './components/ConfirmModal';
import { WidgetOverlay } from './components/WidgetOverlay';
import { DashboardView } from './components/views/DashboardView';
import { DriversView } from './components/views/DriversView';
import { RegistryCleanerView } from './components/views/RegistryCleanerView';
import { UpdatesView } from './components/views/UpdatesView';
import { CleanupView } from './components/views/CleanupView';
import { BackupView } from './components/views/BackupView';
import { ReportsView } from './components/views/ReportsView';
import { SchedulerView } from './components/views/SchedulerView';
import { LogsView } from './components/views/LogsView';
import { SettingsView } from './components/views/SettingsView';

// Bumped to v2 to clear old sample NVIDIA data from localStorage
const STORAGE_KEY = 'winsweep_studio_state_v2';

interface PersistedState {
  settings: AppSettings;
  systemInfo: SystemHardwareInfo;
  drivers: DriverItem[];
  registryKeys: RegistryKeyItem[];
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

function hydrateJunk(saved?: JunkCategory[]): JunkCategory[] {
  if (!saved || saved.length === 0) return INITIAL_JUNK;
  const byId = new Map(INITIAL_JUNK.map((item) => [item.id, item]));
  return saved.map((item) => {
    const template = byId.get(item.id);
    return template ? { ...template, ...item, nameTr: template.nameTr, descriptionTr: template.descriptionTr, whatItRemoves: template.whatItRemoves, whatItRemovesTr: template.whatItRemovesTr, safeNote: template.safeNote, safeNoteTr: template.safeNoteTr } : item;
  });
}

function hydrateOptimizations(saved?: OptimizationItem[]): OptimizationItem[] {
  if (!saved || saved.length === 0) return INITIAL_OPTIMIZATIONS;
  const byId = new Map(INITIAL_OPTIMIZATIONS.map((item) => [item.id, item]));
  return saved.map((item) => {
    const template = byId.get(item.id);
    return template ? { ...template, ...item, nameTr: template.nameTr, descriptionTr: template.descriptionTr, benefitNote: template.benefitNote, benefitNoteTr: template.benefitNoteTr } : item;
  });
}

const VALID_THEMES = new Set([
  'fluent',
  'graphite',
  'sage',
  'copper',
  'nordic',
  'amethyst',
  'rose',
  'sunset',
  'ocean',
  'moss',
  'cyber',
  'sandstone',
]);

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const mergedSettings: AppSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
      if (!VALID_THEMES.has(mergedSettings.theme)) {
        mergedSettings.theme = 'fluent';
      }
      return {
        settings: mergedSettings,
        systemInfo: parsed.systemInfo ?? EMPTY_SYSTEM_INFO,
        drivers: parsed.drivers ?? INITIAL_DRIVERS,
        registryKeys: parsed.registryKeys ?? [],
        updates: parsed.updates ?? INITIAL_UPDATES,
        updateHistory: parsed.updateHistory ?? INITIAL_UPDATE_HISTORY,
        junkItems: hydrateJunk(parsed.junkItems),
        optimizations: hydrateOptimizations(parsed.optimizations),
        restorePoints: parsed.restorePoints ?? INITIAL_RESTORE_POINTS,
        schedules: parsed.schedules ?? INITIAL_SCHEDULES,
        logs: parsed.logs ?? INITIAL_LOGS,
        notifications: parsed.notifications ?? INITIAL_NOTIFICATIONS,
        lastScanAt: parsed.lastScanAt ?? new Date().toISOString(),
        scanCount: parsed.scanCount ?? 0,
        totalReclaimedMB: parsed.totalReclaimedMB ?? 0,
      };
    }
  } catch {
    // Fallback to clean empty state
  }
  return {
    settings: DEFAULT_SETTINGS,
    systemInfo: EMPTY_SYSTEM_INFO,
    drivers: INITIAL_DRIVERS,
    registryKeys: [],
    updates: INITIAL_UPDATES,
    updateHistory: INITIAL_UPDATE_HISTORY,
    junkItems: INITIAL_JUNK,
    optimizations: INITIAL_OPTIMIZATIONS,
    restorePoints: INITIAL_RESTORE_POINTS,
    schedules: INITIAL_SCHEDULES,
    logs: INITIAL_LOGS,
    notifications: INITIAL_NOTIFICATIONS,
    lastScanAt: new Date().toISOString(),
    scanCount: 0,
    totalReclaimedMB: 0,
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatSummary(summary: Partial<OperationSummary> | undefined, isTr: boolean): string {
  const scanned = summary?.scanned ?? 0;
  const skipped = summary?.skipped ?? 0;
  const errors = summary?.errors ?? 0;
  const modified = summary?.modified ?? 0;
  return isTr
    ? `Taranan: ${scanned}, Atlanan: ${skipped}, Hatalı: ${errors}, Değiştirilen: ${modified}`
    : `Scanned: ${scanned}, Skipped: ${skipped}, Errors: ${errors}, Modified: ${modified}`;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string[];
  severity: 'normal' | 'warning' | 'critical';
  requireAcknowledge?: boolean;
  extraOptionLabel?: string;
  confirmLabel: string;
  action: (extraChecked?: boolean) => void | Promise<void>;
}

function WinSweepApp() {
  const initial = useMemo(() => loadState(), []);
  const isNativeDesktop = typeof window !== 'undefined' && Boolean(window.winsweepNative?.isDesktop);

  const [settings, setSettings] = useState<AppSettings>(initial.settings);
  const [systemInfo, setSystemInfo] = useState<SystemHardwareInfo>(initial.systemInfo);
  const [drivers, setDrivers] = useState<DriverItem[]>(initial.drivers);
  const [registryKeys, setRegistryKeys] = useState<RegistryKeyItem[]>(initial.registryKeys);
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
  const [selectedDriverIds, setSelectedDriverIds] = useState<string[]>([]);
  const [selectedRegistryIds, setSelectedRegistryIds] = useState<string[]>([]);
  const [registryBackups, setRegistryBackups] = useState<RegistryBackupEntry[]>([]);
  const [isScanningRegistry, setIsScanningRegistry] = useState(false);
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

  const driversRef = useRef<DriverItem[]>(drivers);
  driversRef.current = drivers;
  const activeScanAbortRef = useRef<AbortController | null>(null);
  const activeScanRequestIdRef = useRef<string | null>(null);
  const activeRegistryAbortRef = useRef<AbortController | null>(null);
  const activeRegistryRequestIdRef = useRef<string | null>(null);

  const showToast = useCallback((message: string, type: 'info' | 'success' | 'warning' = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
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
          // Restricted context
        }
      }
    },
    [settings]
  );

  const handleCancelScan = useCallback(() => {
    const reqId = activeScanRequestIdRef.current;
    if (activeScanAbortRef.current) {
      activeScanAbortRef.current.abort();
      activeScanAbortRef.current = null;
    }
    if (reqId && window.winsweepNative?.cancelOperation) {
      window.winsweepNative.cancelOperation(reqId).catch(() => {});
    }
    activeScanRequestIdRef.current = null;
    setIsScanning(false);
    const isTr = settings.language === 'tr';
    showToast(isTr ? 'Sistem taraması iptal edildi.' : 'System scan cancelled.', 'info');
    addLog('scan', 'warning', isTr ? 'Sistem taraması iptal edildi' : 'System scan cancelled', 'Cancelled by user.');
  }, [addLog, settings.language, showToast]);

  // Real hardware detection on mount (native CIM inside .exe, WebGL GPU inside browser)
  const runNativeOrBrowserScan = useCallback(
    async (silent = false, forceRefresh = false) => {
      // Deduplicate: ignore overlapping scans unless cancelled explicitly
      if (activeScanAbortRef.current) return;
      const controller = new AbortController();
      const requestId = uid('scan');
      activeScanAbortRef.current = controller;
      activeScanRequestIdRef.current = requestId;
      const isTr = settings.language === 'tr';
      setIsScanning(true);
      try {
        if (window.winsweepNative?.detectSystem) {
          const res = await window.winsweepNative.detectSystem({ requestId, forceRefresh });
          if (controller.signal.aborted || res.cancelled) {
            return;
          }
          if (res.ok && res.system) {
            const sys = res.system;
            const info: SystemHardwareInfo = {
              detected: true,
              source: 'native_exe',
              osName: sys.osName || 'Windows 11',
              osBuild: sys.osBuild || '',
              cpu: sys.cpu || 'Unknown CPU',
              motherboard: sys.motherboard || 'Unknown',
              gpus: sys.gpus || [],
              detectedAt: new Date().toISOString(),
            };
            const parsed = await parsePnputilOutputAsync(sys.pnputilText || '', sys.boundInfs || [], {
              signal: controller.signal,
              timeoutMs: 15000,
            });
            if (controller.signal.aborted || parsed.summary.cancelled) return;
            const realDrivers = parsed.drivers;
            const realUpdates = buildUpdatesFromRealDrivers(realDrivers, info);
            setSystemInfo(info);
            setDrivers(realDrivers);
            setUpdates(realUpdates);
            setSelectedDriverIds([]);
            if (sys.junkSizes) {
              setJunkItems((prev) =>
                prev.map((j) => {
                  const stat = sys.junkSizes?.[j.id];
                  return stat ? { ...j, sizeMB: stat.sizeMB, fileCount: stat.fileCount, cleaned: false } : j;
                })
              );
            }
            setLastScanAt(info.detectedAt);
            setScanCount((c) => c + 1);
            const combinedSummary: OperationSummary = {
              scanned: (res.summary?.scanned ?? 0) + parsed.summary.scanned,
              skipped: (res.summary?.skipped ?? 0) + parsed.summary.skipped,
              errors: (res.summary?.errors ?? 0) + parsed.summary.errors,
              modified: 0,
              timedOut: Boolean(res.summary?.timedOut || parsed.summary.timedOut),
            };
            addLog(
              'scan',
              combinedSummary.errors > 0 || combinedSummary.timedOut ? 'warning' : 'success',
              'Native Windows 11 scan completed',
              `${info.gpus.map((g) => g.name).join(', ') || info.cpu} · ${realDrivers.length} OEM pkg · ${formatSummary(combinedSummary, isTr)}`
            );
            if (!silent) {
              showToast(
                `${isTr ? `${realDrivers.length} sürücü paketi tespit edildi.` : `Detected ${realDrivers.length} real driver packages.`} (${formatSummary(combinedSummary, isTr)})`,
                combinedSummary.errors > 0 ? 'warning' : 'success'
              );
            }
          } else if (!silent) {
            showToast(res.error || 'Native scan failed.', 'warning');
          }
        } else {
          // Regular browser: detect real GPU via WebGL so AMD users see AMD immediately
          const gpu = detectBrowserGpu();
          if (gpu) {
            const info: SystemHardwareInfo = {
              detected: true,
              source: 'browser_gpu',
              osName: 'Windows 11 (Browser Preview)',
              osBuild: 'Upload winsweep-system.json for full INF list',
              cpu: 'Detected in Desktop .exe or PowerShell import',
              motherboard: 'Unknown',
              gpus: [{ name: gpu.name, driverVersion: 'Use .exe / import for version', vendor: gpu.vendor }],
              detectedAt: new Date().toISOString(),
            };
            setSystemInfo((prev) => (prev.source === 'ps_import' || prev.source === 'pnputil_txt' ? prev : info));
            setUpdates((prev) => (prev.length === 0 ? buildUpdatesFromRealDrivers(driversRef.current, info) : prev));
            if (!silent) {
              showToast(`Detected GPU: ${gpu.name}. Import winsweep-system.json for full driver list.`, 'info');
            }
          } else if (!silent) {
            showToast('Import winsweep-system.json or run inside the Windows 11 .exe to scan real drivers.', 'info');
          }
          setLastScanAt(new Date().toISOString());
          setScanCount((c) => c + 1);
        }
      } finally {
        if (activeScanAbortRef.current === controller) {
          activeScanAbortRef.current = null;
          activeScanRequestIdRef.current = null;
          setIsScanning(false);
        }
      }
    },
    [addLog, settings.language, showToast]
  );

  // Auto-detect on initial load (never loads fake NVIDIA data)
  useEffect(() => {
    try {
      localStorage.removeItem('winsweep_studio_state_v1');
    } catch {
      // Ignore
    }
    if (!systemInfo.detected) {
      runNativeOrBrowserScan(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Offline-first persistence
  useEffect(() => {
    try {
      const payload: PersistedState = {
        settings,
        systemInfo,
        drivers,
        registryKeys,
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
      // Ignore storage quota errors
    }
  }, [
    settings,
    systemInfo,
    drivers,
    registryKeys,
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

  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('dark', settings.darkMode);
    html.setAttribute('data-theme', settings.theme);
    const meta = getLanguageMeta(settings.language);
    html.setAttribute('lang', meta.code);
    html.setAttribute('dir', meta.dir ?? 'ltr');
  }, [settings.darkMode, settings.theme, settings.language]);

  useEffect(() => {
    const onUnhandled = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      const reason =
        event.reason instanceof Error
          ? event.reason.message
          : typeof event.reason === 'string'
          ? event.reason
          : 'Unexpected background task error.';
      addLog('system', 'warning', 'Recovered background error', reason.slice(0, 180));
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    return () => window.removeEventListener('unhandledrejection', onUnhandled);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          setCloudBackups(await listCloudBackups());
        } catch {
          // Wait for explicit sync
        }
      } else {
        setCloudBackups([]);
      }
    });
    return unsub;
  }, []);

  const updateSettings = (partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  const liveDrivers = useMemo(() => drivers.filter((d) => !d.removed), [drivers]);
  const removableDrivers = useMemo(() => liveDrivers.filter((d) => d.risk !== 'high' && d.status !== 'active'), [liveDrivers]);
  const lockedDrivers = useMemo(() => liveDrivers.filter((d) => d.locked && d.risk !== 'high'), [liveDrivers]);
  const reclaimableDriverMB = useMemo(() => removableDrivers.reduce((s, d) => s + d.sizeMB, 0), [removableDrivers]);
  const reclaimableJunkMB = useMemo(() => junkItems.filter((j) => !j.cleaned).reduce((s, j) => s + j.sizeMB, 0), [junkItems]);
  const memorySavableMB = useMemo(() => optimizations.filter((o) => !o.enabled).reduce((s, o) => s + o.memorySavedMB, 0), [optimizations]);
  const pendingSchedules = useMemo(() => schedules.filter((s) => s.pendingApproval && s.enabled), [schedules]);
  const unreadNotifications = useMemo(() => notifications.filter((n) => !n.read), [notifications]);
  const pendingUpdatesCount = useMemo(() => updates.filter((u) => u.status === 'available' || u.status === 'missing').length, [updates]);

  const createRestorePointInternal = async (label: string, type: RestorePoint['type']) => {
    if (window.winsweepNative?.createRestorePoint) {
      const res = await window.winsweepNative.createRestorePoint(label);
      if (!res.ok) {
        showToast(res.error || 'Could not create Windows Restore Point (run as Admin).', 'warning');
      }
    }
    const rp: RestorePoint = {
      id: uid('rp'),
      label,
      type,
      createdAt: new Date().toISOString(),
      sizeMB: 0,
      driverCount: liveDrivers.length,
      windowsBuild: systemInfo.osBuild || 'Windows 11',
      source: 'local',
    };
    setRestorePoints((prev) => [rp, ...prev]);
    addLog('backup', 'success', 'Restore point recorded', label);
    pushNotification('backup', 'Restore point recorded', label, 'backups');
  };

  const handleImportFile = async (rawText: string) => {
    const isTr = settings.language === 'tr';
    const { drivers: parsedDrivers, systemInfo: parsedSys, summary } = await parseSystemImportAsync(rawText, {
      timeoutMs: 15000,
    });
    if (parsedDrivers.length === 0 && !parsedSys) {
      showToast(
        summary.errors > 0
          ? isTr
            ? 'Dosya ayrıştırılamadı (bozuk JSON veya geçersiz pnputil çıktısı).'
            : 'Could not parse file (corrupt JSON or invalid pnputil output).'
          : 'No valid winsweep-system.json or pnputil oemXX.inf entries found.',
        'warning'
      );
      return;
    }
    const nextInfo: SystemHardwareInfo = parsedSys
      ? {
          detected: true,
          source: 'ps_import',
          osName: parsedSys.osName || 'Windows 11',
          osBuild: parsedSys.osBuild || '',
          cpu: parsedSys.cpu || 'Unknown CPU',
          motherboard: parsedSys.motherboard || 'Unknown',
          gpus: parsedSys.gpus || [],
          detectedAt: new Date().toISOString(),
        }
      : {
          ...systemInfo,
          detected: true,
          source: 'pnputil_txt',
          detectedAt: new Date().toISOString(),
        };

    setSystemInfo(nextInfo);
    setDrivers(parsedDrivers);
    setUpdates(buildUpdatesFromRealDrivers(parsedDrivers, nextInfo));
    setSelectedDriverIds([]);
    setLastScanAt(nextInfo.detectedAt);
    setScanCount((c) => c + 1);
    addLog(
      'scan',
      summary.errors > 0 ? 'warning' : 'success',
      'Imported real Windows 11 system report',
      `Loaded ${parsedDrivers.length} drivers${nextInfo.gpus.length ? ` · GPU: ${nextInfo.gpus.map((g) => g.name).join(', ')}` : ''} · ${formatSummary(summary, isTr)}`
    );
    showToast(
      `Loaded ${parsedDrivers.length} real drivers (${formatSummary(summary, isTr)}).`,
      summary.errors > 0 ? 'warning' : 'success'
    );
  };

  const handleApplyPreset = (preset: SelectionPreset) => {
    let ids: string[] = [];
    if (preset === 'minimum') {
      ids = liveDrivers
        .filter((d) => d.status === 'orphaned' && d.risk === 'low' && !d.locked && !isCriticalDriverClass(d.className))
        .map((d) => d.id);
    } else if (preset === 'recommended') {
      ids = liveDrivers
        .filter(
          (d) =>
            (d.status === 'orphaned' || d.status === 'superseded') &&
            d.risk === 'low' &&
            !isCriticalDriverClass(d.className)
        )
        .map((d) => d.id);
    } else {
      ids = liveDrivers
        .filter((d) => d.status !== 'active' && d.risk !== 'high' && !isCriticalDriverClass(d.className))
        .map((d) => d.id);
    }
    setSelectedDriverIds(ids);
    showToast(`Applied ${preset} preset (${ids.length} selected).`, 'info');
  };

  const handleRequestRemoveDrivers = (ids: string[]) => {
    const targets = liveDrivers.filter(
      (d) => ids.includes(d.id) && d.risk !== 'high' && d.status !== 'active' && !isCriticalDriverClass(d.className)
    );
    if (targets.length === 0) return;
    const hasLocked = targets.some((d) => d.locked);
    const isTr = settings.language === 'tr';

    setConfirmState({
      title: hasLocked ? t(settings.language, 'criticalWarningTitle') : isTr ? 'Sürücü Kaldırmayı Onayla' : 'Confirm Driver Removal',
      description: isNativeDesktop
        ? isTr
          ? `${targets.length} sürücü paketi pnputil.exe /delete-driver <inf> /uninstall komutuyla (/force OLMADAN) güvenli şekilde kaldırılacak.`
          : `Remove ${targets.length} driver package(s) using native pnputil.exe /delete-driver <inf> /uninstall (without /force by default).`
        : isTr
        ? `${targets.length} sürücü paketi planınızda işaretlenecek ve varsayılan dry-run (.ps1 -Execute) kaldırma betiğini dışa aktarabilirsiniz.`
        : `Update your removal plan for ${targets.length} package(s) and export the safe dry-run-by-default .ps1 script (pass -Execute to apply).`,
      details: targets.map(
        (d) => `${d.infName} · ${d.originalName} · ${d.provider} · ${d.className} (v${d.version})`
      ),
      severity: hasLocked ? 'critical' : 'warning',
      requireAcknowledge: true,
      extraOptionLabel:
        hasLocked && isNativeDesktop
          ? isTr
            ? 'İsteğe bağlı: Yalnızca kullanımda/kilitli (kritik olmayan) paketler için /force kullan'
            : 'Optional: Pass /force only if locked non-critical package fails normal uninstall'
          : undefined,
      confirmLabel: isTr ? `${targets.length} Paketi Kaldır` : `Remove ${targets.length} Package(s)`,
      action: async (extraChecked = false) => {
        const useForce = Boolean(hasLocked && extraChecked);
        if (settings.autoBackupEnabled && settings.autoRestoreBeforeDelete) {
          await createRestorePointInternal(`Pre-Removal (${targets.length} drivers)`, 'pre_removal');
        }
        const succeededIds = new Set<string>();
        const failures: string[] = [];
        const opSummary: OperationSummary = {
          scanned: targets.length,
          skipped: 0,
          errors: 0,
          modified: 0,
        };

        if (window.winsweepNative?.removeNative) {
          for (const drv of targets) {
            const res = await window.winsweepNative.removeNative(drv.infName, true, useForce);
            if (res.ok && !res.dryRun) {
              succeededIds.add(drv.id);
              opSummary.modified += 1;
            } else if (res.blocked) {
              opSummary.skipped += 1;
              failures.push(`${drv.infName}: ${res.error || 'Blocked by safety guard'}`);
            } else {
              opSummary.errors += 1;
              failures.push(`${drv.infName}: ${res.error || 'Removal failed'}`);
            }
          }
        } else {
          targets.forEach((d) => succeededIds.add(d.id));
          opSummary.modified = targets.length;
        }

        if (succeededIds.size > 0) {
          const now = new Date().toISOString();
          setDrivers((prev) =>
            prev.map((d) => (succeededIds.has(d.id) ? { ...d, removed: true, removedAt: now } : d))
          );
          setSelectedDriverIds((prev) => prev.filter((id) => !succeededIds.has(id)));
          const freed = targets
            .filter((d) => succeededIds.has(d.id))
            .reduce((s, d) => s + d.sizeMB, 0);
          setTotalReclaimedMB((m) => m + freed);
        }

        const summaryText = formatSummary(opSummary, isTr);
        if (failures.length > 0) {
          addLog(
            'removal',
            succeededIds.size > 0 ? 'warning' : 'critical',
            `Removed ${succeededIds.size}/${targets.length} driver(s)`,
            `${summaryText} | ${failures.join(' | ')}`
          );
          showToast(
            `${summaryText} · ${failures[0]}`,
            'warning'
          );
        } else {
          addLog(
            'removal',
            hasLocked ? 'warning' : 'success',
            `Removed ${succeededIds.size} driver(s)${useForce ? ' (with /force)' : ''}`,
            `${summaryText} · ${targets.map((d) => d.infName).join(', ')}`
          );
          showToast(
            isTr
              ? `${succeededIds.size} sürücü paketi kaldırıldı. (${summaryText})`
              : `Removed ${succeededIds.size} driver package(s). (${summaryText})`,
            'success'
          );
        }
        setConfirmState(null);
      },
    });
  };

  const activeRegistryKeys = useMemo(() => registryKeys.filter((k) => !k.removed), [registryKeys]);

  const handleCancelRegistryScan = useCallback(() => {
    const reqId = activeRegistryRequestIdRef.current;
    if (activeRegistryAbortRef.current) {
      activeRegistryAbortRef.current.abort();
      activeRegistryAbortRef.current = null;
    }
    if (reqId && window.winsweepNative?.cancelOperation) {
      window.winsweepNative.cancelOperation(reqId).catch(() => {});
    }
    activeRegistryRequestIdRef.current = null;
    setIsScanningRegistry(false);
    const isTr = settings.language === 'tr';
    showToast(isTr ? 'Kayıt defteri taraması iptal edildi.' : 'Registry scan cancelled.', 'info');
  }, [settings.language, showToast]);

  const handleScanRegistry = async () => {
    if (activeRegistryAbortRef.current) return;
    const controller = new AbortController();
    const requestId = uid('regscan');
    activeRegistryAbortRef.current = controller;
    activeRegistryRequestIdRef.current = requestId;
    const isTr = settings.language === 'tr';
    setIsScanningRegistry(true);
    try {
      if (window.winsweepNative?.scanRegistry) {
        const res = await window.winsweepNative.scanRegistry({ requestId, timeoutMs: 45000 });
        if (controller.signal.aborted || res.cancelled) return;
        if (res.ok && Array.isArray(res.keys)) {
          const now = new Date().toISOString();
          const mapped: RegistryKeyItem[] = res.keys.map((k, idx) => ({
            id: `reg-live-${idx}-${k.clsid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`,
            keyPath: k.keyPath,
            clsid: k.clsid,
            displayName: k.displayName || `Orphaned ${k.clsid}`,
            keyType: k.keyType || 'COM',
            architecture: k.architecture || '64-bit',
            provider: k.provider || 'Third-Party Driver',
            missingTarget: k.missingTarget,
            reason: 'Target DLL/EXE referenced by this COM/CLSID key no longer exists on disk.',
            risk: k.missingTarget.toLowerCase().includes('system32\\drivers') ? 'medium' : 'low',
            detectedAt: now,
            removed: false,
          }));
          setRegistryKeys(mapped);
          setSelectedRegistryIds([]);
          const summaryText = formatSummary(res.summary, isTr);
          addLog(
            'scan',
            (res.summary?.errors ?? 0) > 0 || res.summary?.timedOut ? 'warning' : 'success',
            'Registry CLSID/COM scan completed',
            `Found ${mapped.length} orphaned key(s) · ${summaryText}`
          );
          showToast(
            isTr
              ? `${mapped.length} yetim CLSID/COM kayıt anahtarı bulundu. (${summaryText})`
              : `Found ${mapped.length} orphaned CLSID/COM registry key(s). (${summaryText})`,
            (res.summary?.errors ?? 0) > 0 ? 'warning' : 'success'
          );
        } else {
          showToast(res.error || 'Registry scan failed.', 'warning');
        }
      } else {
        showToast(
          isTr
            ? 'Tarayıcıda Kayıt Defteri okunamaz. Masaüstü .exe kullanın veya winsweep-registry.json / .reg içe aktarın.'
            : 'Browsers cannot scan the Windows Registry directly. Run inside the Windows .exe or import winsweep-registry.json / .reg.',
          'info'
        );
      }
    } finally {
      if (activeRegistryAbortRef.current === controller) {
        activeRegistryAbortRef.current = null;
        activeRegistryRequestIdRef.current = null;
        setIsScanningRegistry(false);
      }
    }
  };

  const handleImportRegistry = (rawText: string) => {
    const imported = parseRegistryImport(rawText);
    if (imported.length === 0) {
      showToast(
        settings.language === 'tr'
          ? 'Geçerli HKLM CLSID/COM/TypeLib/AppID kaydı bulunamadı.'
          : 'No valid HKLM CLSID/COM/TypeLib/AppID entries found.',
        'warning'
      );
      return;
    }
    setRegistryKeys(imported);
    setSelectedRegistryIds([]);
    addLog('scan', 'success', 'Imported orphaned registry report', `Loaded ${imported.length} CLSID/COM key(s).`);
    showToast(
      settings.language === 'tr'
        ? `${imported.length} yetim kayıt defteri anahtarı yüklendi.`
        : `Loaded ${imported.length} registry key(s).`,
      'success'
    );
  };

  const refreshRegistryBackups = async () => {
    if (!window.winsweepNative?.listRegistryBackups) return;
    const res = await window.winsweepNative.listRegistryBackups();
    if (res.ok && Array.isArray(res.backups)) {
      setRegistryBackups(res.backups);
    } else if (res.error) {
      showToast(res.error, 'warning');
    }
  };

  const handleRequestRestoreRegistry = (backup: RegistryBackupEntry) => {
    const isTr = settings.language === 'tr';
    setConfirmState({
      title: isTr ? 'Kayıt Defteri Yedeğini Geri Yükle' : 'Restore Registry Backup',
      description: isTr
        ? `Bu .reg yedeği reg.exe import ile Windows Kayıt Defteri'ne geri yüklenecek.`
        : `Import this verified .reg backup back into the Windows Registry using reg.exe import.`,
      details: [`${backup.folderName}/${backup.fileName}`],
      severity: 'warning',
      requireAcknowledge: true,
      confirmLabel: isTr ? 'Yedeği Geri Yükle' : 'Restore Backup',
      action: async () => {
        if (!window.winsweepNative?.restoreRegistry) {
          setConfirmState(null);
          return;
        }
        // Explicitly opt out of dry-run only after ConfirmModal confirmation
        const res = await window.winsweepNative.restoreRegistry(backup.backupFile, true);
        if (res.ok && !res.dryRun) {
          addLog('backup', 'success', 'Restored registry backup', `${backup.folderName}/${backup.fileName}`);
          showToast(
            isTr ? 'Kayıt defteri yedeği başarıyla geri yüklendi.' : 'Registry backup restored successfully.',
            'success'
          );
        } else {
          addLog('backup', 'critical', 'Registry restore failed', res.error || backup.fileName);
          showToast(res.error || 'Registry restore failed.', 'warning');
        }
        setConfirmState(null);
      },
    });
  };

  const handleRequestRemoveRegistry = (ids: string[]) => {
    const targets = activeRegistryKeys.filter((k) => ids.includes(k.id));
    if (targets.length === 0) return;
    const isTr = settings.language === 'tr';

    setConfirmState({
      title: isTr ? 'Yetim Kayıt Defteri Anahtarlarını Sil' : 'Remove Orphaned Registry Keys',
      description: isNativeDesktop
        ? isTr
          ? `${targets.length} yetim CLSID/COM anahtarı silinecek. İşlem öncesi her anahtar reg.exe export ile Masaüstü yedek klasörüne kaydedilip doğrulanır; yedekleme başarısız olursa silme iptal edilir.`
          : `Remove ${targets.length} orphaned CLSID/COM key(s). Each key is exported and verified in a Desktop .reg backup folder before deletion; deletion is aborted if backup fails.`
        : isTr
        ? `${targets.length} yetim CLSID/COM anahtarı temizleme listenizden kaldırılacak ve otomatik .reg kaldırma dosyası indirilecek.`
        : `Mark ${targets.length} orphaned CLSID/COM key(s) as cleaned and download a safe .reg removal file.`,
      details: targets.map((k) => `${k.keyPath} · ${k.provider}`),
      severity: 'warning',
      requireAcknowledge: true,
      confirmLabel: isTr ? `${targets.length} Anahtarı Güvenle Sil` : `Remove ${targets.length} Key(s)`,
      action: async () => {
        if (settings.autoBackupEnabled && settings.autoRestoreBeforeDelete) {
          await createRestorePointInternal(`Pre-Registry Cleanup (${targets.length} keys)`, 'pre_removal');
        }
        if (window.winsweepNative?.removeRegistry) {
          // Explicitly opt out of dry-run only after ConfirmModal confirmation
          const res = await window.winsweepNative.removeRegistry(
            targets.map((k) => k.keyPath),
            true
          );
          if (!res.ok) {
            addLog('removal', 'critical', 'Registry cleanup aborted', res.error || 'Backup or permission error.');
            showToast(res.error || 'Registry removal failed (run as Administrator).', 'warning');
            setConfirmState(null);
            return;
          }
          const removedPaths = new Set((res.removed || []).map((p) => p.toLowerCase()));
          const now = new Date().toISOString();
          setRegistryKeys((prev) =>
            prev.map((k) =>
              removedPaths.has(k.keyPath.toLowerCase()) ? { ...k, removed: true, removedAt: now } : k
            )
          );
          setSelectedRegistryIds([]);
          await refreshRegistryBackups();
          const failCount = res.failed?.length || 0;
          const summaryText = formatSummary(res.summary, isTr);
          addLog(
            'removal',
            failCount > 0 ? 'warning' : 'success',
            `Removed ${removedPaths.size} orphaned CLSID/COM key(s)${failCount > 0 ? `, ${failCount} skipped/failed` : ''}`,
            `${summaryText}${
              failCount > 0
                ? ' | ' + res.failed.map((f) => `${f.keyPath}: ${f.error}`).join(' | ')
                : res.backupDir
                ? ` · Backed up to ${res.backupDir}`
                : ''
            }`
          );
          showToast(
            failCount > 0
              ? `${summaryText}`
              : isTr
              ? `${removedPaths.size} anahtar yedeklenerek silindi. (${summaryText})`
              : `Backed up and removed ${removedPaths.size} key(s). (${summaryText})`,
            failCount > 0 ? 'warning' : 'success'
          );
        } else {
          downloadTextFile(
            'winsweep-remove-orphaned-com.reg',
            generateRegistryRemovalReg(targets),
            'text/plain'
          );
          const removedSet = new Set(targets.map((k) => k.id));
          const now = new Date().toISOString();
          setRegistryKeys((prev) =>
            prev.map((k) => (removedSet.has(k.id) ? { ...k, removed: true, removedAt: now } : k))
          );
          setSelectedRegistryIds((prev) => prev.filter((id) => !removedSet.has(id)));
          addLog(
            'removal',
            'success',
            `Prepared .reg removal for ${targets.length} CLSID/COM key(s)`,
            targets.map((k) => k.clsid).join(', ')
          );
          showToast(
            isTr
              ? `${targets.length} anahtar için .reg dosyası indirildi.`
              : `Downloaded .reg removal file for ${targets.length} key(s).`,
            'success'
          );
        }
        setConfirmState(null);
      },
    });
  };

  const handleInstallUpdate = (updateId: string) => {
    const target = updates.find((u) => u.id === updateId);
    if (!target) return;
    const now = new Date().toISOString();
    setUpdates((prev) => prev.map((u) => (u.id === updateId ? { ...u, status: 'installed', installedAt: now } : u)));
    setUpdateHistory((prev) => [
      {
        id: uid('hist'),
        driverName: target.deviceName,
        provider: target.provider,
        fromVersion: target.currentVersion,
        toVersion: target.availableVersion,
        action: 'updated',
        timestamp: now,
        canRollback: true,
      },
      ...prev,
    ]);
    addLog('update', 'success', `Logged update for ${target.deviceName}`, target.availableVersion);
    showToast(`Marked ${target.deviceName} as updated.`, 'success');
  };

  const handleRollbackUpdate = (historyId: string) => {
    const entry = updateHistory.find((h) => h.id === historyId);
    if (!entry) return;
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
    addLog('update', 'warning', `Recorded rollback for ${entry.driverName}`, `${entry.toVersion} → ${entry.fromVersion}`);
  };

  const handleRequestCleanJunk = () => {
    const selected = junkItems.filter((j) => j.selected && !j.cleaned);
    if (selected.length === 0) return;
    const totalMB = selected.reduce((s, j) => s + j.sizeMB, 0);
    setConfirmState({
      title: 'Confirm Junk File Cleanup',
      description: `Clear ${selected.length} selected category(ies)${totalMB > 0 ? ` (${formatMB(totalMB)})` : ''}. Every action is logged.`,
      details: selected.map((j) => `${j.name} · ${j.path}`),
      severity: 'warning',
      confirmLabel: t(settings.language, 'cleanSelected'),
      action: () => {
        const now = new Date().toISOString();
        setJunkItems((prev) => prev.map((j) => (j.selected && !j.cleaned ? { ...j, cleaned: true, selected: false, lastCleaned: now } : j)));
        setTotalReclaimedMB((m) => m + totalMB);
        addLog('cleanup', 'success', 'Junk cleanup recorded', `Cleared ${selected.length} categories.`);
        setConfirmState(null);
      },
    });
  };

  const handleRunAiRecommend = async () => {
    if (liveDrivers.length === 0) return;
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
          focus: `hardware_${systemInfo.gpus.map((g) => g.vendor).join('_') || 'windows11'}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI recommendation failed.');
      setAiRecommendation({ ...data, generatedAt: new Date().toISOString() });
      addLog('ai', 'success', 'AI recommendations generated', `Verdict: ${String(data.safetyVerdict).toUpperCase()}.`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI recommendations.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSignIn = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setSettings((prev) => ({ ...prev, cloudSyncEnabled: true, offlineMode: false }));
      addLog('sync', 'success', 'Connected cloud sync', String(cred.user.email));
      await fetchWorkspaceProfile();
      setCloudBackups(await listCloudBackups());
      showToast('Connected to cloud sync.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled.', 'warning');
    }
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
      setCloudBackups(await listCloudBackups());
      showToast('Synced snapshot to cloud.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed.', 'warning');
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
    <div className="min-h-screen flex bg-transparent text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        language={settings.language}
        removableCount={removableDrivers.length}
        registryCount={activeRegistryKeys.length}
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
          onRunScan={() => runNativeOrBrowserScan(false, true)}
          onCancelScan={handleCancelScan}
          unreadCount={unreadNotifications.length}
          onToggleNotifications={() => setNotificationsOpen(true)}
          widgetDockOpen={settings.widgetDockOpen}
          onToggleWidgets={() => updateSettings({ widgetDockOpen: !settings.widgetDockOpen })}
          darkMode={settings.darkMode}
          onToggleDarkMode={() => updateSettings({ darkMode: !settings.darkMode })}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className={`flex-1 w-full max-w-[1440px] mx-auto ${settings.density === 'compact' ? 'p-4' : 'p-5 lg:p-7'}`}>
          <div key={activeTab} className="view-enter">
          {activeTab === 'dashboard' && (
            <DashboardView
              language={settings.language}
              widgets={settings.widgets}
              systemInfo={systemInfo}
              driverCount={liveDrivers.length}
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
              onApproveSchedule={(id) => {
                setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, pendingApproval: false, lastRun: new Date().toISOString() } : s)));
                runNativeOrBrowserScan(false);
              }}
              onDismissSchedule={(id) => setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, pendingApproval: false } : s)))}
              onApplyPresetAndGo={(preset) => {
                handleApplyPreset(preset);
                setActiveTab('drivers');
              }}
              onCreateRestorePoint={() => createRestorePointInternal('Manual Recovery Checkpoint', 'manual')}
              onNavigate={setActiveTab}
              onRunScan={() => runNativeOrBrowserScan(false)}
            />
          )}

          {activeTab === 'drivers' && (
            <DriversView
              language={settings.language}
              drivers={drivers}
              systemInfo={systemInfo}
              selectedIds={selectedDriverIds}
              isNativeDesktop={isNativeDesktop}
              isScanning={isScanning}
              onRunScan={() => runNativeOrBrowserScan(false)}
              onToggleSelect={(id) => setSelectedDriverIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
              onApplyPreset={handleApplyPreset}
              onRequestRemove={handleRequestRemoveDrivers}
              onImportFile={handleImportFile}
              autoRestoreBeforeDelete={settings.autoRestoreBeforeDelete}
            />
          )}

          {activeTab === 'updates' && (
            <UpdatesView
              language={settings.language}
              updates={updates}
              history={updateHistory}
              systemInfo={systemInfo}
              onInstallUpdate={handleInstallUpdate}
              onRollbackUpdate={handleRollbackUpdate}
            />
          )}

          {activeTab === 'cleanup' && (
            <CleanupView
              language={settings.language}
              junkItems={junkItems}
              optimizations={optimizations}
              onToggleJunk={(id) => setJunkItems((prev) => prev.map((j) => (j.id === id ? { ...j, selected: !j.selected } : j)))}
              onRequestCleanJunk={handleRequestCleanJunk}
              onToggleOptimization={(id) => setOptimizations((prev) => prev.map((o) => (o.id === id ? { ...o, enabled: !o.enabled } : o)))}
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
              onDeleteRestorePoint={(id) => setRestorePoints((prev) => prev.filter((r) => r.id !== id))}
              onToggleAutoBackup={() => {
                const next = !settings.autoBackupEnabled;
                updateSettings({ autoBackupEnabled: next, autoRestoreBeforeDelete: next });
              }}
              onExportBackup={() => downloadTextFile('winsweep-backup.json', JSON.stringify({ settings, systemInfo, restorePoints, schedules, updateHistory, logs }, null, 2), 'application/json')}
              onImportBackup={(raw) => {
                try {
                  const p = JSON.parse(raw);
                  if (p.settings) setSettings({ ...DEFAULT_SETTINGS, ...p.settings });
                  if (p.systemInfo) setSystemInfo(p.systemInfo);
                  if (Array.isArray(p.restorePoints)) setRestorePoints(p.restorePoints);
                  showToast('Backup restored.', 'success');
                } catch {
                  showToast('Invalid JSON backup.', 'warning');
                }
              }}
              onSignIn={handleSignIn}
              onSignOut={async () => {
                await signOut(auth);
                setSettings((prev) => ({ ...prev, cloudSyncEnabled: false }));
              }}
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
              onToggleTask={(id) => setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)))}
              onApproveTask={(id) => {
                setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, pendingApproval: false, lastRun: new Date().toISOString() } : s)));
                runNativeOrBrowserScan(false);
              }}
              onDismissTask={(id) => setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, pendingApproval: false } : s)))}
              onDeleteTask={(id) => setSchedules((prev) => prev.filter((s) => s.id !== id))}
              onAddTask={(task) =>
                setSchedules((prev) => [
                  { ...task, id: uid('sch'), pendingApproval: false, nextRun: new Date(Date.now() + 86400000).toISOString() },
                  ...prev,
                ])
              }
              onTestVoice={() =>
                speakReminder(
                  settings.language === 'tr' ? 'WinSweep sesli hatırlatıcı aktif.' : 'WinSweep voice reminder active.',
                  settings.language,
                  settings.voiceRate
                )
              }
            />
          )}

          {activeTab === 'registry' && (
            <RegistryCleanerView
              language={settings.language}
              registryKeys={registryKeys}
              backups={registryBackups}
              selectedIds={selectedRegistryIds}
              isNativeDesktop={isNativeDesktop}
              isScanning={isScanningRegistry}
              onScanRegistry={handleScanRegistry}
              onCancelScan={handleCancelRegistryScan}
              onRefreshBackups={refreshRegistryBackups}
              onRequestRestore={handleRequestRestoreRegistry}
              onImportRegistry={handleImportRegistry}
              onToggleSelect={(id) =>
                setSelectedRegistryIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
              onSelectAll={setSelectedRegistryIds}
              onRequestRemove={handleRequestRemoveRegistry}
            />
          )}

          {activeTab === 'logs' && (
            <LogsView language={settings.language} logs={logs} onClearLogs={() => setLogs([])} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              user={user}
              onUpdateSettings={updateSettings}
              onTestVoice={() =>
                speakReminder(
                  settings.language === 'tr' ? 'WinSweep sesli bildirim testi başarılı.' : 'WinSweep voice notification test succeeded.',
                  settings.language,
                  settings.voiceRate
                )
              }
              onRequestBrowserNotifications={async () => {
                if (typeof Notification === 'undefined') return;
                const res = await Notification.requestPermission();
                updateSettings({ browserNotificationsEnabled: res === 'granted' });
              }}
              onSignIn={handleSignIn}
              onSignOut={async () => {
                await signOut(auth);
                setSettings((prev) => ({ ...prev, cloudSyncEnabled: false }));
              }}
              onSyncNow={handleSyncNow}
            />
          )}
          </div>
        </main>
      </div>

      <WidgetOverlay
        open={settings.widgetDockOpen}
        onClose={() => updateSettings({ widgetDockOpen: false })}
        language={settings.language}
        reclaimableMB={reclaimableDriverMB + reclaimableJunkMB}
        removableCount={removableDrivers.length}
        lockedCount={lockedDrivers.length}
        restorePointCount={restorePoints.length}
        pendingApprovalCount={pendingSchedules.length}
        onRunScan={() => runNativeOrBrowserScan(false)}
        onCreateRestorePoint={() => createRestorePointInternal('Quick Widget Snapshot', 'manual')}
        onNavigate={setActiveTab}
      />

      {notificationsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50">
          <div className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">{t(settings.language, 'notifications')}</h3>
              <button onClick={() => setNotificationsOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">{t(settings.language, 'noNotifications')}</div>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className="px-5 py-4">
                    <div className="text-xs text-slate-400 tabular-nums">{formatDateTime(n.timestamp)}</div>
                    <div className="text-sm font-medium mt-0.5">{n.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{n.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        severity={confirmState?.severity}
        requireAcknowledge={confirmState?.requireAcknowledge}
        extraOptionLabel={confirmState?.extraOptionLabel}
        acknowledgeLabel={t(settings.language, 'criticalAcknowledge')}
        confirmLabel={confirmState?.confirmLabel ?? t(settings.language, 'confirm')}
        cancelLabel={t(settings.language, 'cancel')}
        onConfirm={(extraChecked) => confirmState?.action(extraChecked)}
        onCancel={() => setConfirmState(null)}
      />

      {toast && (
        <div className="fixed bottom-5 start-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex items-center gap-2 text-xs font-medium max-w-[90vw]">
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
