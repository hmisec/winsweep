import type {
  DriverItem,
  OperationSummary,
  RegistryKeyItem,
  SystemHardwareInfo,
  SystemReportSchema,
} from '../types/app';

export const CRITICAL_DRIVER_CLASSES = [
  'disk',
  'diskdrive',
  'storage',
  'scsiadapter',
  'hdc',
  'chipset',
  'securitydevices',
  'processor',
  'volume',
  'keyboard',
  'mouse',
  'net',
  'firmware',
  'computer',
];

const CORE_WINDOWS_BINARY_RE =
  /\\Windows\\(?:(?:System32|SysWOW64)\\(?!DriverStore\\FileRepository\\|drivers\\)|WinSxS\\|Boot\\|servicing\\|SystemApps\\|ImmersiveControlPanel\\|Globalization\\|Fonts\\)|\\Program Files\\WindowsApps\\/i;

const SENSITIVE_KEY_RE =
  /^(user(name)?|hostname|computername|serial(number)?|biosserial|uuid|guid|mac(address)?|ip(address)?|sid|token|password|passwd|secret|apikey|api_key|email|productkey|licensekey|env|environment|wifi|ssid|domain|workgroup|account)$/i;

const USER_PROFILE_PATH_RE = /([A-Za-z]:\\Users\\)([^\\/\r\n"']+)/gi;

export const POWERSHELL_SYSTEM_EXPORT_CMD = `$ErrorActionPreference = 'SilentlyContinue'; $os = Get-CimInstance Win32_OperatingSystem; $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1; $gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = [string]$_.Name; driverVersion = [string]$_.DriverVersion; vendor = [string]$_.AdapterCompatibility } }); $devOut = (pnputil.exe /enum-devices /connected | Out-String); $bound = @([regex]::Matches($devOut, '(?:Driver Name|Sürücü Adı)\\s*:\\s*(oem\\d+\\.inf)', 'IgnoreCase') | ForEach-Object { $_.Groups[1].Value.ToLowerInvariant() } | Select-Object -Unique); $out = [ordered]@{ schemaVersion = 1; generatedAt = (Get-Date).ToUniversalTime().ToString('o'); System = [ordered]@{ osName = [string]$os.Caption; osBuild = [string]$os.BuildNumber; cpu = [string]$cpu.Name; motherboard = 'Not queried'; gpus = $gpus }; boundInfs = $bound; pnputilText = (pnputil.exe /enum-drivers | Out-String) }; $dest = [System.IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'winsweep-system.json'); $out | ConvertTo-Json -Depth 5 | Out-File -LiteralPath $dest -Encoding utf8; Write-Host ('Saved to ' + $dest) -ForegroundColor Green`;

export const POWERSHELL_REGISTRY_EXPORT_CMD = `$ErrorActionPreference = 'SilentlyContinue'
$roots = @(
  @{ Path = 'HKLM:\\SOFTWARE\\Classes\\CLSID'; Hive = 'HKLM\\SOFTWARE\\Classes\\CLSID'; Kind = 'CLSID'; Arch = '64-bit' },
  @{ Path = 'HKLM:\\SOFTWARE\\WOW6432Node\\Classes\\CLSID'; Hive = 'HKLM\\SOFTWARE\\WOW6432Node\\Classes\\CLSID'; Kind = 'CLSID'; Arch = '32-bit' },
  @{ Path = 'HKLM:\\SOFTWARE\\Classes\\TypeLib'; Hive = 'HKLM\\SOFTWARE\\Classes\\TypeLib'; Kind = 'TypeLib'; Arch = '64-bit' },
  @{ Path = 'HKLM:\\SOFTWARE\\Classes\\AppID'; Hive = 'HKLM\\SOFTWARE\\Classes\\AppID'; Kind = 'AppID'; Arch = '64-bit' }
)
$driverHints = 'DriverStore|FileRepository|System32\\\\drivers|AMD|Radeon|ATICL|NVIDIA|nv_|Intel|igfx|Realtek|rtk|Razer|Logitech|Corsair|Nahimic|SteelSeries|Elgato|ASMedia'
$protectedPaths = '\\\\Windows\\\\(?:(?:System32|SysWOW64)\\\\(?!DriverStore\\\\FileRepository\\\\|drivers\\\\)|WinSxS\\\\|Boot\\\\|servicing\\\\|SystemApps\\\\)'
$results = @()
foreach ($root in $roots) {
  if (-not (Test-Path -LiteralPath $root.Path)) { continue }
  Get-ChildItem -LiteralPath $root.Path -ErrorAction SilentlyContinue | ForEach-Object {
    $guid = $_.PSChildName
    if ($guid -notmatch '^\\{[0-9A-Fa-f\\-]{36}\\}$') { return }
    $inproc = Join-Path -Path $_.PSPath -ChildPath 'InprocServer32'
    $local = Join-Path -Path $_.PSPath -ChildPath 'LocalServer32'
    $targetPath = $null
    if (Test-Path -LiteralPath $inproc) { $targetPath = (Get-ItemProperty -LiteralPath $inproc -ErrorAction SilentlyContinue).'(default)' }
    elseif (Test-Path -LiteralPath $local) { $targetPath = (Get-ItemProperty -LiteralPath $local -ErrorAction SilentlyContinue).'(default)' }
    if (-not $targetPath) { return }
    $clean = ([string]$targetPath -replace '^"([^"]+)".*$','$1' -replace '\\s+[-/].*$','').Trim()
    if ($clean -match $protectedPaths) { return }
    if ($clean -notmatch $driverHints) { return }
    $expanded = [Environment]::ExpandEnvironmentVariables($clean)
    if ($expanded -and ($expanded -match '^[A-Za-z]:\\\\') -and -not (Test-Path -LiteralPath $expanded)) {
      $results += [ordered]@{
        keyPath = "$($root.Hive)\\$guid"
        clsid = $guid
        keyType = if ($root.Kind -eq 'CLSID' -and [string]$targetPath -match 'Inproc|LocalServer') { 'COM' } else { $root.Kind }
        architecture = $root.Arch
        missingTarget = $expanded
        displayName = [string](Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue).'(default)'
      }
    }
  }
}
$dest = [System.IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'winsweep-registry.json')
$results | ConvertTo-Json -Depth 4 | Out-File -LiteralPath $dest -Encoding utf8
Write-Host "Found $($results.Count) orphaned driver CLSID/COM keys. Saved to $dest" -ForegroundColor Green`;

export function stripBom(text: string): string {
  return typeof text === 'string' ? text.replace(/^\uFEFF/, '') : '';
}

export function isCriticalDriverClass(className: string): boolean {
  const lower = String(className || '').toLowerCase();
  return CRITICAL_DRIVER_CLASSES.some((c) => lower.includes(c));
}

export function isProtectedWindowsBinaryPath(rawPath: string): boolean {
  const normalized = String(rawPath || '')
    .replace(/^\\\\\?\\UNC\\/i, '\\\\')
    .replace(/^\\\\\?\\([A-Za-z]:\\)/, '$1')
    .replace(/\//g, '\\');
  return CORE_WINDOWS_BINARY_RE.test(normalized);
}

/**
 * Escapes arbitrary strings for safe inclusion inside PowerShell single-quoted literals.
 * Strips control/null characters to prevent script injection or log spoofing.
 */
export function escapePowerShellSingleQuote(value: unknown): string {
  return String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/'/g, "''");
}

function redactUserProfilePath(value: string): string {
  return value.replace(USER_PROFILE_PATH_RE, '$1<USER>');
}

function clipText(value: unknown, maxLen = 240): string {
  return redactUserProfilePath(
    String(value ?? '')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, '')
      .trim()
  ).slice(0, maxLen);
}

/**
 * Recursively checks whether an unknown object contains any disallowed sensitive keys.
 */
export function findSensitiveKeys(input: unknown, prefix = ''): string[] {
  const found: string[] = [];
  if (!input || typeof input !== 'object') return found;
  if (Array.isArray(input)) {
    input.forEach((item, idx) => {
      found.push(...findSensitiveKeys(item, `${prefix}[${idx}]`));
    });
    return found;
  }
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    const pathKey = prefix ? `${prefix}.${key}` : key;
    if (SENSITIVE_KEY_RE.test(key)) {
      found.push(pathKey);
    }
    if (val && typeof val === 'object') {
      found.push(...findSensitiveKeys(val, pathKey));
    }
  }
  return found;
}

/**
 * Validates and sanitizes an arbitrary `winsweep-system.json` payload into a strict,
 * minimal schema free of sensitive user/machine identifiers (serials, SIDs, hostnames, IPs, emails).
 */
export function sanitizeSystemReport(raw: unknown): SystemReportSchema {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const sysRaw =
    obj.System && typeof obj.System === 'object' && !Array.isArray(obj.System)
      ? (obj.System as Record<string, unknown>)
      : obj.system && typeof obj.system === 'object' && !Array.isArray(obj.system)
      ? (obj.system as Record<string, unknown>)
      : {};

  const gpusInput = Array.isArray(sysRaw.gpus)
    ? sysRaw.gpus
    : Array.isArray(sysRaw.GPUs)
    ? sysRaw.GPUs
    : [];

  const gpus = gpusInput
    .filter((g): g is Record<string, unknown> => Boolean(g) && typeof g === 'object' && !Array.isArray(g))
    .slice(0, 16)
    .map((g) => ({
      name: clipText(g.name ?? g.Name ?? 'Unknown GPU', 160),
      driverVersion: clipText(g.driverVersion ?? g.DriverVersion ?? 'Unknown', 80),
      vendor: clipText(g.vendor ?? g.AdapterCompatibility ?? 'Unknown', 80),
    }));

  const boundRaw = Array.isArray(obj.boundInfs) ? obj.boundInfs : [];
  const boundInfs = Array.from(
    new Set(
      boundRaw
        .map((x) => String(x ?? '').trim().toLowerCase())
        .filter((x) => /^oem\d+\.inf$/i.test(x))
    )
  ).slice(0, 2000);

  const pnputilRaw = typeof obj.pnputilText === 'string'
    ? obj.pnputilText
    : typeof obj.Pnputil === 'string'
    ? obj.Pnputil
    : '';

  const rawDate = typeof obj.generatedAt === 'string' ? obj.generatedAt.trim() : '';
  const parsedDate = rawDate && !Number.isNaN(Date.parse(rawDate)) ? new Date(rawDate).toISOString() : new Date().toISOString();

  return {
    schemaVersion: 1,
    generatedAt: parsedDate,
    system: {
      osName: clipText(sysRaw.osName ?? sysRaw.OS ?? 'Windows 11', 120) || 'Windows 11',
      osBuild: clipText(sysRaw.osBuild ?? sysRaw.Build ?? 'Detected', 64) || 'Detected',
      cpu: clipText(sysRaw.cpu ?? sysRaw.CPU ?? 'Unknown CPU', 160) || 'Unknown CPU',
      motherboard: clipText(sysRaw.motherboard ?? sysRaw.Board ?? 'Unknown', 120) || 'Unknown',
      gpus,
    },
    boundInfs,
    pnputilText: redactUserProfilePath(pnputilRaw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, '')).slice(
      0,
      4 * 1024 * 1024
    ),
  };
}

