const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');

const ALLOWED_REG_KEY_RE =
  /^HKLM\\SOFTWARE\\(WOW6432Node\\)?Classes\\(CLSID|Interface|TypeLib|AppID)\\\{[0-9A-Fa-f-]{36}\}$/i;

const INF_NAME_RE = /^oem\d+\.inf$/i;
const BACKUP_DIR_RE = /^WinSweep-RegBackup-[A-Za-z0-9_-]{8,32}$/;
const BACKUP_FILE_RE = /^key-\d+-[A-Za-z0-9]{1,16}\.reg$/i;

// Conservative vendor/driver path indicators (checked together with exclusions below)
const DRIVER_PATH_HINT_RE =
  /DriverStore\\FileRepository|System32\\drivers\\|AMD|Radeon|ATICL|NVIDIA|GeForce|nv_|Intel.*(?:gfx|Display|Wireless|Bluetooth|Audio)|igfx|Realtek|rtk|Razer|Logitech|Corsair|Nahimic|SteelSeries|Elgato|ASMedia/i;

// Never flag or delete references pointing into core Windows OS runtime binaries
const CORE_WINDOWS_BINARY_RE =
  /\\Windows\\(?:System32|SysWOW64)\\(?!DriverStore\\FileRepository\\|drivers\\)/i;

// Windows driver classes that must never be removed by this utility
const CRITICAL_DRIVER_CLASSES = [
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
];

const indexPath = path.resolve(__dirname, '..', 'dist', 'index.html');
const allowedAppUrl = pathToFileURL(indexPath).href;
let mainWindow = null;

/**
 * Verifies every IPC call originates strictly from the authorized main application window
 * and the packaged local index.html file (no iframes, popups, or remote origins).
 */
function isAuthorizedAppUrl(rawUrl) {
  try {
    const parsedTarget = new URL(String(rawUrl || ''));
    const parsedAllowed = new URL(allowedAppUrl);
    if (parsedTarget.protocol !== 'file:') return false;
    const targetPath = decodeURIComponent(parsedTarget.pathname);
    const allowedPath = decodeURIComponent(parsedAllowed.pathname);
    return process.platform === 'win32'
      ? targetPath.toLowerCase() === allowedPath.toLowerCase()
      : targetPath === allowedPath;
  } catch {
    return false;
  }
}

function assertAuthorizedSender(event) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return false;
  }
  if (!event || event.sender !== mainWindow.webContents) {
    return false;
  }
  const frameUrl = event.senderFrame ? String(event.senderFrame.url || '') : '';
  return Boolean(frameUrl) && isAuthorizedAppUrl(frameUrl);
}

function handleAuthorized(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!assertAuthorizedSender(event)) {
      return { ok: false, error: 'Unauthorized IPC caller rejected.' };
    }
    try {
      return await handler(event, ...args);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unexpected desktop operation error.',
      };
    }
  });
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
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });

  mainWindow = win;

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Prevent navigation away from the local application bundle
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAuthorizedAppUrl(targetUrl)) {
      event.preventDefault();
    }
  });

  // Deny unexpected popup windows / external shell launches from renderer
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.loadFile(indexPath);
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
});

function runCmd(file, args, timeoutMs = 45000) {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, error: String(stderr || err.message || 'Command failed').trim() });
          return;
        }
        resolve({ ok: true, stdout: String(stdout || '').trim() });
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

function inferVendor(text) {
  const lower = String(text || '').toLowerCase();
  if (lower.includes('amd') || lower.includes('radeon') || lower.includes('aticl')) return 'AMD';
  if (lower.includes('nvidia') || lower.includes('geforce') || lower.includes('nv_')) return 'NVIDIA';
  if (lower.includes('intel') || lower.includes('igfx') || lower.includes('arc')) return 'Intel';
  if (lower.includes('realtek') || lower.includes('rtk')) return 'Realtek';
  if (lower.includes('razer')) return 'Razer';
  if (lower.includes('logitech')) return 'Logitech';
  if (lower.includes('corsair')) return 'Corsair';
  return 'Third-Party Driver';
}

function expandEnvVars(str) {
  return String(str || '').replace(/%([^%]+)%/g, (_m, name) => process.env[name] || `%${name}%`);
}

function cleanBinaryPath(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const quoted = trimmed.match(/^"([^"]+)"/);
  const candidate = quoted ? quoted[1] : trimmed.split(/\s+[-/]/)[0];
  return expandEnvVars(candidate.trim());
}

/**
 * Parses `pnputil.exe /enum-drivers` output into a lookup map keyed by lowercase INF name.
 */
