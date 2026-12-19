const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const ALLOWED_REG_KEY_RE =
  /^HKLM\\SOFTWARE\\(WOW6432Node\\)?Classes\\(CLSID|Interface|TypeLib|AppID)\\\{[0-9A-Fa-f-]{36}\}$/i;

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'WinSweep Driver Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath);
}

function runCmd(file, args, timeoutMs = 45000) {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, error: stderr || err.message });
          return;
        }
        resolve({ ok: true, stdout: stdout.trim() });
      }
    );
  });
}

function measureFolder(dirPath) {
  try {
    if (!dirPath || !fs.existsSync(dirPath)) return { sizeMB: 0, fileCount: 0 };
    let totalBytes = 0;
    let fileCount = 0;
    const stack = [dirPath];
    while (stack.length > 0 && fileCount < 25000) {
      const current = stack.pop();
      let entries;
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          try {
            totalBytes += fs.statSync(full).size;
            fileCount += 1;
          } catch {
            // Skip locked files
          }
        }
      }
    }
    return { sizeMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10, fileCount };
  } catch {
    return { sizeMB: 0, fileCount: 0 };
  }
}

ipcMain.handle('winsweep:detect-system', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Native hardware scan requires Windows 11.' };
  }

  const pnpRes = await runCmd('pnputil.exe', ['/enum-drivers'], 30000);
  const pnputilText = pnpRes.ok ? pnpRes.stdout : '';

  const psQuery =
    "$os = Get-CimInstance Win32_OperatingSystem; " +
    "$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1; " +
    "$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = $_.Name; driverVersion = $_.DriverVersion; vendor = $_.AdapterCompatibility } }); " +
    "@{ osName = $os.Caption; osBuild = $os.BuildNumber; cpu = $cpu.Name; gpus = $gpus } | ConvertTo-Json -Depth 4 -Compress";

  const infoRes = await runCmd('powershell.exe', ['-NoProfile', '-Command', psQuery], 30000);

  let sys = {
    osName: 'Windows 11',
    osBuild: '',
    cpu: 'Unknown CPU',
    motherboard: 'Not queried',
    gpus: [],
  };

  if (infoRes.ok && infoRes.stdout) {
    try {
      const parsed = JSON.parse(infoRes.stdout);
      sys = {
        osName: parsed.osName || 'Windows 11',
        osBuild: parsed.osBuild || '',
        cpu: parsed.cpu || 'Unknown CPU',
        motherboard: 'Not queried',
        gpus: Array.isArray(parsed.gpus) ? parsed.gpus : [],
      };
    } catch {
      // Keep fallback metadata
    }
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const tempDir = process.env.TEMP || '';

  return {
    ok: true,
    system: {
      ...sys,
      pnputilText,
      boundInfs: [],
      junkSizes: {
        'junk-wu': measureFolder('C:\\Windows\\SoftwareDistribution\\Download'),
        'junk-ds-temp': measureFolder('C:\\Windows\\System32\\DriverStore\\Temp'),
        'junk-dx': measureFolder(path.join(localAppData, 'D3DSCache')),
        'junk-dumps': measureFolder('C:\\Windows\\Minidump'),
        'junk-temp': measureFolder(tempDir),
      },
    },
  };
});

// Direct pnputil.exe driver removal (C++ engine removed)
ipcMain.handle('winsweep:remove-native', async (_event, { infName, execute }) => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Driver removal requires Windows 11.' };
  }
  const safeInf = String(infName || '').trim();
  if (!/^oem\d+\.inf$/i.test(safeInf)) {
    return { ok: false, error: 'Invalid INF filename format.' };
  }
  if (!execute) {
    return { ok: true, output: `Validated ${safeInf} for removal.` };
  }
  const res = await runCmd('pnputil.exe', ['/delete-driver', safeInf, '/uninstall', '/force'], 60000);
  return res.ok ? { ok: true, output: res.stdout } : { ok: false, error: res.error };
});