/**
 * Builds a clean, schema-compliant `winsweep-system.json` report string ready for export.
 */
export function buildSystemReport(input: unknown): string {
  const report = sanitizeSystemReport(input);
  return JSON.stringify(report, null, 2);
}

/**
 * Attempts real GPU vendor/model detection via WebGL in the browser preview
 * so an AMD user immediately sees AMD rather than unknown/generic hardware.
 */
export function detectBrowserGpu(): { name: string; vendor: string } | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const webgl = gl as WebGLRenderingContext;
    const ext = webgl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return null;
    const renderer = String(webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    const vendorRaw = String(webgl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
    if (!renderer) return null;

    let cleanName = renderer;
    const angleMatch = renderer.match(/ANGLE\s*\(([^,]+),\s*([^,(]+)/i);
    if (angleMatch) {
      cleanName = angleMatch[2].trim();
    }

    const lower = `${vendorRaw} ${renderer}`.toLowerCase();
    const vendor =
      lower.includes('amd') || lower.includes('radeon') || lower.includes('ati')
        ? 'AMD'
        : lower.includes('nvidia') || lower.includes('geforce') || lower.includes('rtx') || lower.includes('gtx')
        ? 'NVIDIA'
        : lower.includes('intel') || lower.includes('iris') || lower.includes('arc')
        ? 'Intel'
        : vendorRaw || 'Unknown';

    return { name: cleanName, vendor };
  } catch {
    return null;
  }
}

function parseDriverBlock(block: string, index: number, boundSet: Set<string>): DriverItem | null {
  const infMatch = block.match(/(?:Published Name|Yayımlanan Ad|Published name)\s*:\s*(oem\d+\.inf)/i);
  if (!infMatch) return null;

  const origMatch = block.match(/(?:Original Name|Özgün Ad|Original name)\s*:\s*(.+)/i);
  const provMatch = block.match(/(?:Provider Name|Sağlayıcı Adı|Provider name)\s*:\s*(.+)/i);
  const classMatch = block.match(/(?:Class Name|Sınıf Adı|Class name)\s*:\s*(.+)/i);
  const verMatch = block.match(/(?:Driver Version|Sürücü Sürümü|Driver version)\s*:\s*([0-9./\-]+)\s*([0-9.]+)?/i);
  const signerMatch = block.match(/(?:Signer Name|İmzalayan Adı|Signer name)\s*:\s*(.+)/i);

  const infName = infMatch[1].trim().toLowerCase();
  const originalName = origMatch ? origMatch[1].trim().slice(0, 512) : infName;
  const provider = provMatch ? provMatch[1].trim().slice(0, 200) : 'Unknown Provider';
  const className = classMatch ? classMatch[1].trim().slice(0, 120) : 'System';
  const date = verMatch && verMatch[1] ? verMatch[1].trim() : 'Unknown';
  const version = verMatch && verMatch[2] ? verMatch[2].trim() : verMatch ? verMatch[1].trim() : 'Unknown';
  const signedBy = signerMatch ? signerMatch[1].trim().slice(0, 200) : 'Microsoft Windows';

  const critical = isCriticalDriverClass(className);
  const isBound = boundSet.has(infName);

  return {
    id: `real-${infName}-${index}`,
    infName,
    originalName,
    provider,
    className,
    version,
    date,
    sizeMB: 0,
    status: critical || isBound ? 'active' : 'orphaned',
    risk: critical ? 'high' : isBound ? 'medium' : 'low',
    locked: critical || isBound,
    lockReason: critical
      ? 'Core boot/system device class detected from your Windows 11 export.'
      : isBound
      ? 'Currently bound to a connected PnP device on this PC.'
      : undefined,
    driverStorePath: `C:\\Windows\\System32\\DriverStore\\FileRepository\\${originalName}`,
    signedBy,
    leftoverFiles: [`C:\\Windows\\INF\\${infName}`],
    registryKeys: [],
    description: isBound
      ? `Active driver currently bound to hardware on your PC (${provider}).`
      : 'Driver package detected from your real Windows 11 pnputil /enum-drivers export.',
    hardwareId: `INF\\${infName.toUpperCase()}`,
  };
}

/**
 * Parses real output from `pnputil /enum-drivers` (English or Turkish Windows 11).
 */
export function parsePnputilOutput(rawText: string, boundInfs: string[] = []): DriverItem[] {
  if (typeof rawText !== 'string') return [];
  const cleaned = stripBom(rawText);
  if (!cleaned.trim()) return [];
  const boundSet = new Set(
    (Array.isArray(boundInfs) ? boundInfs : []).map((x) => String(x || '').trim().toLowerCase())
  );
  const blocks = cleaned.split(/\r?\n\s*\r?\n/).filter((b) => b.trim().length > 0);
  const parsed: DriverItem[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const item = parseDriverBlock(blocks[i], i, boundSet);
    if (item) parsed.push(item);
  }

  return parsed;
}

/**
 * Non-blocking, cancellable, timeout-aware parser for large `pnputil /enum-drivers` dumps.
 */
export async function parsePnputilOutputAsync(
  rawText: string,
  boundInfs: string[] = [],
  options: { signal?: AbortSignal; timeoutMs?: number; chunkSize?: number } = {}
): Promise<{ drivers: DriverItem[]; summary: OperationSummary }> {
  const start = Date.now();
  const summary: OperationSummary = {
    scanned: 0,
    skipped: 0,
    errors: 0,
    modified: 0,
    timedOut: false,
    cancelled: false,
    durationMs: 0,
  };

  if (typeof rawText !== 'string') {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return { drivers: [], summary };
  }

  const cleaned = stripBom(rawText);
  if (!cleaned.trim()) {
    summary.durationMs = Date.now() - start;
    return { drivers: [], summary };
  }

  const boundSet = new Set(
    (Array.isArray(boundInfs) ? boundInfs : []).map((x) => String(x || '').trim().toLowerCase())
  );
  const blocks = cleaned.split(/\r?\n\s*\r?\n/).filter((b) => b.trim().length > 0);
  const chunkSize = Number.isFinite(options.chunkSize) ? Math.max(10, Number(options.chunkSize)) : 100;
  const deadline = Number.isFinite(options.timeoutMs) ? start + Math.max(1, Number(options.timeoutMs)) : Infinity;
  const drivers: DriverItem[] = [];

  for (let i = 0; i < blocks.length; i++) {
    if (options.signal?.aborted) {
      summary.cancelled = true;
      break;
    }
    if (Date.now() > deadline) {
      summary.timedOut = true;
      break;
    }
    summary.scanned += 1;
    const item = parseDriverBlock(blocks[i], i, boundSet);
    if (item) {
      drivers.push(item);
    } else {
      summary.skipped += 1;
    }
    if ((i + 1) % chunkSize === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  summary.durationMs = Date.now() - start;
  return { drivers, summary };
}

/**
 * Parses either a `winsweep-system.json` report OR a raw `pnputil /enum-drivers` `.txt` dump.
 * Safely strips UTF-8 BOM (PowerShell 5.1), redacts sensitive fields, and never throws on corrupt input.
 */
export function parseSystemImport(rawText: string): {
  drivers: DriverItem[];
  systemInfo: Partial<SystemHardwareInfo> | null;
  summary: OperationSummary;
} {
  const start = Date.now();
  const summary: OperationSummary = {
    scanned: 0,
    skipped: 0,
    errors: 0,
    modified: 0,
    durationMs: 0,
  };

  if (typeof rawText !== 'string') {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return { drivers: [], systemInfo: null, summary };
  }

  const trimmed = stripBom(rawText).trim();
  if (!trimmed) {
    summary.durationMs = Date.now() - start;
    return { drivers: [], systemInfo: null, summary };
  }

  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        summary.errors = 1;
        summary.durationMs = Date.now() - start;
        return { drivers: [], systemInfo: null, summary };
      }
      const hasSystem = Boolean(
        (json as Record<string, unknown>).System || (json as Record<string, unknown>).system
      );
      const report = sanitizeSystemReport(json);
      const drivers = parsePnputilOutput(report.pnputilText, report.boundInfs);
      summary.scanned = drivers.length;
      const systemInfo: Partial<SystemHardwareInfo> | null = hasSystem
        ? {
            detected: true,
            source: 'ps_import',
            osName: report.system.osName,
            osBuild: report.system.osBuild,
            cpu: report.system.cpu,
            motherboard: report.system.motherboard,
            gpus: report.system.gpus,
            detectedAt: report.generatedAt,
          }
        : null;
      summary.durationMs = Date.now() - start;
      return { drivers, systemInfo, summary };
    } catch {
      // Corrupt or truncated JSON — record parse error and safely attempt raw pnputil fallback
      summary.errors += 1;
    }
  }

  const drivers = parsePnputilOutput(trimmed);
  summary.scanned = drivers.length;
  summary.durationMs = Date.now() - start;
  return {
    drivers,
    systemInfo: null,
    summary,
  };
}

export async function parseSystemImportAsync(
  rawText: string,
  options: { signal?: AbortSignal; timeoutMs?: number; chunkSize?: number } = {}
): Promise<{
  drivers: DriverItem[];
  systemInfo: Partial<SystemHardwareInfo> | null;
  summary: OperationSummary;
}> {
  const start = Date.now();
  if (typeof rawText !== 'string') {
    return {
      drivers: [],
      systemInfo: null,
      summary: { scanned: 0, skipped: 0, errors: 1, modified: 0, durationMs: Date.now() - start },
    };
  }

  const trimmed = stripBom(rawText).trim();
  if (!trimmed) {
    return {
      drivers: [],
      systemInfo: null,
      summary: { scanned: 0, skipped: 0, errors: 0, modified: 0, durationMs: Date.now() - start },
    };
  }

  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        const hasSystem = Boolean(
          (json as Record<string, unknown>).System || (json as Record<string, unknown>).system
        );
        const report = sanitizeSystemReport(json);
        const parsed = await parsePnputilOutputAsync(report.pnputilText, report.boundInfs, options);
        const systemInfo: Partial<SystemHardwareInfo> | null = hasSystem
          ? {
              detected: true,
              source: 'ps_import',
              osName: report.system.osName,
              osBuild: report.system.osBuild,
              cpu: report.system.cpu,
              motherboard: report.system.motherboard,
              gpus: report.system.gpus,
              detectedAt: report.generatedAt,
            }
          : null;
        return { drivers: parsed.drivers, systemInfo, summary: parsed.summary };
      }
    } catch {
      const fallback = await parsePnputilOutputAsync(trimmed, [], options);
      fallback.summary.errors += 1;
      return { drivers: fallback.drivers, systemInfo: null, summary: fallback.summary };
    }
  }

  const fallback = await parsePnputilOutputAsync(trimmed, [], options);
  return { drivers: fallback.drivers, systemInfo: null, summary: fallback.summary };
}