function parseInstalledDriversMap(rawText) {
  const map = new Map();
  const blocks = String(rawText || '').split(/\r?\n\s*\r?\n/);
  for (const block of blocks) {
    const infMatch = block.match(/(?:Published Name|Yayımlanan Ad|Published name)\s*:\s*(oem\d+\.inf)/i);
    if (!infMatch) continue;
    const origMatch = block.match(/(?:Original Name|Özgün Ad|Original name)\s*:\s*(.+)/i);
    const provMatch = block.match(/(?:Provider Name|Sağlayıcı Adı|Provider name)\s*:\s*(.+)/i);
    const classMatch = block.match(/(?:Class Name|Sınıf Adı|Class name)\s*:\s*(.+)/i);
    const verMatch = block.match(/(?:Driver Version|Sürücü Sürümü|Driver version)\s*:\s*([0-9./\-]+)\s*([0-9.]+)?/i);
    const infName = infMatch[1].trim().toLowerCase();
    map.set(infName, {
      infName,
      originalName: origMatch ? origMatch[1].trim() : infName,
      provider: provMatch ? provMatch[1].trim() : 'Unknown Provider',
      className: classMatch ? classMatch[1].trim() : 'System',
      version: verMatch && verMatch[2] ? verMatch[2].trim() : verMatch ? verMatch[1].trim() : 'Unknown',
    });
  }
  return map;
}

/**
 * Extracts currently bound `oemXX.inf` names from `pnputil.exe /enum-devices /connected`.
 */
function parseBoundInfs(rawText) {
  const bound = new Set();
  const regex = /(?:Driver Name|Sürücü Adı|Driver name)\s*:\s*(oem\d+\.inf)/gi;
  let match;
  while ((match = regex.exec(String(rawText || ''))) !== null) {
    bound.add(match[1].trim().toLowerCase());
  }
  return bound;
}

function isCriticalDriverClass(className) {
  const lower = String(className || '').toLowerCase();
  return CRITICAL_DRIVER_CLASSES.some((c) => lower.includes(c));
}

function isWithinDirectory(candidatePath, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const baseWithSep = resolvedBase.endsWith(path.sep) ? resolvedBase : resolvedBase + path.sep;
  return resolvedCandidate.toLowerCase().startsWith(baseWithSep.toLowerCase());
}

function hasValidRegHeader(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(128);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    if (bytesRead === 0) return false;
    const slice = buf.subarray(0, bytesRead);
    // reg.exe export produces UTF-16 LE with BOM (FF FE)
    const text =
      bytesRead >= 2 && slice[0] === 0xff && slice[1] === 0xfe
        ? slice.subarray(2).toString('utf16le')
        : slice.toString('utf8');
    return text.trimStart().startsWith('Windows Registry Editor Version 5.00');
  } catch {
    return false;
  }
}

/**
 * Queries real Windows hardware purely through Node built-in `os`, Electron `getGPUInfo`,
 * and direct `pnputil.exe` — zero powershell.exe spawning.
 */
