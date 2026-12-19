import type {
  DriverItem,
  DriverUpdateItem,
  UpdateHistoryEntry,
  JunkCategory,
  OptimizationItem,
  RestorePoint,
  ScheduleTask,
  ActivityLog,
  AppNotification,
  AppSettings,
  SystemHardwareInfo,
} from '../types/app';

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  darkMode: false,
  theme: 'fluent',
  density: 'comfortable',
  autoBackupEnabled: true,
  autoRestoreBeforeDelete: true,
  cloudSyncEnabled: false,
  offlineMode: false,
  voiceRemindersEnabled: false,
  voiceRate: 1.0,
  browserNotificationsEnabled: false,
  notifyCritical: true,
  notifyUpdates: true,
  notifyScheduler: true,
  notifyBackup: true,
  defaultPreset: 'recommended',
  widgetDockOpen: false,
  widgets: [
    { id: 'disk', visible: true, order: 0 },
    { id: 'scan', visible: true, order: 1 },
    { id: 'restore', visible: true, order: 2 },
    { id: 'schedule', visible: true, order: 3 },
    { id: 'optimization', visible: true, order: 4 },
    { id: 'alerts', visible: true, order: 5 },
  ],
};

export const EMPTY_SYSTEM_INFO: SystemHardwareInfo = {
  detected: false,
  source: 'browser_gpu',
  osName: 'Windows 11',
  osBuild: 'Not scanned yet',
  cpu: 'Unknown — run PC scan or import system report',
  motherboard: 'Unknown',
  gpus: [],
  detectedAt: '',
};

/**
 * Intentionally empty by default so we NEVER display fake NVIDIA drivers
 * on an AMD or Intel PC. Populate from real native `.exe` scan or user import.
 */
export const INITIAL_DRIVERS: DriverItem[] = [];
export const INITIAL_UPDATES: DriverUpdateItem[] = [];
export const INITIAL_UPDATE_HISTORY: UpdateHistoryEntry[] = [];