function sanitizeCommentText(text: string): string {
  return String(text || '').replace(/[\r\n\x00-\x1F\x7F]+/g, ' ').trim().slice(0, 180);
}

/**
 * Generates a runnable elevated PowerShell script for removing selected driver packages via pnputil.
 * Safe by default: runs in DRY-RUN preview mode unless `-Execute` switch is explicitly provided,
 * omits `/force` by default, blocks critical device classes, and escapes all text literals.
 */
export function generateRemovalScript(
  drivers: DriverItem[],
  createRestorePoint: boolean,
  includeForce = false,
  defaultDryRun = true
): string {
  const safeDrivers = (Array.isArray(drivers) ? drivers : []).filter(
    (d) =>
      d &&
      typeof d.infName === 'string' &&
      /^oem\d+\.inf$/i.test(d.infName.trim()) &&
      d.risk !== 'high' &&
      d.status !== 'active' &&
      !isCriticalDriverClass(d.className)
  );

  const lines = [
    '# WinSweep Driver Studio - Generated Windows 11 Driver Removal Script',
    '# Safe default: previews changes (DRY-RUN). Pass -Execute in an elevated PowerShell window to apply.',
    'param(',
    defaultDryRun ? '    [switch]$Execute' : '    [switch]$DryRun',
    ')',
    '',
    '$ErrorActionPreference = "Continue"',
    defaultDryRun ? '$isDryRun = -not $Execute.IsPresent' : '$isDryRun = $DryRun.IsPresent',
    '',
    'if (-not $isDryRun -and -not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {',
    '    Write-Error "Please run PowerShell as Administrator when using -Execute."',
    '    exit 1',
    '}',
    '',
    'if ($isDryRun) {',
    '    Write-Host "[DRY-RUN] Preview mode enabled. No driver packages will be removed." -ForegroundColor Cyan',
    '}',
    '',
  ];

  if (createRestorePoint) {
    lines.push(
      'if (-not $isDryRun) {',
      '    Write-Host "Creating System Restore Point..." -ForegroundColor Cyan',
      '    try {',
      '        Enable-ComputerRestore -Drive "$env:SystemDrive\\"',
      '        Checkpoint-Computer -Description \'WinSweep Driver Removal Backup\' -RestorePointType \'DEVICE_DRIVER_INSTALL\'',
      '        Write-Host "Restore point created." -ForegroundColor Green',
      '    } catch {',
      '        Write-Warning "Restore point skipped: $($_.Exception.Message)"',
      '    }',
      '}',
      ''
    );
  }

  lines.push(
    `$scanned = ${safeDrivers.length}; $modified = 0; $errors = 0; $skipped = 0`,
    `Write-Host "Processing $scanned selected driver package(s)..." -ForegroundColor Yellow`,
    ''
  );

  for (const d of safeDrivers) {
    const safeInf = d.infName.trim().toLowerCase();
    const safeName = sanitizeCommentText(d.originalName);
    const safeProvider = sanitizeCommentText(d.provider);
    const safeVer = sanitizeCommentText(d.version);
    const infLiteral = escapePowerShellSingleQuote(safeInf);
    const forceArg = includeForce ? ", '/force'" : '';
    lines.push(
      `# ${safeName} (${safeProvider} v${safeVer})`,
      `$inf = '${infLiteral}'`,
      `$pnpArgs = @('/delete-driver', $inf, '/uninstall'${forceArg})`,
      `if ($isDryRun) {`,
      `    Write-Host "[DRY-RUN] Would run: pnputil.exe $($pnpArgs -join ' ')"`,
      `    $skipped++`,
      `} else {`,
      `    Write-Host "Removing $inf..."`,
      `    & pnputil.exe @pnpArgs`,
      `    if ($LASTEXITCODE -eq 0) { $modified++ } else { $errors++ }`,
      `}`,
      ''
    );
  }

  lines.push(
    'Write-Host "Summary — Scanned: $scanned | Skipped: $skipped | Errors: $errors | Modified: $modified" -ForegroundColor Green'
  );
  return lines.join('\n');
}

