export type LanguageCode =
  | 'en'
  | 'tr'
  | 'es'
  | 'de'
  | 'fr'
  | 'pt'
  | 'ru'
  | 'zh'
  | 'ja'
  | 'ko'
  | 'ar'
  | 'hi'
  | 'it';

export type ThemePreset =
  | 'fluent'
  | 'graphite'
  | 'sage'
  | 'copper'
  | 'nordic'
  | 'amethyst'
  | 'rose'
  | 'sunset'
  | 'ocean'
  | 'moss'
  | 'cyber'
  | 'sandstone';

export type DriverStatus = 'orphaned' | 'superseded' | 'locked' | 'active' | 'missing_update';

export type RiskLevel = 'low' | 'medium' | 'high';

export type SelectionPreset = 'minimum' | 'recommended' | 'standard';

export type NavTab =
  | 'dashboard'
  | 'drivers'
  | 'registry'
  | 'updates'
  | 'cleanup'
  | 'backups'
  | 'reports'
  | 'scheduler'
  | 'logs'
  | 'settings';

export type RegistryKeyType = 'CLSID' | 'COM' | 'Interface' | 'TypeLib' | 'AppID';

export interface RegistryKeyItem {
  id: string;
  keyPath: string;
  clsid: string;
  displayName: string;
  keyType: RegistryKeyType;
  architecture: '64-bit' | '32-bit';
  provider: string;
  missingTarget: string;
  reason: string;
  risk: RiskLevel;
  detectedAt: string;
  removed?: boolean;
  removedAt?: string;
}

export interface DriverItem {
  id: string;
  infName: string; // e.g. oem42.inf
  originalName: string; // e.g. nv_dispi.inf
  provider: string;
  className: string;
  version: string;
  date: string;
  sizeMB: number;
  status: DriverStatus;
  risk: RiskLevel;
  locked: boolean;
  lockReason?: string;
  driverStorePath: string;
  signedBy: string;
  leftoverFiles: string[];
  registryKeys: string[];
  description: string;
  hardwareId: string;
  removed?: boolean;
  removedAt?: string;
}

export interface DriverUpdateItem {
  id: string;
  deviceName: string;
  provider: string;
  className: string;
  currentVersion: string;
  availableVersion: string;
  previousVersion?: string;
  releaseDate: string;
  sizeMB: number;
  priority: 'recommended' | 'optional' | 'critical';
  status: 'available' | 'missing' | 'installed' | 'rolled_back';
  changelog: string;
  installedAt?: string;
}

export interface UpdateHistoryEntry {
  id: string;
  driverName: string;
  provider: string;
  fromVersion: string;
  toVersion: string;
  action: 'updated' | 'installed' | 'rolled_back';
  timestamp: string;
  canRollback: boolean;
}

export interface JunkCategory {
  id: string;
  name: string;
  nameTr?: string;
  path: string;
  description: string;
  descriptionTr?: string;
  whatItRemoves?: string;
  whatItRemovesTr?: string;
  safeNote?: string;
  safeNoteTr?: string;
  sizeMB: number;
  fileCount: number;
  risk: RiskLevel;
  selected: boolean;
  cleaned: boolean;
  lastCleaned?: string;
}

export interface OptimizationItem {
  id: string;
  name: string;
  nameTr?: string;
  category: 'startup' | 'service' | 'cache' | 'power';
  impact: 'high' | 'medium' | 'low';
  memorySavedMB: number;
  description: string;
  descriptionTr?: string;
  benefitNote?: string;
  benefitNoteTr?: string;
  enabled: boolean;
}

export interface RestorePoint {
  id: string;
  label: string;
  type: 'manual' | 'automatic' | 'pre_removal';
  createdAt: string;
  sizeMB: number;
  driverCount: number;
  windowsBuild: string;
  source: 'local' | 'cloud';
}

export interface ScheduleTask {
  id: string;
  title: string;
  type: 'daily_scan' | 'driver_audit' | 'junk_cleanup' | 'backup_check';
  frequency: 'daily' | 'weekly' | 'monthly';
  time: string;
  enabled: boolean;
  requireApproval: boolean;
  pendingApproval: boolean;
  lastRun?: string;
  nextRun: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  category: 'scan' | 'removal' | 'update' | 'cleanup' | 'backup' | 'scheduler' | 'sync' | 'ai' | 'system';
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  detail: string;
}

export interface AppNotification {
  id: string;
  timestamp: string;
  category: 'critical' | 'update' | 'scheduler' | 'backup' | 'system';
  title: string;
  message: string;
  read: boolean;
  actionTab?: NavTab;
}

export interface WidgetConfig {
  id: 'disk' | 'scan' | 'restore' | 'schedule' | 'optimization' | 'alerts';
  visible: boolean;
  order: number;
}

export interface AIRecommendation {
  summary: string;
  safetyVerdict: 'safe' | 'caution' | 'critical';
  recommendedOrder: string[];
  priorityInfs: string[];
  warnings: string[];
  optimizationTip: string;
  generatedAt: string;
}

