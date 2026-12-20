import type { DriverItem, RegistryKeyItem, SystemHardwareInfo } from '../types/app';

export const POWERSHELL_SYSTEM_EXPORT_CMD = `$out = @{ System = @{ osName = (Get-CimInstance Win32_OperatingSystem).Caption; osBuild = (Get-CimInstance Win32_OperatingSystem).BuildNumber; cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name; gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = $_.Name; driverVersion = $_.DriverVersion; vendor = $_.AdapterCompatibility } }) }; pnputilText = (pnputil /enum-drivers | Out-String) }; $out | ConvertTo-Json -Depth 4 | Out-File "$env:USERPROFILE\\Desktop\\winsweep-system.json" -Encoding utf8; Write-Host "Saved to Desktop\\winsweep-system.json" -ForegroundColor Green`;

export const POWERSHELL_REGISTRY_EXPORT_CMD = `$roots = @(
  @{ Path = 'HKLM:\\SOFTWARE\\Classes\\CLSID'; Hive = 'HKLM\\SOFTWARE\\Classes\\CLSID'; Kind = 'CLSID'; Arch = '64-bit' },
  @{ Path = 'HKLM:\\SOFTWARE\\WOW6432Node\\Classes\\CLSID'; Hive = 'HKLM\\SOFTWARE\\WOW6432Node\\Classes\\CLSID'; Kind = 'CLSID'; Arch = '32-bit' },
  @{ Path = 'HKLM:\\SOFTWARE\\Classes\\TypeLib'; Hive = 'HKLM\\SOFTWARE\\Classes\\TypeLib'; Kind = 'TypeLib'; Arch = '64-bit' },
  @{ Path = 'HKLM:\\SOFTWARE\\Classes\\AppID'; Hive = 'HKLM\\SOFTWARE\\Classes\\AppID'; Kind = 'AppID'; Arch = '64-bit' }
)
$driverHints = 'DriverStore|FileRepository|System32\\\\drivers|AMD|Radeon|ATICL|NVIDIA|nv_|Intel|igfx|Realtek|rtk|Razer|Logitech|Corsair|Nahimic|SteelSeries|Elgato|ASMedia'
$results = @()
foreach ($root in $roots) {
  if (-not (Test-Path $root.Path)) { continue }
  Get-ChildItem $root.Path -ErrorAction SilentlyContinue | ForEach-Object {
    $guid = $_.PSChildName
    if ($guid -notmatch '^\\{[0-9A-Fa-f\\-]{36}\\}$') { return }
    $inproc = Join-Path $_.PSPath 'InprocServer32'
    $local = Join-Path $_.PSPath 'LocalServer32'
    $targetPath = $null
    if (Test-Path $inproc) { $targetPath = (Get-ItemProperty $inproc -ErrorAction SilentlyContinue).'(default)' }
    elseif (Test-Path $local) { $targetPath = (Get-ItemProperty $local -ErrorAction SilentlyContinue).'(default)' }
    if (-not $targetPath) { return }
    $clean = ($targetPath -replace '^"([^"]+)".*$','$1' -replace '\\s+[-/].*$','').Trim()
    if ($clean -notmatch $driverHints) { return }
    $expanded = [Environment]::ExpandEnvironmentVariables($clean)
    if ($expanded -and ($expanded -match '^[A-Za-z]:\\\\') -and -not (Test-Path $expanded)) {
      $results += @{
        keyPath = "$($root.Hive)\\$guid"
        clsid = $guid
        keyType = if ($root.Kind -eq 'CLSID' -and $targetPath -match 'Inproc|LocalServer') { 'COM' } else { $root.Kind }
        architecture = $root.Arch
        missingTarget = $expanded
        displayName = [string](Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).'(default)'
      }
    }
  }
}
$results | ConvertTo-Json -Depth 4 | Out-File "$env:USERPROFILE\\Desktop\\winsweep-registry.json" -Encoding utf8
Write-Host "Found $($results.Count) orphaned driver CLSID/COM keys. Saved to Desktop\\winsweep-registry.json" -ForegroundColor Green`;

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

/**
 * Parses real output from `pnputil /enum-drivers` (English or Turkish Windows 11).
 */
