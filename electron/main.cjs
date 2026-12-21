const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const {
  ALLOWED_REG_KEY_RE,
  BACKUP_DIR_RE,
  BACKUP_FILE_RE,
  DRIVER_PATH_HINT_RE,
  createEmptySummary,
  classifyError,
  resolveSystemBinary,
  runCmd,
  measureFolderAsync,
  inferVendor,
  cleanBinaryPath,
  stripExtendedPathPrefix,
  isProtectedWindowsBinaryPath,
  parseInstalledDriversMap,
  parseBoundInfs,
  isWithinDirectory,
  fileExistsAsync,
  mapWithConcurrency,
  createPnpInventoryCache,
  removeDriverPackage,
  removeRegistryKeys,
  restoreRegistryBackup,
} = require('./core.cjs');

const indexPath = path.resolve(__dirname, '..', 'dist', 'index.html');
const allowedAppUrl = pathToFileURL(indexPath).href;
let mainWindow = null;

// Tracks active cancellable IPC operations by requestId
const activeOperations = new Map();

// Shared TTL cache + in-flight deduplicator for pnputil inventory commands
const pnpCache = createPnpInventoryCache({ ttlMs: 15000 });

function startOperation(requestId) {
  const id = typeof requestId === 'string' && requestId.trim() ? requestId.trim().slice(0, 80) : '';
  const controller = new AbortController();
  if (id) {
    const prev = activeOperations.get(id);
    if (prev) prev.abort();
    activeOperations.set(id, controller);
  }
  return {
    id,
    signal: controller.signal,
    finish() {
      if (id && activeOperations.get(id) === controller) {
        activeOperations.delete(id);
      }
    },
  };
}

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
    for (const controller of activeOperations.values()) {
      controller.abort();
    }
    activeOperations.clear();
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

/**
 * Cancels an in-flight IPC scan or operation by requestId (or all active operations when omitted).
 */
handleAuthorized('winsweep:cancel-operation', async (_event, requestId) => {
  const id = typeof requestId === 'string' ? requestId.trim() : '';
  if (id) {
    const controller = activeOperations.get(id);
    if (controller) {
      controller.abort();
      activeOperations.delete(id);
      return { ok: true, cancelled: 1 };
    }
    return { ok: true, cancelled: 0 };
  }
  const count = activeOperations.size;
  for (const controller of activeOperations.values()) {
    controller.abort();
  }
  activeOperations.clear();
  return { ok: true, cancelled: count };
});

/**
 * Queries real Windows hardware purely through Node built-in `os`, Electron `getGPUInfo`,
 * and direct `pnputil.exe` (via System32 absolute path) — zero powershell.exe spawning.
 * Fully asynchronous, cached/deduplicated, and cancellable via requestId.
 */
