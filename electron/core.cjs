'use strict';

const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const ALLOWED_REG_KEY_RE =
  /^HKLM\\SOFTWARE\\(WOW6432Node\\)?Classes\\(CLSID|Interface|TypeLib|AppID)\\\{[0-9A-Fa-f-]{36}\}$/i;

const INF_NAME_RE = /^oem\d+\.inf$/i;
const BACKUP_DIR_RE = /^WinSweep-RegBackup-[A-Za-z0-9_-]{8,32}$/;
const BACKUP_FILE_RE = /^key-\d+-[A-Za-z0-9]{1,16}\.reg$/i;

// Conservative vendor/driver path indicators (checked together with exclusions below)
const DRIVER_PATH_HINT_RE =
  /DriverStore\\FileRepository|System32\\drivers\\|AMD|Radeon|ATICL|NVIDIA|GeForce|nv_|Intel.*(?:gfx|Display|Wireless|Bluetooth|Audio)|igfx|Realtek|rtk|Razer|Logitech|Corsair|Nahimic|SteelSeries|Elgato|ASMedia/i;

// Never flag or delete references pointing into core Windows OS runtime binaries or system directories
const CORE_WINDOWS_BINARY_RE =
  /\\Windows\\(?:(?:System32|SysWOW64)\\(?!DriverStore\\FileRepository\\|drivers\\)|WinSxS\\|Boot\\|servicing\\|SystemApps\\|ImmersiveControlPanel\\|Globalization\\|Fonts\\)|\\Program Files\\WindowsApps\\/i;

// Critical Windows driver classes that must never be removed by this utility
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
  'firmware',
  'computer',
];

const SAFE_ENV_ALLOWLIST = new Set([
  'SYSTEMROOT',
  'WINDIR',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMDATA',
  'LOCALAPPDATA',
  'APPDATA',
  'USERPROFILE',
  'COMMONPROGRAMFILES',
  'COMMONPROGRAMFILES(X86)',
  'SYSTEMDRIVE',
]);

const DEFAULT_CACHE_TTL_MS = 15000;
const DEFAULT_MAX_BUFFER = 16 * 1024 * 1024;
const DEFAULT_MAX_SCAN_FILES = 25000;
const DEFAULT_MAX_SCAN_DEPTH = 12;

function createEmptySummary() {
  return {
    scanned: 0,
    skipped: 0,
    errors: 0,
    modified: 0,
    timedOut: false,
    cancelled: false,
    durationMs: 0,
  };
}

function classifyError(err, stderr = '') {
  const code = err && typeof err === 'object' ? String(err.code || '') : '';
  const name = err && typeof err === 'object' ? String(err.name || '') : '';
  const msg = String(stderr || (err && err.message) || '');

  if (name === 'AbortError' || code === 'ABORT_ERR' || /aborted/i.test(msg)) {
    return 'aborted';
  }
  if ((err && err.killed && err.signal) || code === 'ETIMEDOUT' || /timed?\s*out/i.test(msg)) {
    return 'timeout';
  }
  if (code === 'EACCES' || code === 'EPERM' || /access is denied|erişim engellendi|permission denied/i.test(msg)) {
    return 'permission_denied';
  }
  if (code === 'EBUSY' || code === 'EAGAIN' || /being used by another process|locked|in use/i.test(msg)) {
    return 'locked';
  }
  if (code === 'ENOENT' || /cannot find the path|not found/i.test(msg)) {
    return 'not_found';
  }
  return 'command_failed';
}

function resolveSystemBinary(executableName, env = process.env, platform = process.platform) {
  const safeName = path.basename(String(executableName || '').trim());
  if (!safeName || /[\0\r\n]/.test(safeName)) {
    return '';
  }
  if (platform === 'win32') {
    const sysRoot = env.SystemRoot || env.WINDIR || 'C:\\Windows';
    return path.win32.join(sysRoot, 'System32', safeName);
  }
  return safeName;
}