export function parsePnputilOutput(rawText: string, boundInfs: string[] = []): DriverItem[] {
  const boundSet = new Set(boundInfs.map((x) => x.toLowerCase()));
  const blocks = rawText.split(/\r?\n\s*\r?\n/).filter((b) => b.trim().length > 0);
  const parsed: DriverItem[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const infMatch = block.match(/(?:Published Name|Yayımlanan Ad|Published name)\s*:\s*(oem\d+\.inf)/i);
    if (!infMatch) continue;

    const origMatch = block.match(/(?:Original Name|Özgün Ad|Original name)\s*:\s*(.+)/i);
    const provMatch = block.match(/(?:Provider Name|Sağlayıcı Adı|Provider name)\s*:\s*(.+)/i);
    const classMatch = block.match(/(?:Class Name|Sınıf Adı|Class name)\s*:\s*(.+)/i);
    const verMatch = block.match(/(?:Driver Version|Sürücü Sürümü|Driver version)\s*:\s*([0-9./\-]+)\s*([0-9.]+)?/i);
    const signerMatch = block.match(/(?:Signer Name|İmzalayan Adı|Signer name)\s*:\s*(.+)/i);

    const infName = infMatch[1].trim().toLowerCase();
    const originalName = origMatch ? origMatch[1].trim() : infName;
    const provider = provMatch ? provMatch[1].trim() : 'Unknown Provider';
    const className = classMatch ? classMatch[1].trim() : 'System';
    const date = verMatch && verMatch[1] ? verMatch[1].trim() : 'Unknown';
    const version = verMatch && verMatch[2] ? verMatch[2].trim() : verMatch ? verMatch[1].trim() : 'Unknown';
    const signedBy = signerMatch ? signerMatch[1].trim() : 'Microsoft Windows';

    const lowerClass = className.toLowerCase();
    const isCriticalClass =
      lowerClass.includes('disk') ||
      lowerClass.includes('diskdrive') ||
      lowerClass.includes('storage') ||
      lowerClass.includes('scsiadapter') ||
      lowerClass.includes('hdc') ||
      lowerClass.includes('chipset') ||
      lowerClass.includes('securitydevices') ||
      lowerClass.includes('processor') ||
      lowerClass.includes('volume') ||
      lowerClass.includes('keyboard') ||
      lowerClass.includes('mouse');

    const isBound = boundSet.has(infName);

    parsed.push({
      id: `real-${infName}-${i}`,
      infName,
      originalName,
      provider,
      className,
      version,
      date,
      sizeMB: 0,
      status: isCriticalClass || isBound ? 'active' : 'orphaned',
      risk: isCriticalClass ? 'high' : isBound ? 'medium' : 'low',
      locked: isCriticalClass || isBound,
      lockReason: isCriticalClass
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
    });
  }

  return parsed;
}

/**
 * Parses either a `winsweep-system.json` report OR a raw `pnputil /enum-drivers` `.txt` dump.
 */
export function parseSystemImport(rawText: string): {
  drivers: DriverItem[];
  systemInfo: Partial<SystemHardwareInfo> | null;
} {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      const pnputilText = String(json.pnputilText || json.Pnputil || '');
      const boundInfs = Array.isArray(json.boundInfs) ? json.boundInfs.map(String) : [];
      const drivers = parsePnputilOutput(pnputilText, boundInfs);
      const sys = json.System || json.system;
      const systemInfo: Partial<SystemHardwareInfo> | null = sys
        ? {
            detected: true,
            source: 'ps_import',
            osName: String(sys.osName || sys.OS || 'Windows 11'),
            osBuild: String(sys.osBuild || sys.Build || 'Detected'),
            cpu: String(sys.cpu || sys.CPU || 'Unknown CPU'),
            motherboard: String(sys.motherboard || sys.Board || 'Unknown'),
            gpus: Array.isArray(sys.gpus || sys.GPUs)
              ? (sys.gpus || sys.GPUs).map(
                  (g: {
                    name?: string;
                    Name?: string;
                    driverVersion?: string;
                    DriverVersion?: string;
                    vendor?: string;
                    AdapterCompatibility?: string;
                  }) => ({
                    name: String(g.name || g.Name || 'Unknown GPU'),
                    driverVersion: String(g.driverVersion || g.DriverVersion || 'Unknown'),
                    vendor: String(g.vendor || g.AdapterCompatibility || 'Unknown'),
                  })
                )
              : [],
            detectedAt: new Date().toISOString(),
          }
        : null;
      return { drivers, systemInfo };
    } catch {
      // Fallback to raw pnputil parser
    }
  }
  return {
    drivers: parsePnputilOutput(rawText),
    systemInfo: null,
  };
}

function sanitizeCommentText(text: string): string {
  return String(text || '').replace(/[\r\n\x00-\x1F\x7F]+/g, ' ').trim().slice(0, 180);
}

/**
 * Generates a runnable elevated PowerShell script for removing selected driver packages via pnputil.
 * Omits `/force` by default and skips high-risk / active drivers strictly.
 */