handleAuthorized('winsweep:detect-system', async (_event, options) => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Native hardware scan requires Windows 11.' };
  }

  const opts = options && typeof options === 'object' ? options : {};
  const forceRefresh = Boolean(opts.forceRefresh);
  const op = startOperation(opts.requestId);
  const start = Date.now();
  const summary = createEmptySummary();

  try {
    const [pnpRes, devRes] = await Promise.all([
      pnpCache.getDrivers({ forceRefresh, signal: op.signal, timeoutMs: 30000 }),
      pnpCache.getConnectedDevices({ forceRefresh, signal: op.signal, timeoutMs: 30000 }),
    ]);

    if (op.signal.aborted) {
      summary.cancelled = true;
      summary.durationMs = Date.now() - start;
      return { ok: false, cancelled: true, error: 'System scan cancelled.', summary };
    }

    if (!pnpRes.ok) {
      summary.errors += 1;
      if (pnpRes.timedOut) summary.timedOut = true;
    } else {
      summary.scanned += 1;
    }
    if (!devRes.ok) {
      summary.errors += 1;
      if (devRes.timedOut) summary.timedOut = true;
    } else {
      summary.scanned += 1;
    }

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
      summary.skipped += 1;
    }

    // Fallback to Display class registry query using native reg.exe
    if (gpus.length === 0 && !op.signal.aborted) {
      const regBin = resolveSystemBinary('reg.exe');
      const displayReg = await runCmd(
        regBin,
        [
          'query',
          'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}',
          '/s',
          '/v',
          'DriverDesc',
        ],
        { timeoutMs: 15000, signal: op.signal, windowsHide: true }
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
      } else if (!displayReg.ok) {
        summary.skipped += 1;
      }
    }

    const localAppData = process.env.LOCALAPPDATA || '';
    const tempDir = process.env.TEMP || '';
    const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';

    const folderTargets = [
      ['junk-wu', path.win32.join(systemRoot, 'SoftwareDistribution', 'Download')],
      ['junk-ds-temp', path.win32.join(systemRoot, 'System32', 'DriverStore', 'Temp')],
      ['junk-dx', localAppData ? path.join(localAppData, 'D3DSCache') : ''],
      ['junk-dumps', path.win32.join(systemRoot, 'Minidump')],
      ['junk-temp', tempDir],
    ];

    const junkEntries = await Promise.all(
      folderTargets.map(async ([id, dir]) => {
        const res = await measureFolderAsync(dir, {
          timeoutMs: 8000,
          maxFiles: 25000,
          signal: op.signal,
        });
        return [id, res];
      })
    );

    const junkSizes = {};
    for (const [id, measured] of junkEntries) {
      junkSizes[id] = { sizeMB: measured.sizeMB, fileCount: measured.fileCount };
      summary.scanned += measured.summary.scanned;
      summary.skipped += measured.summary.skipped;
      summary.errors += measured.summary.errors;
      if (measured.summary.timedOut) summary.timedOut = true;
      if (measured.summary.cancelled) summary.cancelled = true;
    }

    summary.durationMs = Date.now() - start;

    return {
      ok: true,
      cached: Boolean(pnpRes.cached && devRes.cached),
      summary,
      system: {
        osName,
        osBuild,
        cpu: cpuModel,
        motherboard: 'Not queried',
        gpus,
        pnputilText,
        boundInfs,
        junkSizes,
      },
    };
  } finally {
    op.finish();
  }
});

/**
 * Direct pnputil.exe driver removal with dry-run default, pre-flight metadata verification,
 * critical-class blocking, active-device checks, and NO `/force` by default.
 */
handleAuthorized('winsweep:remove-native', async (_event, payload) => {
  const opts = payload && typeof payload === 'object' ? payload : {};
  const op = startOperation(opts.requestId);
  try {
    return await removeDriverPackage(payload, {
      platform: process.platform,
      pnpCache,
      signal: op.signal,
    });
  } finally {
    op.finish();
  }
});

/**
 * Pure native reg.exe query scanner for orphaned driver CLSID/COM keys.
 * Uses bounded concurrency (6 workers), async file existence checks, overall timeout,
 * AbortSignal cancellation, and skips core Windows system binaries.
 */