function inferVendorFromPath(text: string): string {
  const lower = String(text || '').toLowerCase();
  if (lower.includes('amd') || lower.includes('radeon') || lower.includes('aticl')) return 'AMD';
  if (lower.includes('nvidia') || lower.includes('nv_')) return 'NVIDIA';
  if (lower.includes('intel') || lower.includes('igfx')) return 'Intel';
  if (lower.includes('realtek') || lower.includes('rtk')) return 'Realtek';
  if (lower.includes('razer')) return 'Razer';
  if (lower.includes('logitech')) return 'Logitech';
  if (lower.includes('corsair')) return 'Corsair';
  if (lower.includes('nahimic') || lower.includes('steelseries')) return 'Audio / Peripheral';
  if (lower.includes('driverstore') || lower.includes('system32\\drivers')) return 'Windows DriverStore';
  return 'Third-Party Driver';
}

const ALLOWED_REG_PREFIX =
  /^HKEY_LOCAL_MACHINE\\SOFTWARE\\(WOW6432Node\\)?Classes\\(CLSID|Interface|TypeLib|AppID)\\\{[0-9A-Fa-f-]{36}\}$|^HKLM\\SOFTWARE\\(WOW6432Node\\)?Classes\\(CLSID|Interface|TypeLib|AppID)\\\{[0-9A-Fa-f-]{36}\}$/i;