// Specialized Registry Cleaner: scan orphaned driver CLSID/COM/TypeLib/AppID keys
ipcMain.handle('winsweep:scan-registry', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Registry scan requires Windows 11.' };
  }

  const psScan = `
$roots = @(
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
      $vendor = if ($expanded -match 'AMD|Radeon|ATICL') { 'AMD' }
        elseif ($expanded -match 'NVIDIA|nv_') { 'NVIDIA' }
        elseif ($expanded -match 'Intel|igfx') { 'Intel' }
        elseif ($expanded -match 'Realtek|rtk') { 'Realtek' }
        else { 'Third-Party Driver' }
      $results += @{
        keyPath = "$($root.Hive)\\$guid"
        clsid = $guid
        keyType = if ($root.Kind -eq 'CLSID') { 'COM' } else { $root.Kind }
        architecture = $root.Arch
        provider = $vendor
        missingTarget = $expanded
        displayName = [string](Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).'(default)'
      }
    }
  }
}
$results | ConvertTo-Json -Depth 4 -Compress
`;

  const res = await runCmd('powershell.exe', ['-NoProfile', '-Command', psScan], 60000);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  try {
    const raw = res.stdout ? JSON.parse(res.stdout) : [];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return { ok: true, keys: list };
  } catch (err) {
    return { ok: false, error: 'Failed to parse registry scan output: ' + err.message };
  }
});

// Secure Registry Removal: validates GUID allowlist, backs up every key via reg.exe export first
ipcMain.handle('winsweep:remove-registry', async (_event, keyPaths) => {
  if (process.platform !== 'win32') {
    return { ok: false, removed: [], failed: [], error: 'Registry cleanup requires Windows 11.' };
  }
  const input = Array.isArray(keyPaths) ? keyPaths : [];
  const safeKeys = input
    .map((k) => String(k || '').trim().replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM\\'))
    .filter((k) => ALLOWED_REG_KEY_RE.test(k));

  if (safeKeys.length === 0) {
    return { ok: false, removed: [], failed: [], error: 'No valid CLSID/COM driver keys provided.' };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupDir = path.join(app.getPath('desktop'), `WinSweep-RegBackup-${stamp}`);
  try {
    fs.mkdirSync(backupDir, { recursive: true });
  } catch (err) {
    return { ok: false, removed: [], failed: [], error: 'Could not create backup folder: ' + err.message };
  }

  const removed = [];
  const failed = [];

  for (let i = 0; i < safeKeys.length; i++) {
    const keyPath = safeKeys[i];
    const guidMatch = keyPath.match(/\{[0-9A-Fa-f-]{36}\}/);
    const shortId = guidMatch ? guidMatch[0].replace(/[^A-Za-z0-9]/g, '').slice(0, 8) : String(i + 1);
    const backupFile = path.join(backupDir, `key-${i + 1}-${shortId}.reg`);

    // Always export backup before deletion
    const exp = await runCmd('reg.exe', ['export', keyPath, backupFile, '/y'], 20000);
    if (!exp.ok) {
      failed.push({ keyPath, error: exp.error || 'Backup export failed; deletion aborted.' });
      continue;
    }
    const del = await runCmd('reg.exe', ['delete', keyPath, '/f'], 20000);
    if (del.ok) {
      removed.push(keyPath);
    } else {
      failed.push({ keyPath, error: del.error || 'Deletion failed (run as Administrator).' });
    }
  }

  return { ok: removed.length > 0 || failed.length === 0, removed, failed, backupDir };
});

ipcMain.handle('winsweep:create-restore-point', async (_event, label) => {
  const safeLabel = String(label || 'WinSweep Driver Backup').replace(/["'`$]/g, '').slice(0, 80);
  const res = await runCmd(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Checkpoint-Computer -Description "${safeLabel}" -RestorePointType "DEVICE_DRIVER_INSTALL"`,
    ],
    60000
  );
  return res.ok ? { ok: true } : { ok: false, error: res.error };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