function runCmd(file, args = [], options = {}) {
  const normalizedOpts =
    typeof options === 'number' ? { timeoutMs: options } : options || {};
  const timeoutMs = Number.isFinite(normalizedOpts.timeoutMs)
    ? Math.max(100, normalizedOpts.timeoutMs)
    : 45000;
  const maxBuffer = Number.isFinite(normalizedOpts.maxBuffer)
    ? normalizedOpts.maxBuffer
    : DEFAULT_MAX_BUFFER;
  const windowsHide = normalizedOpts.windowsHide !== undefined ? Boolean(normalizedOpts.windowsHide) : true;
  const signal = normalizedOpts.signal;
  const execImpl = normalizedOpts.execFileImpl || execFile;

  const safeArgs = Array.isArray(args) ? args.map((a) => String(a)) : [];
  if (!file || /[\0\r\n]/.test(String(file))) {
    return Promise.resolve({
      ok: false,
      error: 'Invalid executable path.',
      errorType: 'invalid_argument',
    });
  }
  for (const arg of safeArgs) {
    if (arg.includes('\0')) {
      return Promise.resolve({
        ok: false,
        error: 'Command argument contains null byte.',
        errorType: 'invalid_argument',
      });
    }
  }

  if (signal && signal.aborted) {
    return Promise.resolve({
      ok: false,
      error: 'Operation cancelled.',
      errorType: 'aborted',
      cancelled: true,
    });
  }

  return new Promise((resolve) => {
    try {
      execImpl(
        file,
        safeArgs,
        {
          timeout: timeoutMs,
          maxBuffer,
          windowsHide,
          signal,
        },
        (err, stdout, stderr) => {
          if (err) {
            const stderrText = String(stderr || '').trim();
            const errorType = classifyError(err, stderrText);
            const fallbackMsg =
              errorType === 'aborted'
                ? 'Operation cancelled.'
                : errorType === 'timeout'
                ? `Command timed out after ${timeoutMs}ms.`
                : errorType === 'permission_denied'
                ? 'Permission denied (run as Administrator).'
                : String(stderrText || err.message || 'Command failed').trim();
            resolve({
              ok: false,
              error: fallbackMsg,
              errorType,
              timedOut: errorType === 'timeout',
              cancelled: errorType === 'aborted',
              code: err.code ? String(err.code) : undefined,
            });
            return;
          }
          resolve({ ok: true, stdout: String(stdout || '').trim() });
        }
      );
    } catch (syncErr) {
      const errorType = classifyError(syncErr);
      resolve({
        ok: false,
        error: syncErr instanceof Error ? syncErr.message : String(syncErr),
        errorType,
        timedOut: errorType === 'timeout',
        cancelled: errorType === 'aborted',
      });
    }
  });
}

function yieldToEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

async function measureFolderAsync(dirPath, options = {}) {
  const start = Date.now();
  const fsApi = options.fsPromises || fs.promises;
  const maxFiles = Number.isFinite(options.maxFiles) ? options.maxFiles : DEFAULT_MAX_SCAN_FILES;
  const maxDepth = Number.isFinite(options.maxDepth) ? options.maxDepth : DEFAULT_MAX_SCAN_DEPTH;
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 15000;
  const signal = options.signal;
  const deadline = start + timeoutMs;

  const summary = createEmptySummary();
  if (!dirPath || typeof dirPath !== 'string' || dirPath.includes('\0')) {
    summary.durationMs = Date.now() - start;
    return { sizeMB: 0, fileCount: 0, summary };
  }

  let totalBytes = 0;
  let fileCount = 0;
  let iterations = 0;
  const stack = [{ dir: dirPath, depth: 0 }];

  while (stack.length > 0 && fileCount < maxFiles) {
    if (signal && signal.aborted) {
      summary.cancelled = true;
      break;
    }
    if (Date.now() > deadline) {
      summary.timedOut = true;
      break;
    }

    const { dir, depth } = stack.pop();
    if (depth > maxDepth) {
      summary.skipped += 1;
      continue;
    }

    let entries;
    try {
      entries = await fsApi.readdir(dir, { withFileTypes: true });
    } catch (err) {
      const kind = classifyError(err);
      if (kind === 'not_found') {
        summary.skipped += 1;
      } else {
        summary.errors += 1;
      }
      continue;
    }

    for (const entry of entries) {
      if (fileCount >= maxFiles) {
        summary.skipped += 1;
        break;
      }
      if (signal && signal.aborted) {
        summary.cancelled = true;
        break;
      }
      if (Date.now() > deadline) {
        summary.timedOut = true;
        break;
      }

      iterations += 1;
      if (iterations % 64 === 0) {
        await yieldToEventLoop();
      }

      const full = path.join(dir, entry.name);
      summary.scanned += 1;

      // Never follow symlinks / junction points during folder measurement
      if (typeof entry.isSymbolicLink === 'function' && entry.isSymbolicLink()) {
        summary.skipped += 1;
        continue;
      }

      if (entry.isDirectory()) {
        stack.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        try {
          const stat = await fsApi.lstat(full);
          if (typeof stat.isSymbolicLink === 'function' && stat.isSymbolicLink()) {
            summary.skipped += 1;
            continue;
          }
          totalBytes += Number(stat.size) || 0;
          fileCount += 1;
        } catch (err) {
          const kind = classifyError(err);
          if (kind === 'permission_denied' || kind === 'locked' || kind === 'not_found') {
            summary.skipped += 1;
          } else {
            summary.errors += 1;
          }
        }
      } else {
        summary.skipped += 1;
      }
    }
  }

  summary.durationMs = Date.now() - start;
  return {
    sizeMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10,
    fileCount,
    summary,
  };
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

function expandEnvVars(str, env = process.env) {
  return String(str || '').replace(/%([^%]+)%/g, (full, name) => {
    const key = String(name || '').toUpperCase();
    if (!SAFE_ENV_ALLOWLIST.has(key)) return full;
    for (const [envKey, envVal] of Object.entries(env)) {
      if (envKey.toUpperCase() === key && typeof envVal === 'string') {
        return envVal;
      }
    }
    return full;
  });
}

function cleanBinaryPath(raw, env = process.env) {
  const trimmed = String(raw || '').replace(/\0/g, '').trim();
  if (!trimmed) return '';
  const quoted = trimmed.match(/^"([^"]+)"/);
  const candidate = quoted ? quoted[1] : trimmed.split(/\s+[-/]/)[0];
  return expandEnvVars(candidate.trim(), env);
}