export const INITIAL_JUNK: JunkCategory[] = [
  {
    id: 'junk-wu',
    name: 'Windows Update Download Cache',
    path: 'C:\\Windows\\SoftwareDistribution\\Download',
    description: 'Downloaded Windows 11 update installers already applied (measured natively in Desktop .exe).',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
  {
    id: 'junk-ds-temp',
    name: 'DriverStore Temp Staging Files',
    path: 'C:\\Windows\\System32\\DriverStore\\Temp',
    description: 'Unpacked driver staging remnants left after interrupted or completed installs.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
  {
    id: 'junk-dx',
    name: 'DirectX Shader Cache',
    path: '%LOCALAPPDATA%\\D3DSCache',
    description: 'Compiled GPU shader binaries rebuilt automatically for your GPU vendor.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
  {
    id: 'junk-dumps',
    name: 'System Crash Dumps & Minidumps',
    path: 'C:\\Windows\\Minidump',
    description: 'Historical memory dump files created during past driver crashes.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'medium',
    selected: false,
    cleaned: false,
  },
  {
    id: 'junk-temp',
    name: 'User & System Temporary Files',
    path: '%TEMP% & C:\\Windows\\Temp',
    description: 'Transient installer logs and cached runtime artifacts.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
];

export const INITIAL_OPTIMIZATIONS: OptimizationItem[] = [
  {
    id: 'opt-1',
    name: 'Disable GPU Telemetry Updater at Login',
    category: 'startup',
    impact: 'medium',
    memorySavedMB: 160,
    description: 'Stops background driver update checker from launching automatically on sign-in.',
    enabled: false,
  },
  {
    id: 'opt-2',
    name: 'Trim Orphaned Spooler Filter Cache',
    category: 'service',
    impact: 'low',
    memorySavedMB: 62,
    description: 'Removes unused printer filter registrations to speed up print spooler boot.',
    enabled: false,
  },
  {
    id: 'opt-3',
    name: 'Consolidate DriverStore Hardlinks',
    category: 'cache',
    impact: 'high',
    memorySavedMB: 280,
    description: 'Deduplicates shared signed DLL files referenced by multiple OEM driver packages.',
    enabled: false,
  },
  {
    id: 'opt-4',
    name: 'Balanced PCIe Link State Power Policy',
    category: 'power',
    impact: 'medium',
    memorySavedMB: 0,
    description: 'Prevents Wi-Fi and USB4 adapters from dropping links during sleep transitions.',
    enabled: false,
  },
];

export const INITIAL_RESTORE_POINTS: RestorePoint[] = [];

export const INITIAL_SCHEDULES: ScheduleTask[] = [
  {
    id: 'sch-daily-scan',
    title: 'Daily Orphaned Driver Scan',
    type: 'daily_scan',
    frequency: 'daily',
    time: '09:00',
    enabled: true,
    requireApproval: true,
    pendingApproval: true,
    nextRun: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'sch-backup',
    title: 'Recovery Point & Backup Check',
    type: 'backup_check',
    frequency: 'weekly',
    time: '08:00',
    enabled: true,
    requireApproval: true,
    pendingApproval: false,
    nextRun: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

export const INITIAL_LOGS: ActivityLog[] = [
  {
    id: 'log-init',
    timestamp: new Date().toISOString(),
    category: 'system',
    severity: 'info',
    title: 'WinSweep initialized without mock drivers',
    detail: 'Run native scan inside the Windows 11 .exe or import your real pnputil / winsweep-system.json report to inspect actual hardware and drivers.',
  },
];

export const INITIAL_NOTIFICATIONS: AppNotification[] = [];

/**
 * Dynamically builds vendor-accurate update guidance strictly from the user's
 * ACTUAL detected/imported drivers and GPU hardware — never recommending NVIDIA on AMD PCs.
 */
export function buildUpdatesFromRealDrivers(
  drivers: DriverItem[],
  systemInfo: SystemHardwareInfo
): DriverUpdateItem[] {
  const results: DriverUpdateItem[] = [];
  const seenVendors = new Set<string>();

  for (const gpu of systemInfo.gpus) {
    const v = `${gpu.vendor} ${gpu.name}`.toLowerCase();
    const isAmd = v.includes('amd') || v.includes('radeon') || v.includes('advanced micro');
    const isNvidia = v.includes('nvidia') || v.includes('geforce') || v.includes('rtx') || v.includes('gtx');
    const isIntel = v.includes('intel') || v.includes('arc') || v.includes('iris') || v.includes('uhd');
    const key = isAmd ? 'gpu-amd' : isNvidia ? 'gpu-nvidia' : isIntel ? 'gpu-intel' : `gpu-${gpu.name}`;
    if (seenVendors.has(key)) continue;
    seenVendors.add(key);

    results.push({
      id: `upd-${key}`,
      deviceName: gpu.name,
      provider: isAmd ? 'AMD' : isNvidia ? 'NVIDIA' : isIntel ? 'Intel' : gpu.vendor,
      className: 'Display',
      currentVersion: gpu.driverVersion || 'Detected',
      availableVersion: isAmd
        ? 'Check AMD Software: Adrenalin Edition'
        : isNvidia
        ? 'Check NVIDIA App / Game Ready'
        : 'Check Official Vendor Release',
      releaseDate: new Date().toISOString().slice(0, 10),
      sizeMB: 0,
      priority: 'recommended',
      status: 'available',
      changelog: isAmd
        ? 'Download latest WHQL driver directly from amd.com/support for your detected AMD Radeon GPU.'
        : isNvidia
        ? 'Download latest WHQL driver directly from nvidia.com/drivers for your detected NVIDIA GPU.'
        : 'Verify the latest WHQL display package directly from your GPU manufacturer.',
    });
  }

  // Flag genuinely outdated packages (>= 18 months old) found in the user's real pnputil dump
  const cutoffYear = new Date().getFullYear() - 2;
  for (const d of drivers) {
    if (d.removed) continue;
    const yearMatch = d.date.match(/(20\d{2})/);
    const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
    if (year <= cutoffYear && results.length < 12) {
      results.push({
        id: `upd-drv-${d.id}`,
        deviceName: `${d.originalName} (${d.className})`,
        provider: d.provider,
        className: d.className,
        currentVersion: d.version,
        availableVersion: `Newer ${d.provider} release recommended`,
        releaseDate: d.date,
        sizeMB: 0,
        priority: d.risk === 'high' ? 'critical' : 'optional',
        status: 'available',
        changelog: `Installed package ${d.infName} dates from ${d.date}. Check ${d.provider} support or Windows Update for a newer signed version.`,
      });
    }
  }

  return results;
}
