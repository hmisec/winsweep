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

// Uses pnputil.exe directly and clean read-only PowerShell (NO -ExecutionPolicy Bypass, NO Win32_BaseBoard fingerprinting)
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

ipcMain.handle('winsweep:scan-native', async () => {
  const engine = getEnginePath();
  if (!fs.existsSync(engine)) {
    return { ok: false, error: 'winsweep-engine.exe not bundled at ' + engine };
  }
  const res = await runCmd(engine, [], 30000);
  return res.ok ? { ok: true, output: res.stdout } : { ok: false, error: res.error };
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
  const res = await runCmd(engine, args, 60000);
  return res.ok ? { ok: true, output: res.stdout } : { ok: false, error: res.error };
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