/**
 * Strips Windows extended-length prefix (\\?\) for consistent regex/path checks.
 */
function stripExtendedPathPrefix(rawPath) {
  const s = String(rawPath || '');
  if (/^\\\\\?\\UNC\\/i.test(s)) return '\\\\' + s.slice(8);
  if (/^\\\\\?\\[A-Za-z]:\\/.test(s)) return s.slice(4);
  return s;
}

function isProtectedWindowsBinaryPath(rawPath) {
  const normalized = stripExtendedPathPrefix(rawPath).replace(/\//g, '\\');
  return CORE_WINDOWS_BINARY_RE.test(normalized);
}

/**
 * Parses `pnputil.exe /enum-drivers` output into a lookup map keyed by lowercase INF name.
 */
function parseInstalledDriversMap(rawText) {
  const map = new Map();
  if (typeof rawText !== 'string' || !rawText.trim()) return map;
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const blocks = cleaned.split(/\r?\n\s*\r?\n/);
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
  if (typeof rawText !== 'string' || !rawText) return bound;
  const regex = /(?:Driver Name|Sürücü Adı|Driver name)\s*:\s*(oem\d+\.inf)/gi;
  let match;
  while ((match = regex.exec(rawText)) !== null) {
    bound.add(match[1].trim().toLowerCase());
  }
  return bound;
}

function isCriticalDriverClass(className) {
  const lower = String(className || '').toLowerCase();
  return CRITICAL_DRIVER_CLASSES.some((c) => lower.includes(c));
}

function isWithinDirectory(candidatePath, baseDir) {
  if (!candidatePath || !baseDir) return false;
  const resolvedBase = path.resolve(String(baseDir));
  const resolvedCandidate = path.resolve(String(candidatePath));
  const rel = path.relative(resolvedBase, resolvedCandidate);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
  return true;
}

function hasValidRegHeader(filePath, fsSync = fs) {
  let fd;
  try {
    const lstat = fsSync.lstatSync(filePath);
    if (typeof lstat.isSymbolicLink === 'function' && lstat.isSymbolicLink()) return false;
    if (typeof lstat.isFile === 'function' && !lstat.isFile()) return false;
    fd = fsSync.openSync(filePath, 'r');
    const buf = Buffer.alloc(128);
    const bytesRead = fsSync.readSync(fd, buf, 0, buf.length, 0);
    if (bytesRead === 0) return false;
    const slice = buf.subarray(0, bytesRead);
    // reg.exe export produces UTF-16 LE with BOM (FF FE)
    const text =
      bytesRead >= 2 && slice[0] === 0xff && slice[1] === 0xfe
        ? slice.subarray(2).toString('utf16le')
        : slice.toString('utf8').replace(/^\uFEFF/, '');
    return text.trimStart().startsWith('Windows Registry Editor Version 5.00');
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fsSync.closeSync(fd);
      } catch {
        // Ignore close error
      }
    }
  }
}