handleAuthorized('winsweep:scan-registry', async (_event, options) => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Registry scan requires Windows 11.' };
  }

  const opts = options && typeof options === 'object' ? options : {};
  const op = startOperation(opts.requestId);
  const start = Date.now();
  const overallDeadline = start + (Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 45000);
  const summary = createEmptySummary();
  const regBin = resolveSystemBinary('reg.exe');

  try {
    const pnpRes = await pnpCache.getDrivers({ signal: op.signal, timeoutMs: 30000 });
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
      if (op.signal.aborted) {
        summary.cancelled = true;
        break;
      }
      if (Date.now() > overallDeadline) {
        summary.timedOut = true;
        break;
      }

      const hiveRegexBase = root.hive.replace(/\\/g, '\\\\');
      for (const sub of ['InprocServer32', 'LocalServer32']) {
        if (op.signal.aborted || Date.now() > overallDeadline || found.length >= 150) {
          if (op.signal.aborted) summary.cancelled = true;
          else if (Date.now() > overallDeadline) summary.timedOut = true;
          break;
        }

        const q = await runCmd(regBin, ['query', root.hive, '/s', '/f', sub, '/k'], {
          timeoutMs: 25000,
          signal: op.signal,
          windowsHide: true,
        });
        if (!q.ok || !q.stdout) {
          if (q.timedOut) summary.timedOut = true;
          if (q.cancelled) summary.cancelled = true;
          else summary.errors += 1;
          continue;
        }

        const subRe = new RegExp(`^(${hiveRegexBase}\\\\(\\{[0-9A-Fa-f-]{36}\\}))\\\\${sub}$`, 'i');
        const candidates = [];
        for (const line of q.stdout.split(/\r?\n/)) {
          if (candidates.length >= 800) break;
          const trimmed = line.trim();
          const m = trimmed.match(subRe);
          if (!m) continue;
          const keyPath = m[1];
          const clsid = m[2];
          if (!ALLOWED_REG_KEY_RE.test(keyPath)) continue;
          const lowerKey = keyPath.toLowerCase();
          if (seen.has(lowerKey)) continue;
          seen.add(lowerKey);
          candidates.push({ trimmed, keyPath, clsid });
        }

        await mapWithConcurrency(
          candidates,
          6,
          async ({ trimmed, keyPath, clsid }) => {
            if (found.length >= 150) {
              summary.skipped += 1;
              return;
            }
            if (op.signal.aborted) {
              summary.cancelled = true;
              return;
            }
            if (Date.now() > overallDeadline) {
              summary.timedOut = true;
              return;
            }

            summary.scanned += 1;
            const valRes = await runCmd(regBin, ['query', trimmed, '/ve'], {
              timeoutMs: 5000,
              signal: op.signal,
              windowsHide: true,
            });
            if (!valRes.ok || !valRes.stdout) {
              if (valRes.errorType === 'permission_denied' || valRes.errorType === 'not_found') {
                summary.skipped += 1;
              } else {
                summary.errors += 1;
              }
              return;
            }

            const vm = valRes.stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
            if (!vm) {
              summary.skipped += 1;
              return;
            }
            const target = cleanBinaryPath(vm[1]);
            if (!target || !/^[A-Za-z]:\\/.test(stripExtendedPathPrefix(target))) {
              summary.skipped += 1;
              return;
            }
            // Skip core Windows OS binaries & protected directories
            if (isProtectedWindowsBinaryPath(target)) {
              summary.skipped += 1;
              return;
            }
            if (!DRIVER_PATH_HINT_RE.test(target)) {
              summary.skipped += 1;
              return;
            }
            if (await fileExistsAsync(target)) {
              summary.skipped += 1;
              return;
            }

            const lowerTarget = target.toLowerCase();
            const matchesInstalledDriver = installedNames.some(
              (baseName) => lowerTarget.includes(`\\${baseName}`) || lowerTarget.includes(`/${baseName}`)
            );
            if (matchesInstalledDriver) {
              summary.skipped += 1;
              return;
            }

            const nameRes = await runCmd(regBin, ['query', keyPath, '/ve'], {
              timeoutMs: 5000,
              signal: op.signal,
              windowsHide: true,
            });
            const nm = nameRes.ok && nameRes.stdout ? nameRes.stdout.match(/REG_SZ\s+(.+)/i) : null;
            if (found.length < 150) {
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
          },
          op.signal
        );
      }
    }

    summary.durationMs = Date.now() - start;
    return {
      ok: !summary.cancelled,
      cancelled: summary.cancelled,
      keys: found,
      summary,
    };
  } finally {
    op.finish();
  }
});