export interface AIDriverExplanation {
  purpose: string;
  removalRisk: 'low' | 'medium' | 'high';
  lockedReason: string;
  commandAdvice: string;
  recommendation: string;
}

export interface AppSettings {
  language: LanguageCode;
  darkMode: boolean;
  theme: ThemePreset;
  density: 'comfortable' | 'compact';
  autoBackupEnabled: boolean;
  autoRestoreBeforeDelete: boolean;
  cloudSyncEnabled: boolean;
  offlineMode: boolean;
  voiceRemindersEnabled: boolean;
  voiceRate: number;
  browserNotificationsEnabled: boolean;
  notifyCritical: boolean;
  notifyUpdates: boolean;
  notifyScheduler: boolean;
  notifyBackup: boolean;
  defaultPreset: SelectionPreset;
  widgets: WidgetConfig[];
  widgetDockOpen: boolean;
}

export interface SystemHardwareInfo {
  detected: boolean;
  source: 'native_exe' | 'ps_import' | 'pnputil_txt' | 'browser_gpu' | 'sample';
  osName: string;
  osBuild: string;
  cpu: string;
  motherboard: string;
  gpus: { name: string; driverVersion: string; vendor: string }[];
  detectedAt: string;
}

export interface WorkspaceSnapshot {
  settings: AppSettings;
  lastScanAt: string;
  scanCount: number;
  totalReclaimedMB: number;
  removedDriverCount: number;
  restorePoints: RestorePoint[];
  schedules: ScheduleTask[];
  updateHistory: UpdateHistoryEntry[];
  activityLogs: ActivityLog[];
  updatedAt?: string;
}

export interface RegistryBackupEntry {
  fileName: string;
  folderName: string;
  backupFile: string;
  sizeBytes: number;
  createdAt: string;
}

export interface OperationSummary {
  scanned: number;
  skipped: number;
  errors: number;
  modified: number;
  timedOut?: boolean;
  cancelled?: boolean;
  durationMs?: number;
}

export interface SystemReportSchema {
  schemaVersion: 1;
  generatedAt: string;
  system: {
    osName: string;
    osBuild: string;
    cpu: string;
    motherboard: string;
    gpus: Array<{ name: string; driverVersion: string; vendor: string }>;
  };
  boundInfs: string[];
  pnputilText: string;
}

declare global {
  interface Window {
    winsweepNative?: {
      isDesktop: boolean;
      detectSystem: (options?: { requestId?: string; forceRefresh?: boolean }) => Promise<{
        ok: boolean;
        cached?: boolean;
        cancelled?: boolean;
        summary?: OperationSummary;
        system?: {
          osName: string;
          osBuild: string;
          cpu: string;
          motherboard: string;
          gpus: { name: string; driverVersion: string; vendor: string }[];
          pnputilText: string;
          boundInfs?: string[];
          junkSizes?: Record<string, { sizeMB: number; fileCount: number }>;
        };
        error?: string;
      }>;
      removeNative: (
        infName: string,
        execute?: boolean,
        force?: boolean,
        options?: { requestId?: string }
      ) => Promise<{
        ok: boolean;
        dryRun?: boolean;
        blocked?: boolean;
        output?: string;
        error?: string;
        errorType?: string;
        inUse?: boolean;
        usedForce?: boolean;
        summary?: OperationSummary;
      }>;
      scanRegistry: (options?: { requestId?: string; timeoutMs?: number }) => Promise<{
        ok: boolean;
        cancelled?: boolean;
        summary?: OperationSummary;
        keys?: Array<{
          keyPath: string;
          clsid: string;
          displayName: string;
          keyType: RegistryKeyType;
          architecture: '64-bit' | '32-bit';
          provider: string;
          missingTarget: string;
          driverVerifiedRemoved?: boolean;
        }>;
        error?: string;
      }>;
      removeRegistry: (
        keyPaths: string[],
        execute?: boolean,
        options?: { requestId?: string }
      ) => Promise<{
        ok: boolean;
        dryRun?: boolean;
        removed: string[];
        failed: Array<{ keyPath: string; error: string }>;
        previewed?: string[];
        backupDir?: string;
        error?: string;
        summary?: OperationSummary;
      }>;
      listRegistryBackups?: () => Promise<{
        ok: boolean;
        backups: RegistryBackupEntry[];
        error?: string;
        summary?: OperationSummary;
      }>;
      restoreRegistry?: (
        backupFile: string,
        execute?: boolean,
        options?: { requestId?: string }
      ) => Promise<{
        ok: boolean;
        dryRun?: boolean;
        restoredFile?: string;
        error?: string;
        errorType?: string;
        summary?: OperationSummary;
      }>;
      createRestorePoint?: (label?: string) => Promise<{ ok: boolean; error?: string; errorType?: string }>;
      cancelOperation?: (requestId?: string) => Promise<{ ok: boolean; cancelled?: number }>;
    };
  }
}