async function fileExistsAsync(targetPath, fsApi = fs.promises) {
  if (!targetPath) return false;
  try {
    await fsApi.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function mapWithConcurrency(items, concurrency, worker, signal) {
  const results = [];
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  let index = 0;

  async function next() {
    while (index < items.length) {
      if (signal && signal.aborted) break;
      const currentIdx = index++;
      const res = await worker(items[currentIdx], currentIdx);
      results[currentIdx] = res;
    }
  }

  const workers = [];
  for (let i = 0; i < limit; i++) {
    workers.push(next());
  }
  await Promise.all(workers);
  return results;
}

/**
 * Creates a TTL cache + in-flight deduplicator for pnputil driver/device queries.
 * Prevents repeatedly spawning `pnputil.exe` during concurrent scans or batch removals.
 */
function createPnpInventoryCache(options = {}) {
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : DEFAULT_CACHE_TTL_MS;
  const nowFn = options.nowFn || (() => Date.now());
  const runCmdFn = options.runCmdFn || runCmd;
  const pnputilBin = options.pnputilBin || resolveSystemBinary('pnputil.exe');

  const cache = new Map();
  const inFlight = new Map();

  async function fetchKey(key, args, fetchOpts = {}) {
    const forceRefresh = Boolean(fetchOpts.forceRefresh);
    const timeoutMs = Number.isFinite(fetchOpts.timeoutMs) ? fetchOpts.timeoutMs : 30000;
    const signal = fetchOpts.signal;

    if (!forceRefresh) {
      const hit = cache.get(key);
      if (hit && nowFn() - hit.timestamp < ttlMs) {
        return { ...hit.value, cached: true };
      }
      if (!signal && inFlight.has(key)) {
        const value = await inFlight.get(key);
        return { ...value, deduplicated: true };
      }
    }

    const promise = runCmdFn(pnputilBin, args, { timeoutMs, signal, windowsHide: true }).then((res) => {
      if (res && res.ok) {
        cache.set(key, { value: res, timestamp: nowFn() });
      }
      inFlight.delete(key);
      return res;
    });

    if (!signal) {
      inFlight.set(key, promise);
    }

    return promise;
  }

  return {
    getDrivers(opts) {
      return fetchKey('drivers', ['/enum-drivers'], opts);
    },
    getConnectedDevices(opts) {
      return fetchKey('devices', ['/enum-devices', '/connected'], opts);
    },
    invalidate() {
      cache.clear();
      inFlight.clear();
    },
  };
}

/**
 * Safe driver removal handler with dry-run by default, pre-flight verification,
 * critical-class blocking, active-device checks, and structured operation summary.
 */
async function removeDriverPackage(payload, deps = {}) {
  const start = Date.now();
  const summary = createEmptySummary();
  const platform = deps.platform || process.platform;
  const runCmdFn = deps.runCmdFn || runCmd;
  const pnpCache = deps.pnpCache || createPnpInventoryCache({ runCmdFn });
  const pnputilBin = deps.pnputilBin || resolveSystemBinary('pnputil.exe', process.env, platform);
  const signal = deps.signal;

  if (platform !== 'win32') {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return { ok: false, error: 'Driver removal requires Windows 11.', summary };
  }
  if (!payload || typeof payload !== 'object') {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return { ok: false, error: 'Invalid removal request payload.', summary };
  }

  const safeInf = String(payload.infName || '').trim().toLowerCase();
  // Default to dry-run unless execute === true AND dryRun !== true
  const execute = payload.execute === true && payload.dryRun !== true;
  const allowForce = payload.force === true;

  if (!INF_NAME_RE.test(safeInf)) {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      error: 'Invalid INF filename format (expected oemXX.inf).',
      dryRun: !execute,
      summary,
    };
  }

  summary.scanned = 1;
  const [pnpRes, devRes] = await Promise.all([
    pnpCache.getDrivers({ signal, timeoutMs: 30000 }),
    pnpCache.getConnectedDevices({ signal, timeoutMs: 30000 }),
  ]);

  if (!pnpRes.ok) {
    summary.errors = 1;
    summary.timedOut = Boolean(pnpRes.timedOut);
    summary.cancelled = Boolean(pnpRes.cancelled);
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      error: pnpRes.error || 'Unable to verify DriverStore package before removal.',
      errorType: pnpRes.errorType,
      dryRun: !execute,
      summary,
    };
  }

  const installedMap = parseInstalledDriversMap(pnpRes.stdout);
  const driverInfo = installedMap.get(safeInf);
  if (!driverInfo) {
    summary.skipped = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      error: `Driver package ${safeInf} was not found in DriverStore.`,
      dryRun: !execute,
      summary,
    };
  }

  if (isCriticalDriverClass(driverInfo.className)) {
    summary.skipped = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      error: `Blocked: ${safeInf} (${driverInfo.className}) belongs to a critical Windows device class.`,
      driverInfo,
      blocked: true,
      dryRun: !execute,
      summary,
    };
  }

  const boundSet = devRes.ok ? parseBoundInfs(devRes.stdout) : new Set();
  const isBound = boundSet.has(safeInf);
  if (isBound && !allowForce) {
    summary.skipped = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      error: `Blocked: ${safeInf} (${driverInfo.originalName}) is currently in use by a connected device.`,
      driverInfo,
      inUse: true,
      blocked: true,
      dryRun: !execute,
      summary,
    };
  }

  if (!execute) {
    summary.durationMs = Date.now() - start;
    return {
      ok: true,
      dryRun: true,
      output: `[DRY-RUN] Validated ${safeInf} (${driverInfo.originalName} · ${driverInfo.provider}). No changes made.`,
      driverInfo,
      inUse: isBound,
      usedForce: false,
      summary,
    };
  }

  // Default behavior omits /force; only appended when explicitly requested for non-critical drivers.
  const args = ['/delete-driver', safeInf, '/uninstall'];
  if (allowForce) {
    args.push('/force');
  }

  const res = await runCmdFn(pnputilBin, args, { timeoutMs: 60000, signal, windowsHide: true });
  if (res.ok) {
    pnpCache.invalidate();
    summary.modified = 1;
    summary.durationMs = Date.now() - start;
    return { ok: true, dryRun: false, output: res.stdout, driverInfo, usedForce: allowForce, summary };
  }

  summary.errors = 1;
  summary.timedOut = Boolean(res.timedOut);
  summary.cancelled = Boolean(res.cancelled);
  summary.durationMs = Date.now() - start;
  return {
    ok: false,
    dryRun: false,
    error: res.error,
    errorType: res.errorType,
    driverInfo,
    usedForce: allowForce,
    summary,
  };
}