export function normalizeRegistryKeyPath(keyPath: string): string {
  return String(keyPath || '').trim().replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM\\');
}

export function isSafeDriverRegistryKey(keyPath: string): boolean {
  return ALLOWED_REG_PREFIX.test(String(keyPath || '').trim());
}

/**
 * Parses either a `winsweep-registry.json` export or a `.reg` file containing CLSID/COM keys.
 */
export function parseRegistryImport(rawText: string): RegistryKeyItem[] {
  if (typeof rawText !== 'string') return [];
  const trimmed = stripBom(rawText).trim();
  if (!trimmed) return [];
  const now = new Date().toISOString();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map((entry, i): RegistryKeyItem | null => {
          const rawKey = String(entry.keyPath || entry.KeyPath || '').trim();
          const normKey = normalizeRegistryKeyPath(rawKey);
          if (!isSafeDriverRegistryKey(normKey)) return null;
          const missingTarget = String(
            entry.missingTarget || entry.MissingTarget || 'Referenced binary not found on disk'
          );
          if (isProtectedWindowsBinaryPath(missingTarget)) return null;
          const clsidMatch = normKey.match(/\{[0-9A-Fa-f-]{36}\}/);
          const clsid = String(entry.clsid || (clsidMatch ? clsidMatch[0] : ''));
          const displayName =
            String(entry.displayName || entry.DisplayName || '').trim() || `Orphaned ${clsid}`;
          const provider = String(entry.provider || inferVendorFromPath(`${displayName} ${missingTarget}`));
          const rawType = String(entry.keyType || '').toUpperCase();
          const keyType: RegistryKeyItem['keyType'] =
            rawType === 'TYPELIB'
              ? 'TypeLib'
              : rawType === 'INTERFACE'
              ? 'Interface'
              : rawType === 'APPID'
              ? 'AppID'
              : rawType === 'CLSID'
              ? 'CLSID'
              : 'COM';
          const isWow64 = normKey.toLowerCase().includes('wow6432node');
          const risk: RegistryKeyItem['risk'] =
            missingTarget.toLowerCase().includes('system32\\drivers') || keyType === 'AppID' ? 'medium' : 'low';

          return {
            id: `reg-${i}-${clsid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`,
            keyPath: normKey,
            clsid,
            displayName,
            keyType,
            architecture: isWow64 ? '32-bit' : '64-bit',
            provider,
            missingTarget,
            reason: 'Target DLL/EXE referenced by this COM/CLSID registration no longer exists on disk.',
            risk,
            detectedAt: now,
            removed: false,
          };
        })
        .filter((x): x is RegistryKeyItem => x !== null);
    } catch {
      // Fallback to .reg parser below
    }
  }

  // Parse standard Windows Registry Editor (.reg) blocks
  const matches = Array.from(
    trimmed.matchAll(/^\[(HKEY_LOCAL_MACHINE\\SOFTWARE\\(?:WOW6432Node\\)?Classes\\(CLSID|Interface|TypeLib|AppID)\\(\{[0-9A-Fa-f-]{36}\}))[^\]]*\]/gim)
  );
  const seen = new Set<string>();
  const items: RegistryKeyItem[] = [];

  for (const m of matches) {
    const keyPath = normalizeRegistryKeyPath(m[1]);
    if (seen.has(keyPath.toLowerCase()) || !isSafeDriverRegistryKey(keyPath)) continue;
    seen.add(keyPath.toLowerCase());
    const keyTypeRaw = m[2].toLowerCase();
    const keyType: RegistryKeyItem['keyType'] =
      keyTypeRaw === 'typelib'
        ? 'TypeLib'
        : keyTypeRaw === 'interface'
        ? 'Interface'
        : keyTypeRaw === 'appid'
        ? 'AppID'
        : 'CLSID';
    const clsid = m[3];
    items.push({
      id: `reg-imp-${items.length}-${clsid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`,
      keyPath,
      clsid,
      displayName: `Imported ${keyType} ${clsid}`,
      keyType,
      architecture: keyPath.toLowerCase().includes('wow6432node') ? '32-bit' : '64-bit',
      provider: inferVendorFromPath(keyPath),
      missingTarget: 'Verify target path before deleting (imported from .reg file)',
      reason: 'Imported from Windows .reg export; review before deletion.',
      risk: 'medium',
      detectedAt: now,
      removed: false,
    });
  }

  return items;
}