handleAuthorized('winsweep:detect-system', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Native hardware scan requires Windows 11.' };
  }

  const [pnpRes, devRes] = await Promise.all([
    runCmd('pnputil.exe', ['/enum-drivers'], 30000),
    runCmd('pnputil.exe', ['/enum-devices', '/connected'], 30000),
  ]);
  const pnputilText = pnpRes.ok ? pnpRes.stdout : '';
  const boundInfs = devRes.ok ? Array.from(parseBoundInfs(devRes.stdout)) : [];

  const cpus = os.cpus();
  const cpuModel = cpus && cpus.length > 0 ? cpus[0].model.trim() : 'Unknown CPU';
  const osName = typeof os.version === 'function' ? os.version() : 'Windows 11';
  const osBuild = os.release();

  let gpus = [];
  try {
    const info = await app.getGPUInfo('basic');
    if (info && Array.isArray(info.gpuDevice)) {
      gpus = info.gpuDevice
        .filter((d) => d && (d.vendorId || d.description))
        .map((d) => {
          const desc = String(d.description || '').trim();
          const vid = Number(d.vendorId || 0);
          const vendor =
            vid === 0x1002
              ? 'AMD'
              : vid === 0x10de
              ? 'NVIDIA'
              : vid === 0x8086
              ? 'Intel'
              : inferVendor(desc);
          return {
            name: desc || `${vendor} Graphics Adapter`,
            driverVersion: String(d.driverVersion || 'Detected'),
            vendor,
          };
        });
    }
  } catch {
    // Keep empty GPU array if Electron GPU query unavailable
  }

  // Fallback to Display class registry query using native reg.exe
  if (gpus.length === 0) {
    const displayReg = await runCmd(
      'reg.exe',
      [
        'query',
        'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}',
        '/s',
        '/v',
        'DriverDesc',
      ],
      15000
    );
    if (displayReg.ok && displayReg.stdout) {
      const seen = new Set();
      for (const line of displayReg.stdout.split(/\r?\n/)) {
        const m = line.match(/DriverDesc\s+REG_SZ\s+(.+)/i);
        if (m) {
          const name = m[1].trim();
          if (name && !seen.has(name.toLowerCase())) {
            seen.add(name.toLowerCase());
            gpus.push({ name, driverVersion: 'Detected', vendor: inferVendor(name) });
          }
        }
      }
    }
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const tempDir = process.env.TEMP || '';

  return {
    ok: true,
    system: {
      osName,
      osBuild,
      cpu: cpuModel,
      motherboard: 'Not queried',
      gpus,
      pnputilText,
      boundInfs,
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

/**
 * Direct pnputil.exe driver removal with pre-flight metadata verification,
 * critical-class blocking, active-device checks, and NO `/force` by default.
 */
handleAuthorized('winsweep:remove-native', async (_event, payload) => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Driver removal requires Windows 11.' };
  }
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Invalid removal request payload.' };
  }
  const safeInf = String(payload.infName || '').trim().toLowerCase();
  const execute = Boolean(payload.execute);
  const allowForce = payload.force === true;

  if (!INF_NAME_RE.test(safeInf)) {
    return { ok: false, error: 'Invalid INF filename format (expected oemXX.inf).' };
  }

  const [pnpRes, devRes] = await Promise.all([
    runCmd('pnputil.exe', ['/enum-drivers'], 30000),
    runCmd('pnputil.exe', ['/enum-devices', '/connected'], 30000),
  ]);

  if (!pnpRes.ok) {
    return { ok: false, error: 'Unable to verify DriverStore package before removal.' };
  }

  const installedMap = parseInstalledDriversMap(pnpRes.stdout);
  const driverInfo = installedMap.get(safeInf);
  if (!driverInfo) {
    return { ok: false, error: `Driver package ${safeInf} was not found in DriverStore.` };
  }

  if (isCriticalDriverClass(driverInfo.className)) {
    return {
      ok: false,
      error: `Blocked: ${safeInf} (${driverInfo.className}) belongs to a critical Windows device class.`,
      driverInfo,
    };
  }

  const boundSet = devRes.ok ? parseBoundInfs(devRes.stdout) : new Set();
  const isBound = boundSet.has(safeInf);
  if (isBound && !allowForce) {
    return {
      ok: false,
      error: `Blocked: ${safeInf} (${driverInfo.originalName}) is currently in use by a connected device.`,
      driverInfo,
      inUse: true,
    };
  }

  if (!execute) {
    return {
      ok: true,
      output: `Validated ${safeInf} (${driverInfo.originalName} · ${driverInfo.provider}).`,
      driverInfo,
      inUse: isBound,
    };
  }

  // Default behavior omits /force; only appended when explicitly requested for non-critical drivers.
  const args = ['/delete-driver', safeInf, '/uninstall'];
  if (allowForce) {
    args.push('/force');
  }

  const res = await runCmd('pnputil.exe', args, 60000);
  return res.ok
    ? { ok: true, output: res.stdout, driverInfo, usedForce: allowForce }
    : { ok: false, error: res.error, driverInfo, usedForce: allowForce };
});

/**
 * Pure native reg.exe query scanner for orphaned driver CLSID/COM keys.
 * Skips core Windows system binaries and cross-checks DriverStore packages via pnputil.exe.
 */