/**
 * Secure Registry Removal:
 * - Defaults to DRY-RUN preview unless `{ keyPaths, execute: true }` is explicitly supplied
 * - Enforces GUID allowlist & protects core Windows binary references
 * - Exports `.reg` backup and verifies header/size BEFORE deleting
 */
handleAuthorized('winsweep:remove-registry', async (_event, payload) => {
  const op = startOperation(payload && !Array.isArray(payload) ? payload.requestId : undefined);
  try {
    return await removeRegistryKeys(payload, {
      platform: process.platform,
      desktopDir: app.getPath('desktop'),
      signal: op.signal,
    });
  } finally {
    op.finish();
  }
});

/**
 * Lists verified WinSweep `.reg` backup files stored inside Desktop\WinSweep-RegBackup-*.
 * Uses async fs.promises and skips symlinks.
 */
handleAuthorized('winsweep:list-registry-backups', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, backups: [], error: 'Registry backup listing requires Windows 11.' };
  }
  const desktopDir = path.resolve(app.getPath('desktop'));
  const summary = createEmptySummary();
  const start = Date.now();
  let dirs;
  try {
    dirs = await fs.promises.readdir(desktopDir, { withFileTypes: true });
  } catch (err) {
    return {
      ok: false,
      backups: [],
      error: 'Could not read Desktop backup folders: ' + (err instanceof Error ? err.message : String(err)),
      summary: { ...summary, errors: 1, durationMs: Date.now() - start },
    };
  }

  const backups = [];
  for (const d of dirs) {
    if (d.isSymbolicLink() || !d.isDirectory() || !BACKUP_DIR_RE.test(d.name)) continue;
    const folderPath = path.join(desktopDir, d.name);
    if (!isWithinDirectory(folderPath, desktopDir)) continue;
    let files;
    try {
      files = await fs.promises.readdir(folderPath, { withFileTypes: true });
    } catch {
      summary.skipped += 1;
      continue;
    }
    for (const f of files) {
      if (f.isSymbolicLink() || !f.isFile() || !BACKUP_FILE_RE.test(f.name)) continue;
      const fullPath = path.join(folderPath, f.name);
      if (!isWithinDirectory(fullPath, folderPath)) continue;
      summary.scanned += 1;
      try {
        const stat = await fs.promises.lstat(fullPath);
        if (stat.isSymbolicLink() || stat.size <= 0) {
          summary.skipped += 1;
          continue;
        }
        backups.push({
          fileName: f.name,
          folderName: d.name,
          backupFile: fullPath,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        });
      } catch (err) {
        const kind = classifyError(err);
        if (kind === 'permission_denied' || kind === 'locked') summary.skipped += 1;
        else summary.errors += 1;
      }
    }
  }

  backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  summary.durationMs = Date.now() - start;
  return { ok: true, backups: backups.slice(0, 100), summary };
});

/**
 * Restores a validated WinSweep `.reg` backup file strictly confined to Desktop\WinSweep-RegBackup-*.
 * Defaults to dry-run validation unless `execute === true`.
 */
handleAuthorized('winsweep:restore-registry', async (_event, payload) => {
  const op = startOperation(payload && typeof payload === 'object' ? payload.requestId : undefined);
  try {
    return await restoreRegistryBackup(payload, {
      platform: process.platform,
      desktopDir: app.getPath('desktop'),
      signal: op.signal,
    });
  } finally {
    op.finish();
  }
});

// Opens the official Windows 11 System Protection GUI dialog transparently (windowsHide: false)
handleAuthorized('winsweep:create-restore-point', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'System Protection is only available on Windows 11.' };
  }
  const sysProtBin = resolveSystemBinary('SystemPropertiesProtection.exe');
  const res = await runCmd(sysProtBin, [], { timeoutMs: 10000, windowsHide: false });
  return res.ok ? { ok: true } : { ok: false, error: res.error, errorType: res.errorType };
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