/**
 * Generates a Windows Registry Editor (.reg) backup/removal script that removes ONLY the selected
 * orphaned CLSID/COM driver keys safely (prefixed with "-" per .reg specification).
 */
export function generateRegistryRemovalReg(keys: RegistryKeyItem[]): string {
  const safeKeys = (Array.isArray(keys) ? keys : []).filter(
    (k) => k && isSafeDriverRegistryKey(k.keyPath) && !isProtectedWindowsBinaryPath(k.missingTarget)
  );
  const lines = [
    'Windows Registry Editor Version 5.00',
    '; WinSweep Driver Studio - Orphaned Driver CLSID/COM Removal File',
    `; Generated: ${new Date().toISOString()}`,
    '; Always create a System Restore Point or backup before importing.',
    '',
  ];
  for (const k of safeKeys) {
    const fullHive = k.keyPath.replace(/^HKLM\\/i, 'HKEY_LOCAL_MACHINE\\');
    lines.push(
      `; ${sanitizeCommentText(k.displayName)} (${sanitizeCommentText(k.provider)}) - Missing: ${sanitizeCommentText(k.missingTarget)}`
    );
    lines.push(`[-${fullHive}]`, '');
  }
  return lines.join('\r\n');
}

/**
 * Generates an elevated PowerShell script that defaults to DRY-RUN preview mode unless `-Execute`
 * is explicitly passed. Backs up each key to Desktop\WinSweep-RegBackup and verifies the backup
 * file is non-empty BEFORE deleting.
 */