handleAuthorized('winsweep:scan-registry', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Registry scan requires Windows 11.' };
  }

  const pnpRes = await runCmd('pnputil.exe', ['/enum-drivers'], 30000);
  const installedDrivers = pnpRes.ok ? Array.from(parseInstalledDriversMap(pnpRes.stdout).values()) : [];
  const installedNames = installedDrivers
    .map((d) => d.originalName.replace(/\.inf$/i, '').toLowerCase())
    .filter((n) => n.length >= 4);

  const roots = [
    { hive: 'HKLM\\SOFTWARE\\Classes\\CLSID', arch: '64-bit', type: 'COM' },
    { hive: 'HKLM\\SOFTWARE\\WOW6432Node\\Classes\\CLSID', arch: '32-bit', type: 'COM' },
  ];

  const found = [];
  const seen = new Set();

  for (const root of roots) {
    for (const sub of ['InprocServer32', 'LocalServer32']) {
      const q = await runCmd('reg.exe', ['query', root.hive, '/s', '/f', sub, '/k'], 30000);
      if (!q.ok || !q.stdout) continue;

      const lines = q.stdout.split(/\r?\n/);
      let checks = 0;
      for (const line of lines) {
        if (checks >= 800 || found.length >= 150) break;
        const trimmed = line.trim();
        const m = trimmed.match(
          new RegExp(`^(${root.hive.replace(/\\/g, '\\\\')}\\\\(\\{[0-9A-Fa-f-]{36}\\}))\\\\${sub}$`, 'i')
        );
        if (!m) continue;
        const keyPath = m[1];
        const clsid = m[2];
        if (!ALLOWED_REG_KEY_RE.test(keyPath)) continue;
        if (seen.has(keyPath.toLowerCase())) continue;

        checks += 1;
        const valRes = await runCmd('reg.exe', ['query', trimmed, '/ve'], 5000);
        if (!valRes.ok || !valRes.stdout) continue;

        const vm = valRes.stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
        if (!vm) continue;
        const target = cleanBinaryPath(vm[1]);
        if (!target || !/^[A-Za-z]:\\/.test(target)) continue;
        // Skip core Windows OS binaries outside DriverStore\FileRepository or drivers
        if (CORE_WINDOWS_BINARY_RE.test(target)) continue;
        if (!DRIVER_PATH_HINT_RE.test(target)) continue;
        if (fs.existsSync(target)) continue;

        // Cross-check if referencing DriverStore folder or base INF still installed
        const lowerTarget = target.toLowerCase();
        const matchesInstalledDriver = installedNames.some(
          (baseName) => lowerTarget.includes(`\\${baseName}`) || lowerTarget.includes(`/${baseName}`)
        );
        if (matchesInstalledDriver) continue;

        seen.add(keyPath.toLowerCase());
        const nameRes = await runCmd('reg.exe', ['query', keyPath, '/ve'], 5000);
        const nm = nameRes.ok && nameRes.stdout ? nameRes.stdout.match(/REG_SZ\s+(.+)/i) : null;
        found.push({
          keyPath,
          clsid,
          keyType: root.type,
          architecture: root.arch,
          provider: inferVendor(target),
          missingTarget: target,
          displayName: nm ? nm[1].trim() : `Orphaned ${clsid}`,
          driverVerifiedRemoved: pnpRes.ok && !matchesInstalledDriver,
        });
      }
    }
  }

  return { ok: true, keys: found };
});

/**
 * Secure Registry Removal:
 * - Enforces GUID allowlist
 * - Protects keys pointing to core Windows binaries or existing files
 * - Exports `.reg` backup and verifies backup file exists & is non-empty BEFORE deleting
 * - Aborts deletion immediately if backup fails
 */