export function generateRemovalScript(
  drivers: DriverItem[],
  createRestorePoint: boolean,
  includeForce = false
): string {
  const safeDrivers = drivers.filter(
    (d) => /^oem\d+\.inf$/i.test(d.infName.trim()) && d.risk !== 'high' && d.status !== 'active'
  );
  const lines = [
    '# WinSweep Driver Studio - Generated Windows 11 Driver Removal Script',
    '# Run inside an elevated (Administrator) PowerShell window.',
    '$ErrorActionPreference = "Continue"',
    '',
    'if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {',
    '    Write-Error "Please run PowerShell as Administrator."',
    '    exit 1',
    '}',
    '',
  ];

  if (createRestorePoint) {
    lines.push(
      'Write-Host "Creating System Restore Point..." -ForegroundColor Cyan',
      'try {',
      '    Enable-ComputerRestore -Drive "$env:SystemDrive\\"',
      '    Checkpoint-Computer -Description "WinSweep Driver Removal Backup" -RestorePointType "DEVICE_DRIVER_INSTALL"',
      '    Write-Host "Restore point created." -ForegroundColor Green',
      '} catch {',
      '    Write-Warning "Restore point skipped: $($_.Exception.Message)"',
      '}',
      ''
    );
  }

  lines.push(`Write-Host "Removing ${safeDrivers.length} selected driver package(s)..." -ForegroundColor Yellow`, '');

  for (const d of safeDrivers) {
    const safeInf = d.infName.trim().toLowerCase();
    const safeName = sanitizeCommentText(d.originalName);
    const safeProvider = sanitizeCommentText(d.provider);
    const safeVer = sanitizeCommentText(d.version);
    const forceArg = includeForce ? ' /force' : '';
    lines.push(
      `# ${safeName} (${safeProvider} v${safeVer})`,
      `Write-Host "Removing ${safeInf}..."`,
      `pnputil /delete-driver ${safeInf} /uninstall${forceArg}`,
      ''
    );
  }

  lines.push('Write-Host "Completed. Restart Windows 11 if prompted." -ForegroundColor Green');
  return lines.join('\n');
}

function inferVendorFromPath(text: string): string {
  const lower = text.toLowerCase();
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
  return keyPath.trim().replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM\\');
}

export function isSafeDriverRegistryKey(keyPath: string): boolean {
  return ALLOWED_REG_PREFIX.test(keyPath.trim());
}

/**
 * Parses either a `winsweep-registry.json` export or a `.reg` file containing CLSID/COM keys.
 */
export function parseRegistryImport(rawText: string): RegistryKeyItem[] {
  const trimmed = rawText.trim();
  const now = new Date().toISOString();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr
        .map((entry, i): RegistryKeyItem | null => {
          const rawKey = String(entry.keyPath || entry.KeyPath || '').trim();
          const normKey = normalizeRegistryKeyPath(rawKey);
          if (!isSafeDriverRegistryKey(normKey)) return null;
          const clsidMatch = normKey.match(/\{[0-9A-Fa-f-]{36}\}/);
          const clsid = String(entry.clsid || (clsidMatch ? clsidMatch[0] : ''));
          const missingTarget = String(entry.missingTarget || entry.MissingTarget || 'Referenced binary not found on disk');
          const displayName = String(entry.displayName || entry.DisplayName || '').trim() || `Orphaned ${clsid}`;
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
  const safeKeys = keys.filter((k) => isSafeDriverRegistryKey(k.keyPath));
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
 * Generates an elevated PowerShell script that first backs up each key to Desktop\WinSweep-RegBackup
 * using reg.exe export, verifies the backup file is non-empty, and ONLY then deletes the key.
 */
export function generateRegistryBackupAndRemovePs1(keys: RegistryKeyItem[]): string {
  const safeKeys = keys.filter((k) => isSafeDriverRegistryKey(k.keyPath));
  const lines = [
    '# WinSweep Driver Studio - Secure Registry Backup & Removal Script',
    '# Creates and verifies a non-empty .reg backup of every key BEFORE deleting it.',
    '$ErrorActionPreference = "Stop"',
    '',
    'if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {',
    '    Write-Error "Please run PowerShell as Administrator."',
    '    exit 1',
    '}',
    '',
    '$backupDir = Join-Path $env:USERPROFILE "Desktop\\WinSweep-RegBackup-$(Get-Date -Format yyyyMMdd-HHmmss)"',
    'New-Item -ItemType Directory -Force -Path $backupDir | Out-Null',
    'Write-Host "Backing up selected registry keys to: $backupDir" -ForegroundColor Cyan',
    '',
  ];

  safeKeys.forEach((k, idx) => {
    const backupName = `key-${idx + 1}-${k.clsid.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}.reg`;
    lines.push(
      `# ${sanitizeCommentText(k.displayName)} (${sanitizeCommentText(k.provider)})`,
      `$bak = Join-Path $backupDir "${backupName}"`,
      `reg export "${k.keyPath}" "$bak" /y`,
      `if ((Test-Path "$bak") -and ((Get-Item "$bak").Length -gt 0)) {`,
      `    reg delete "${k.keyPath}" /f`,
      `} else {`,
      `    Write-Warning "Backup failed for ${k.keyPath}; deletion skipped."`,
      `}`,
      ''
    );
  });

  lines.push('Write-Host "Done. All backups saved in $backupDir" -ForegroundColor Green');
  return lines.join('\n');
}