export function generateRegistryBackupAndRemovePs1(
  keys: RegistryKeyItem[],
  defaultDryRun = true
): string {
  const safeKeys = (Array.isArray(keys) ? keys : []).filter(
    (k) => k && isSafeDriverRegistryKey(k.keyPath) && !isProtectedWindowsBinaryPath(k.missingTarget)
  );
  const lines = [
    '# WinSweep Driver Studio - Secure Registry Backup & Removal Script',
    '# Safe default: previews changes (DRY-RUN). Pass -Execute in an elevated PowerShell window to apply.',
    '# Creates and verifies a non-empty .reg backup of every key BEFORE deleting it.',
    'param(',
    defaultDryRun ? '    [switch]$Execute' : '    [switch]$DryRun',
    ')',
    '',
    '$ErrorActionPreference = "Stop"',
    defaultDryRun ? '$isDryRun = -not $Execute.IsPresent' : '$isDryRun = $DryRun.IsPresent',
    '',
    'if (-not $isDryRun -and -not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {',
    '    Write-Error "Please run PowerShell as Administrator when using -Execute."',
    '    exit 1',
    '}',
    '',
    '$backupDir = [System.IO.Path]::Combine([Environment]::GetFolderPath(\'Desktop\'), "WinSweep-RegBackup-$(Get-Date -Format yyyyMMdd-HHmmss)")',
    'if ($isDryRun) {',
    '    Write-Host "[DRY-RUN] Preview mode enabled. No registry keys will be modified." -ForegroundColor Cyan',
    '} else {',
    '    New-Item -ItemType Directory -Force -Path $backupDir | Out-Null',
    '    Write-Host "Backing up selected registry keys to: $backupDir" -ForegroundColor Cyan',
    '}',
    '',
    `$scanned = ${safeKeys.length}; $modified = 0; $skipped = 0; $errors = 0`,
    '',
  ];

  safeKeys.forEach((k, idx) => {
    const shortId = String(k.clsid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || String(idx + 1);
    const backupName = `key-${idx + 1}-${shortId}.reg`;
    const keyLiteral = escapePowerShellSingleQuote(k.keyPath);
    const bakNameLiteral = escapePowerShellSingleQuote(backupName);
    lines.push(
      `# ${sanitizeCommentText(k.displayName)} (${sanitizeCommentText(k.provider)})`,
      `$keyPath = '${keyLiteral}'`,
      `$bak = [System.IO.Path]::Combine($backupDir, '${bakNameLiteral}')`,
      `if ($isDryRun) {`,
      `    Write-Host "[DRY-RUN] Would backup and delete: $keyPath"`,
      `    $skipped++`,
      `} else {`,
      `    & reg.exe export $keyPath $bak /y`,
      `    if (($LASTEXITCODE -eq 0) -and (Test-Path -LiteralPath $bak) -and ((Get-Item -LiteralPath $bak).Length -gt 0)) {`,
      `        & reg.exe delete $keyPath /f`,
      `        if ($LASTEXITCODE -eq 0) { $modified++ } else { $errors++ }`,
      `    } else {`,
      `        Write-Warning "Backup failed for $keyPath; deletion skipped."`,
      `        $errors++`,
      `    }`,
      `}`,
      ''
    );
  });

  lines.push(
    'Write-Host "Summary — Scanned: $scanned | Skipped: $skipped | Errors: $errors | Modified: $modified" -ForegroundColor Green'
  );
  return lines.join('\n');
}