handleAuthorized('winsweep:remove-registry', async (_event, keyPaths) => {
  if (process.platform !== 'win32') {
    return { ok: false, removed: [], failed: [], error: 'Registry cleanup requires Windows 11.' };
  }
  const input = Array.isArray(keyPaths) ? keyPaths.slice(0, 200) : [];
  const safeKeys = Array.from(
    new Set(
      input
        .map((k) => String(k || '').trim().replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM\\'))
        .filter((k) => ALLOWED_REG_KEY_RE.test(k))
    )
  );

  if (safeKeys.length === 0) {
    return { ok: false, removed: [], failed: [], error: 'No valid CLSID/COM driver keys provided.' };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const desktopDir = path.resolve(app.getPath('desktop'));
  const backupDir = path.join(desktopDir, `WinSweep-RegBackup-${stamp}`);
  if (!isWithinDirectory(backupDir, desktopDir)) {
    return { ok: false, removed: [], failed: [], error: 'Invalid backup directory path.' };
  }

  try {
    fs.mkdirSync(backupDir, { recursive: true });
  } catch (err) {
    return {
      ok: false,
      removed: [],
      failed: [],
      error: 'Could not create backup folder: ' + (err instanceof Error ? err.message : String(err)),
    };
  }

  const removed = [];
  const failed = [];

  for (let i = 0; i < safeKeys.length; i++) {
    const keyPath = safeKeys[i];

    // Re-verify before deletion that the referenced server binary does not exist & is not a core Windows binary
    let protectedReason = '';
    for (const sub of ['InprocServer32', 'LocalServer32']) {
      const valRes = await runCmd('reg.exe', ['query', `${keyPath}\\${sub}`, '/ve'], 5000);
      if (valRes.ok && valRes.stdout) {
        const vm = valRes.stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
        if (vm) {
          const target = cleanBinaryPath(vm[1]);
          if (CORE_WINDOWS_BINARY_RE.test(target)) {
            protectedReason = 'Protected core Windows system binary reference.';
          } else if (target && /^[A-Za-z]:\\/.test(target) && fs.existsSync(target)) {
            protectedReason = 'Target file still exists on disk.';
          }
        }
      }
    }
    if (protectedReason) {
      failed.push({ keyPath, error: protectedReason });
      continue;
    }

    const guidMatch = keyPath.match(/\{[0-9A-Fa-f-]{36}\}/);
    const shortId = guidMatch ? guidMatch[0].replace(/[^A-Za-z0-9]/g, '').slice(0, 8) : String(i + 1);
    const backupFile = path.join(backupDir, `key-${i + 1}-${shortId}.reg`);

    const exp = await runCmd('reg.exe', ['export', keyPath, backupFile, '/y'], 20000);
    let backupReady = false;
    try {
      backupReady =
        exp.ok && fs.existsSync(backupFile) && fs.statSync(backupFile).size > 0 && hasValidRegHeader(backupFile);
    } catch {
      backupReady = false;
    }

    if (!backupReady) {
      failed.push({
        keyPath,
        error: exp.error || 'Backup verification failed; deletion aborted to protect your registry.',
      });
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

/**
 * Lists verified WinSweep `.reg` backup files stored inside Desktop\WinSweep-RegBackup-*.
 */
handleAuthorized('winsweep:list-registry-backups', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, backups: [], error: 'Registry backup listing requires Windows 11.' };
  }
  const desktopDir = path.resolve(app.getPath('desktop'));
  let dirs;
  try {
    dirs = fs.readdirSync(desktopDir, { withFileTypes: true });
  } catch (err) {
    return {
      ok: false,
      backups: [],
      error: 'Could not read Desktop backup folders: ' + (err instanceof Error ? err.message : String(err)),
    };
  }

  const backups = [];
  for (const d of dirs) {
    if (!d.isDirectory() || !BACKUP_DIR_RE.test(d.name)) continue;
    const folderPath = path.join(desktopDir, d.name);
    if (!isWithinDirectory(folderPath, desktopDir)) continue;
    let files;
    try {
      files = fs.readdirSync(folderPath, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const f of files) {
      if (!f.isFile() || !BACKUP_FILE_RE.test(f.name)) continue;
      const fullPath = path.join(folderPath, f.name);
      if (!isWithinDirectory(fullPath, folderPath)) continue;
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size <= 0) continue;
        backups.push({
          fileName: f.name,
          folderName: d.name,
          backupFile: fullPath,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        });
      } catch {
        // Skip unreadable files
      }
    }
  }

  backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ok: true, backups: backups.slice(0, 100) };
});

/**
 * Restores a validated WinSweep `.reg` backup file strictly confined to Desktop\WinSweep-RegBackup-*.
 */
handleAuthorized('winsweep:restore-registry', async (_event, payload) => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Registry restore requires Windows 11.' };
  }
  const rawPath = payload && typeof payload === 'object' ? String(payload.backupFile || '').trim() : '';
  if (!rawPath) {
    return { ok: false, error: 'No backup file specified.' };
  }

  const desktopDir = path.resolve(app.getPath('desktop'));
  const resolved = path.resolve(rawPath);
  if (!isWithinDirectory(resolved, desktopDir)) {
    return { ok: false, error: 'Backup file must reside inside your Desktop WinSweep backup folder.' };
  }

  const relParts = path.relative(desktopDir, resolved).split(path.sep);
  if (relParts.length !== 2 || !BACKUP_DIR_RE.test(relParts[0]) || !BACKUP_FILE_RE.test(relParts[1])) {
    return { ok: false, error: 'Invalid backup file name or directory.' };
  }

  if (!fs.existsSync(resolved) || !hasValidRegHeader(resolved)) {
    return { ok: false, error: 'Selected file is missing or not a valid Windows .reg backup.' };
  }

  const res = await runCmd('reg.exe', ['import', resolved], 20000);
  return res.ok
    ? { ok: true, restoredFile: resolved }
    : { ok: false, error: res.error || 'Registry restore failed (run as Administrator).' };
});

// Opens the official Windows 11 System Protection dialog instead of invoking PowerShell silently
handleAuthorized('winsweep:create-restore-point', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'System Protection is only available on Windows 11.' };
  }
  const res = await runCmd('SystemPropertiesProtection.exe', [], 10000);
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