/**
 * Safe Registry removal with default dry-run preview mode, GUID allowlist,
 * core Windows path protection, symlink safety, and verified .reg backup BEFORE deletion.
 */
async function removeRegistryKeys(inputPayload, deps = {}) {
  const start = Date.now();
  const summary = createEmptySummary();
  const platform = deps.platform || process.platform;
  const runCmdFn = deps.runCmdFn || runCmd;
  const fsSync = deps.fsSync || fs;
  const desktopDir = path.resolve(String(deps.desktopDir || ''));
  const regBin = deps.regBin || resolveSystemBinary('reg.exe', process.env, platform);
  const signal = deps.signal;

  if (platform !== 'win32') {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      dryRun: true,
      removed: [],
      failed: [],
      previewed: [],
      error: 'Registry cleanup requires Windows 11.',
      summary,
    };
  }

  // Support both legacy array form (treated as DRY-RUN!) and { keyPaths, execute, dryRun } object
  let rawKeys = [];
  let execute = false;
  if (Array.isArray(inputPayload)) {
    rawKeys = inputPayload;
    execute = false;
  } else if (inputPayload && typeof inputPayload === 'object') {
    rawKeys = Array.isArray(inputPayload.keyPaths) ? inputPayload.keyPaths : [];
    execute = inputPayload.execute === true && inputPayload.dryRun !== true;
  }

  const sliced = rawKeys.slice(0, 200);
  const safeKeys = Array.from(
    new Set(
      sliced
        .map((k) => String(k || '').trim().replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM\\'))
        .filter((k) => ALLOWED_REG_KEY_RE.test(k))
    )
  );
  const rejectedCount = sliced.length - safeKeys.length;
  if (rejectedCount > 0) summary.skipped += rejectedCount;

  if (safeKeys.length === 0) {
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      dryRun: !execute,
      removed: [],
      failed: [],
      previewed: [],
      error: 'No valid CLSID/COM driver keys provided.',
      summary,
    };
  }

  let backupDir = '';
  if (execute) {
    if (!desktopDir) {
      summary.errors = 1;
      summary.durationMs = Date.now() - start;
      return {
        ok: false,
        dryRun: false,
        removed: [],
        failed: [],
        previewed: [],
        error: 'Desktop backup directory is unavailable.',
        summary,
      };
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    backupDir = path.join(desktopDir, `WinSweep-RegBackup-${stamp}`);
    if (!isWithinDirectory(backupDir, desktopDir)) {
      summary.errors = 1;
      summary.durationMs = Date.now() - start;
      return {
        ok: false,
        dryRun: false,
        removed: [],
        failed: [],
        previewed: [],
        error: 'Invalid backup directory path.',
        summary,
      };
    }

    try {
      fsSync.mkdirSync(backupDir, { recursive: true });
    } catch (err) {
      summary.errors = 1;
      summary.durationMs = Date.now() - start;
      return {
        ok: false,
        dryRun: false,
        removed: [],
        failed: [],
        previewed: [],
        error: 'Could not create backup folder: ' + (err instanceof Error ? err.message : String(err)),
        summary,
      };
    }
  }

  const removed = [];
  const failed = [];
  const previewed = [];

  for (let i = 0; i < safeKeys.length; i++) {
    if (signal && signal.aborted) {
      summary.cancelled = true;
      break;
    }

    const keyPath = safeKeys[i];
    summary.scanned += 1;

    // Re-verify before deletion that the referenced server binary does not exist & is not a core Windows binary
    let protectedReason = '';
    for (const sub of ['InprocServer32', 'LocalServer32']) {
      const valRes = await runCmdFn(regBin, ['query', `${keyPath}\\${sub}`, '/ve'], {
        timeoutMs: 5000,
        signal,
        windowsHide: true,
      });
      if (valRes && valRes.timedOut) {
        summary.timedOut = true;
      }
      if (valRes && valRes.ok && valRes.stdout) {
        const vm = valRes.stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
        if (vm) {
          const target = cleanBinaryPath(vm[1]);
          if (isProtectedWindowsBinaryPath(target)) {
            protectedReason = 'Protected core Windows system binary reference.';
          } else if (target && /^[A-Za-z]:\\/.test(stripExtendedPathPrefix(target)) && fsSync.existsSync(target)) {
            protectedReason = 'Target file still exists on disk.';
          }
        }
      }
    }

    if (protectedReason) {
      failed.push({ keyPath, error: protectedReason });
      summary.skipped += 1;
      continue;
    }

    if (!execute) {
      previewed.push(keyPath);
      continue;
    }

    const guidMatch = keyPath.match(/\{[0-9A-Fa-f-]{36}\}/);
    const shortId = guidMatch ? guidMatch[0].replace(/[^A-Za-z0-9]/g, '').slice(0, 8) : String(i + 1);
    const backupFile = path.join(backupDir, `key-${i + 1}-${shortId}.reg`);

    const exp = await runCmdFn(regBin, ['export', keyPath, backupFile, '/y'], {
      timeoutMs: 20000,
      signal,
      windowsHide: true,
    });
    let backupReady = false;
    try {
      backupReady =
        exp.ok &&
        fsSync.existsSync(backupFile) &&
        fsSync.statSync(backupFile).size > 0 &&
        hasValidRegHeader(backupFile, fsSync);
    } catch {
      backupReady = false;
    }

    if (!backupReady) {
      failed.push({
        keyPath,
        error: exp.error || 'Backup verification failed; deletion aborted to protect your registry.',
      });
      summary.errors += 1;
      continue;
    }

    const del = await runCmdFn(regBin, ['delete', keyPath, '/f'], {
      timeoutMs: 20000,
      signal,
      windowsHide: true,
    });
    if (del.ok) {
      removed.push(keyPath);
      summary.modified += 1;
    } else {
      failed.push({ keyPath, error: del.error || 'Deletion failed (run as Administrator).' });
      summary.errors += 1;
      if (del.timedOut) summary.timedOut = true;
    }
  }

  summary.durationMs = Date.now() - start;
  return {
    ok: execute ? removed.length > 0 || failed.length === 0 : true,
    dryRun: !execute,
    removed,
    failed,
    previewed,
    backupDir: execute ? backupDir : undefined,
    summary,
  };
}

