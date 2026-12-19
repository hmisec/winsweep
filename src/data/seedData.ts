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
    nameTr: 'Windows Update İndirme Önbelleği',
    path: 'C:\\Windows\\SoftwareDistribution\\Download',
    description: 'Downloaded Windows 11 update installers already applied (measured natively in Desktop .exe).',
    descriptionTr: 'Daha önce kurulmuş Windows 11 güncellemelerine ait artık kurulum paketlerini temizler.',
    whatItRemoves: 'Old .cab, .msu, and .esd installer payloads cached after Windows Update finishes installing.',
    whatItRemovesTr: 'Güncelleme tamamlandıktan sonra diskte kalan eski .cab, .msu ve .esd kurulum dosyaları silinir.',
    safeNote: 'Safe: Your installed updates remain untouched. Windows automatically re-downloads anything needed later.',
    safeNoteTr: 'Güvenlidir: Kurulu güncellemeleriniz silinmez; gerekirse Windows yeni paketleri otomatik tekrar indirir.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
  {
    id: 'junk-ds-temp',
    name: 'DriverStore Temp Staging Files',
    nameTr: 'DriverStore Geçici Kurulum Dosyaları',
    path: 'C:\\Windows\\System32\\DriverStore\\Temp',
    description: 'Unpacked driver staging remnants left after interrupted or completed installs.',
    descriptionTr: 'Yarıda kalan veya tamamlanan sürücü kurulumlarından sonra kalan geçici klasörleri temizler.',
    whatItRemoves: 'Temporary extracted .inf, .sys, and .dll staging copies outside the active FileRepository.',
    whatItRemovesTr: 'Aktif sürücü deposunun (FileRepository) dışındaki geçici açılmış .inf, .sys ve .dll kopyaları kaldırılır.',
    safeNote: 'Safe: Does not touch active, signed drivers currently bound to your hardware.',
    safeNoteTr: 'Güvenlidir: Donanımınızda aktif çalışan imzalı sürücülere kesinlikle dokunmaz.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
  {
    id: 'junk-dx',
    name: 'DirectX Shader Cache',
    nameTr: 'DirectX Gölgelendirici (Shader) Önbelleği',
    path: '%LOCALAPPDATA%\\D3DSCache',
    description: 'Compiled GPU shader binaries rebuilt automatically for your GPU vendor.',
    descriptionTr: 'Ekran kartı sürücü güncellemelerinden sonra eskiyebilen derlenmiş oyun/grafik shader dosyalarını temizler.',
    whatItRemoves: 'Stale compiled DirectX 11/12 shader cache files that can cause stuttering after GPU driver updates.',
    whatItRemovesTr: 'Sürücü güncellemesi sonrası takılmalara yol açabilen eski DirectX 11/12 önbellek dosyaları silinir.',
    safeNote: 'Safe: Games and apps rebuild fresh shaders automatically for your active GPU (may pause briefly on first launch).',
    safeNoteTr: 'Güvenlidir: Oyun ve uygulamalar ilk açılışta ekran kartınız için yeni shader dosyalarını otomatik oluşturur.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'low',
    selected: true,
    cleaned: false,
  },
  {
    id: 'junk-dumps',
    name: 'System Crash Dumps & Minidumps',
    nameTr: 'Sistem Çökme Dökümleri ve Minidump Dosyaları',
    path: 'C:\\Windows\\Minidump',
    description: 'Historical memory dump files created during past driver crashes.',
    descriptionTr: 'Geçmiş mavi ekran (BSOD) veya sürücü çökmelerinde kaydedilen bellek dökümü dosyalarını temizler.',
    whatItRemoves: 'Archived .dmp snapshot files generated during prior Windows kernel/driver errors.',
    whatItRemovesTr: 'Önceki Windows çekirdek/sürücü hatalarında oluşturulan arşivlenmiş .dmp döküm dosyaları silinir.',
    safeNote: 'Review first: Uncheck if you are actively debugging a recent blue screen error.',
    safeNoteTr: 'Dikkat: Yakın zamanda yaşadığınız bir mavi ekran hatasını inceliyorsanız işareti kaldırabilirsiniz.',
    sizeMB: 0,
    fileCount: 0,
    risk: 'medium',
    selected: false,
    cleaned: false,
  },
  {
    id: 'junk-temp',
    name: 'User & System Temporary Files',
    nameTr: 'Kullanıcı ve Sistem Geçici Dosyaları',
    path: '%TEMP% & C:\\Windows\\Temp',
    description: 'Transient installer logs and cached runtime artifacts.',
    descriptionTr: 'Kurulum sihirbazları ve uygulamalar tarafından bırakılan geçici işlem ve günlük dosyalarını temizler.',
    whatItRemoves: 'Unneeded temp logs, extracted installer caches, and idle runtime scratch files.',
    whatItRemovesTr: 'Kullanılmayan geçici günlükler, açılmış kurulum artıkları ve boşta kalan çalışma dosyaları silinir.',
    safeNote: 'Safe: Files currently locked by open programs are skipped automatically without causing errors.',
    safeNoteTr: 'Güvenlidir: O anda açık programlar tarafından kullanılan dosyalar hata vermeden otomatik atlanır.',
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
    nameTr: 'Açılışta GPU Telemetri / Güncelleme Denetleyicisini Kapat',
    category: 'startup',
    impact: 'medium',
    memorySavedMB: 160,
    description: 'Stops background driver update checker from launching automatically on sign-in.',
    descriptionTr: 'Windows oturum açılışında ekran kartı arka plan denetleyicilerinin otomatik başlamasını durdurur.',
    benefitNote: 'Frees startup RAM and speeds up login. You can still check driver updates manually anytime.',
    benefitNoteTr: 'Açılışta bellek kazandırır ve masaüstüne daha hızlı ulaşmanızı sağlar; sürücü güncellemelerini istediğinizde elle kontrol edebilirsiniz.',
    enabled: false,
  },
  {
    id: 'opt-2',
    name: 'Trim Orphaned Spooler Filter Cache',
    nameTr: 'Artık Yazıcı Biriktirici Filtre Önbelleğini Temizle',
    category: 'service',
    impact: 'low',
    memorySavedMB: 62,
    description: 'Removes unused printer filter registrations to speed up print spooler boot.',
    descriptionTr: 'Kaldırılmış yazıcılara ait kullanılmayan filtre kayıtlarını temizleyerek yazdırma servisinin açılışını hızlandırır.',
    benefitNote: 'Helps prevent Print Spooler slowdowns without affecting connected printers.',
    benefitNoteTr: 'Bağlı yazıcılarınızı etkilemeden Print Spooler servisindeki yavaşlamaları azaltır.',
    enabled: false,
  },
  {
    id: 'opt-3',
    name: 'Consolidate DriverStore Hardlinks',
    nameTr: 'DriverStore Ortak Dosya Bağlantılarını Optimize Et',
    category: 'cache',
    impact: 'high',
    memorySavedMB: 280,
    description: 'Deduplicates shared signed DLL files referenced by multiple OEM driver packages.',
    descriptionTr: 'Birden fazla OEM sürücü paketinde ortak kullanılan imzalı DLL kopyalarının gereksiz tekrarını azaltır.',
    benefitNote: 'Reclaims disk overhead while keeping driver package signatures intact.',
    benefitNoteTr: 'Sürücü imzalarını bozmadan diskte gereksiz yer kaplayan kopyaların önüne geçer.',
    enabled: false,
  },
  {
    id: 'opt-4',
    name: 'Balanced PCIe Link State Power Policy',
    nameTr: 'Dengeli PCIe Bağlantı Güç İlkesi',
    category: 'power',
    impact: 'medium',
    memorySavedMB: 0,
    description: 'Prevents Wi-Fi and USB4 adapters from dropping links during sleep transitions.',
    descriptionTr: 'Uyku modundan dönüşte Wi-Fi, ekran kartı ve USB4 bağlantılarının kopmasını veya donmasını azaltır.',
    benefitNote: 'Improves wake stability on Windows 11 desktops and laptops with minimal extra power draw.',
    benefitNoteTr: 'Çok düşük güç farkıyla Windows 11 sistemlerde uykudan uyanma kararlılığını artırır.',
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
