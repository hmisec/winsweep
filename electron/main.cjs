const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

function getEnginePath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'engine', 'winsweep-engine.exe');
  }
  return path.join(__dirname, '..', 'engine', 'build', 'Release', 'winsweep-engine.exe');
}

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

function runPowerShell(script, timeoutMs = 45000) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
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

// Real Windows 11 hardware + DriverStore + bound PnP device + junk size scanner
ipcMain.handle('winsweep:detect-system', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Native hardware scan requires Windows 11.' };
  }

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    function Get-FolderStats($p) {
      if (-not (Test-Path $p)) { return @{ sizeMB = 0; fileCount = 0 } }
      $items = Get-ChildItem -Path $p -Recurse -File -Force -ErrorAction SilentlyContinue
      $sum = ($items | Measure-Object -Property Length -Sum).Sum
      if (-not $sum) { $sum = 0 }
      return @{ sizeMB = [math]::Round($sum / 1MB, 1); fileCount = @($items).Count }
    }
    $os = Get-CimInstance Win32_OperatingSystem
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
    $board = Get-CimInstance Win32_BaseBoard
    $gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
      @{ name = $_.Name; driverVersion = $_.DriverVersion; vendor = $_.AdapterCompatibility }
    })
    $bound = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | ForEach-Object {
      (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_DriverInfPath' -ErrorAction SilentlyContinue).Data
    } | Where-Object { $_ -like 'oem*.inf' } | Sort-Object -Unique)
    $result = @{
      osName = $os.Caption
      osBuild = $os.BuildNumber
      cpu = $cpu.Name
      motherboard = ("$($board.Manufacturer) $($board.Product)").Trim()
      gpus = $gpus
      boundInfs = $bound
      pnputilText = (pnputil /enum-drivers | Out-String)
      junkSizes = @{
        'junk-wu' = Get-FolderStats 'C:\\Windows\\SoftwareDistribution\\Download'
        'junk-ds-temp' = Get-FolderStats 'C:\\Windows\\System32\\DriverStore\\Temp'
        'junk-dx' = Get-FolderStats "$env:LOCALAPPDATA\\D3DSCache"
        'junk-dumps' = Get-FolderStats 'C:\\Windows\\Minidump'
        'junk-temp' = Get-FolderStats $env:TEMP
      }
    }
    $result | ConvertTo-Json -Depth 5 -Compress
  `;

  const res = await runPowerShell(psScript, 60000);
  if (!res.ok) return res;

  try {
    const parsed = JSON.parse(res.stdout);
    return { ok: true, system: parsed };
  } catch (e) {
    return { ok: false, error: 'Failed to parse system scan output: ' + e.message };
  }
});

ipcMain.handle('winsweep:scan-native', async () => {
  const engine = getEnginePath();
  if (!fs.existsSync(engine)) {
    return { ok: false, error: 'winsweep-engine.exe not bundled at ' + engine };
  }
  return new Promise((resolve) => {
    execFile(engine, [], { timeout: 30000 }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, error: stderr || err.message });
        return;
      }
      resolve({ ok: true, output: stdout.trim() });
    });
  });
});

ipcMain.handle('winsweep:remove-native', async (_event, { infName, execute }) => {
  const engine = getEnginePath();
  if (!fs.existsSync(engine)) {
    return { ok: false, error: 'winsweep-engine.exe not found.' };
  }
  const safeInf = String(infName || '').trim();
  if (!/^oem\d+\.inf$/i.test(safeInf)) {
    return { ok: false, error: 'Invalid INF filename format.' };
  }
  const args = ['--remove', safeInf];
  if (execute) args.push('--execute');
  return new Promise((resolve) => {
    execFile(engine, args, { timeout: 60000 }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, error: stderr || err.message });
        return;
      }
      resolve({ ok: true, output: stdout.trim() });
    });
  });
});

ipcMain.handle('winsweep:create-restore-point', async (_event, label) => {
  const safeLabel = String(label || 'WinSweep Driver Backup').replace(/["'`$]/g, '').slice(0, 80);
  const res = await runPowerShell(
    `Enable-ComputerRestore -Drive "$env:SystemDrive\\"; Checkpoint-Computer -Description "${safeLabel}" -RestorePointType "DEVICE_DRIVER_INSTALL"`,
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