/**
 * Restores a validated WinSweep `.reg` backup file strictly confined to Desktop\WinSweep-RegBackup-*.
 * Defaults to dry-run validation unless `execute === true`.
 */
async function restoreRegistryBackup(payload, deps = {}) {
  const start = Date.now();
  const summary = createEmptySummary();
  const platform = deps.platform || process.platform;
  const runCmdFn = deps.runCmdFn || runCmd;
  const fsSync = deps.fsSync || fs;
  const desktopDir = path.resolve(String(deps.desktopDir || ''));
  const regBin = deps.regBin || resolveSystemBinary('reg.exe', process.env, platform);
  const signal = deps.signal;

  if (platform !== 'win32') {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return { ok: false, dryRun: true, error: 'Registry restore requires Windows 11.', summary };
  }

  const rawPath = payload && typeof payload === 'object' ? String(payload.backupFile || '').trim() : '';
  const execute = Boolean(payload && typeof payload === 'object' && payload.execute === true && payload.dryRun !== true);
  if (!rawPath) {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return { ok: false, dryRun: !execute, error: 'No backup file specified.', summary };
  }

  const resolved = path.resolve(rawPath);
  if (!desktopDir || !isWithinDirectory(resolved, desktopDir)) {
    summary.skipped = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      dryRun: !execute,
      error: 'Backup file must reside inside your Desktop WinSweep backup folder.',
      summary,
    };
  }

  const relParts = path.relative(desktopDir, resolved).split(path.sep);
  if (relParts.length !== 2 || !BACKUP_DIR_RE.test(relParts[0]) || !BACKUP_FILE_RE.test(relParts[1])) {
    summary.skipped = 1;
    summary.durationMs = Date.now() - start;
    return { ok: false, dryRun: !execute, error: 'Invalid backup file name or directory.', summary };
  }

  summary.scanned = 1;
  if (!fsSync.existsSync(resolved) || !hasValidRegHeader(resolved, fsSync)) {
    summary.errors = 1;
    summary.durationMs = Date.now() - start;
    return {
      ok: false,
      dryRun: !execute,
      error: 'Selected file is missing or not a valid Windows .reg backup.',
      summary,
    };
  }

  if (!execute) {
    summary.durationMs = Date.now() - start;
    return {
      ok: true,
      dryRun: true,
      restoredFile: resolved,
      summary,
    };
  }

  const res = await runCmdFn(regBin, ['import', resolved], { timeoutMs: 20000, signal, windowsHide: true });
  summary.durationMs = Date.now() - start;
  if (res.ok) {
    summary.modified = 1;
    return { ok: true, dryRun: false, restoredFile: resolved, summary };
  }
  summary.errors = 1;
  summary.timedOut = Boolean(res.timedOut);
  summary.cancelled = Boolean(res.cancelled);
  return {
    ok: false,
    dryRun: false,
    error: res.error || 'Registry restore failed (run as Administrator).',
    errorType: res.errorType,
    summary,
  };
}

module.exports = {
  ALLOWED_REG_KEY_RE,
  INF_NAME_RE,
  BACKUP_DIR_RE,
  BACKUP_FILE_RE,
  DRIVER_PATH_HINT_RE,
  CORE_WINDOWS_BINARY_RE,
  CRITICAL_DRIVER_CLASSES,
  createEmptySummary,
  classifyError,
  resolveSystemBinary,
  runCmd,
  measureFolderAsync,
  inferVendor,
  expandEnvVars,
  cleanBinaryPath,
  stripExtendedPathPrefix,
  isProtectedWindowsBinaryPath,
  parseInstalledDriversMap,
  parseBoundInfs,
  isCriticalDriverClass,
  isWithinDirectory,
  hasValidRegHeader,
  fileExistsAsync,
  mapWithConcurrency,
  createPnpInventoryCache,
  removeDriverPackage,
  removeRegistryKeys,
  restoreRegistryBackup,
};
