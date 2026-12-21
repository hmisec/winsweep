import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  buildSystemReport,
  sanitizeSystemReport,
  findSensitiveKeys,
  parsePnputilOutput,
  parsePnputilOutputAsync,
  parseSystemImport,
  parseSystemImportAsync,
  parseRegistryImport,
  generateRemovalScript,
  generateRegistryRemovalReg,
  generateRegistryBackupAndRemovePs1,
  escapePowerShellSingleQuote,
  isCriticalDriverClass,
  isProtectedWindowsBinaryPath,
} from '../src/utils/systemScanner.ts';
import { toCsv } from '../src/utils/export.ts';

const require = createRequire(import.meta.url);
const core = require('../electron/core.cjs');

const SAMPLE_PNPUTIL_EN = `Microsoft PnP Utility

Published Name:     oem12.inf
Original Name:      amd_radeon_display.inf
Provider Name:      Advanced Micro Devices, Inc.
Class Name:         Display
Driver Version:     05/12/2025 32.0.12011.1036
Signer Name:        Microsoft Windows Hardware Compatibility Publisher

Published Name:     oem34.inf
Original Name:      stornvme_vendor.inf
Provider Name:      Contoso Storage
Class Name:         SCSIAdapter
Driver Version:     01/15/2024 10.0.22621.1
Signer Name:        Microsoft Windows

Published Name:     oem55.inf
Original Name:      netrtwlane.inf
Provider Name:      Realtek Semiconductor Corp.
Class Name:         Net
Driver Version:     03/20/2024 6001.15.123.0
Signer Name:        Microsoft Windows
`;

const SAMPLE_PNPUTIL_TR = `Microsoft PnP Yardımcı Programı

Yayımlanan Ad:      oem77.inf
Özgün Ad:           ses_sürücüsü_özel (v2) [test]'s.inf
Sağlayıcı Adı:      Realtek Audio
Sınıf Adı:          MEDIA
Sürücü Sürümü:      11/02/2024 6.0.9500.1
İmzalayan Adı:      Microsoft Windows
`;

const SAMPLE_DEVICES_CONNECTED = `
Instance ID: PCI\\VEN_1002&DEV_744C
Driver Name: oem12.inf
`;

const VALID_CLSID = 'HKLM\\SOFTWARE\\Classes\\CLSID\\{11111111-2222-3333-4444-555555555555}';
const VALID_CLSID_2 = 'HKLM\\SOFTWARE\\Classes\\CLSID\\{AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE}';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'winsweep-test-'));
}

// ---------------------------------------------------------------------------
// 1. Dry-Run / Preview Safety Guarantees (No Modifications)
// ---------------------------------------------------------------------------

test('removeDriverPackage defaults to dry-run and performs zero delete commands', async () => {
  const calls = [];
  const mockRun = async (bin, args) => {
    calls.push({ bin, args });
    if (args[0] === '/enum-drivers') return { ok: true, stdout: SAMPLE_PNPUTIL_EN + '\n\n' + SAMPLE_PNPUTIL_TR };
    if (args[0] === '/enum-devices') return { ok: true, stdout: SAMPLE_DEVICES_CONNECTED };
    if (args[0] === '/delete-driver') throw new Error('MUST NOT DELETE IN DRY-RUN');
    return { ok: true, stdout: '' };
  };

  const cache = core.createPnpInventoryCache({ runCmdFn: mockRun, pnputilBin: 'pnputil.exe' });
  const res = await core.removeDriverPackage(
    { infName: 'oem77.inf' }, // execute omitted -> dry-run by default
    { platform: 'win32', runCmdFn: mockRun, pnpCache: cache, pnputilBin: 'pnputil.exe' }
  );

  assert.equal(res.ok, true);
  assert.equal(res.dryRun, true);
  assert.equal(res.summary.modified, 0);
  assert.equal(res.summary.scanned, 1);
  assert.equal(calls.some((c) => c.args.includes('/delete-driver')), false);
});

test('removeRegistryKeys defaults to dry-run for both array and object payloads', async () => {
  const calls = [];
  const mockRun = async (_bin, args) => {
    calls.push(args);
    if (args[0] === 'query') return { ok: true, stdout: '    (Default)    REG_SZ    C:\\Drivers\\Realtek\\old.dll' };
    if (args[0] === 'delete' || args[0] === 'export') {
      throw new Error('MUST NOT MODIFY REGISTRY OR DISK IN DRY-RUN');
    }
    return { ok: true, stdout: '' };
  };
  const fakeFs = {
    existsSync: () => false,
    mkdirSync: () => {
      throw new Error('MUST NOT CREATE BACKUP DIR IN DRY-RUN');
    },
  };

  const resArray = await core.removeRegistryKeys([VALID_CLSID], {
    platform: 'win32',
    runCmdFn: mockRun,
    fsSync: fakeFs,
    desktopDir: 'C:\\Users\\Test\\Desktop',
  });
  assert.equal(resArray.ok, true);
  assert.equal(resArray.dryRun, true);
  assert.deepEqual(resArray.previewed, [VALID_CLSID]);
  assert.deepEqual(resArray.removed, []);
  assert.equal(resArray.summary.modified, 0);
  assert.equal(calls.some((a) => a[0] === 'delete' || a[0] === 'export'), false);

  const resObj = await core.removeRegistryKeys(
    { keyPaths: [VALID_CLSID], dryRun: true, execute: true },
    { platform: 'win32', runCmdFn: mockRun, fsSync: fakeFs, desktopDir: 'C:\\Users\\Test\\Desktop' }
  );
  assert.equal(resObj.dryRun, true);
  assert.equal(resObj.summary.modified, 0);
});

test('restoreRegistryBackup defaults to dry-run and validates backup path strictly', async () => {
  const tmpDesktop = makeTempDir();
  try {
    const backupFolder = path.join(tmpDesktop, 'WinSweep-RegBackup-2026-12-21T10-00-00');
    fs.mkdirSync(backupFolder, { recursive: true });
    const backupFile = path.join(backupFolder, 'key-1-11111111.reg');
    fs.writeFileSync(backupFile, 'Windows Registry Editor Version 5.00\r\n', 'utf8');

    let importCalled = false;
    const mockRun = async (_bin, args) => {
      if (args[0] === 'import') importCalled = true;
      return { ok: true, stdout: '' };
    };

    const res = await core.restoreRegistryBackup(
      { backupFile }, // execute omitted -> dry-run
      { platform: 'win32', desktopDir: tmpDesktop, runCmdFn: mockRun, regBin: 'reg.exe' }
    );
    assert.equal(res.ok, true);
    assert.equal(res.dryRun, true);
    assert.equal(res.summary.modified, 0);
    assert.equal(importCalled, false);

    // Path traversal attempt outside backup dir must be rejected
    const escapeRes = await core.restoreRegistryBackup(
      { backupFile: path.join(tmpDesktop, '..', 'evil.reg'), execute: true },
      { platform: 'win32', desktopDir: tmpDesktop, runCmdFn: mockRun, regBin: 'reg.exe' }
    );
    assert.equal(escapeRes.ok, false);
    assert.equal(importCalled, false);
  } finally {
    fs.rmSync(tmpDesktop, { recursive: true, force: true });
  }
});

test('generated PowerShell scripts default to DRY-RUN and require -Execute switch', () => {
  const drivers = parsePnputilOutput(SAMPLE_PNPUTIL_EN + '\n\n' + SAMPLE_PNPUTIL_TR, ['oem12.inf']);
  const script = generateRemovalScript(drivers, true, false, true);
  assert.match(script, /\[switch\]\$Execute/);
  assert.match(script, /\$isDryRun = -not \$Execute\.IsPresent/);
  assert.match(script, /\[DRY-RUN\]/);
  // Critical classes (SCSIAdapter oem34, Net oem55) and active bound oem12 must NOT appear
  assert.equal(script.includes('oem12.inf'), false);
  assert.equal(script.includes('oem34.inf'), false);
  assert.equal(script.includes('oem55.inf'), false);
  assert.equal(script.includes('oem77.inf'), true);

  const regScript = generateRegistryBackupAndRemovePs1([
    {
      id: 'r1',
      keyPath: VALID_CLSID,
      clsid: '{11111111-2222-3333-4444-555555555555}',
      displayName: "AMD's $evil `$(calc.exe) ; test",
      keyType: 'COM',
      architecture: '64-bit',
      provider: 'AMD',
      missingTarget: 'C:\\Program Files\\AMD\\old.dll',
      reason: 'Missing',
      risk: 'low',
      detectedAt: new Date().toISOString(),
    },
  ]);
  assert.match(regScript, /\[switch\]\$Execute/);
  assert.match(regScript, /\[DRY-RUN\]/);
  assert.match(regScript, /-LiteralPath \$bak/);
  assert.match(regScript, /GetFolderPath\('Desktop'\)/);
});

test('removeDriverPackage blocks critical classes (SCSIAdapter, Net) and active bound drivers', async () => {
  const mockRun = async (_bin, args) => {
    if (args[0] === '/enum-drivers') return { ok: true, stdout: SAMPLE_PNPUTIL_EN };
    if (args[0] === '/enum-devices') return { ok: true, stdout: SAMPLE_DEVICES_CONNECTED };
    return { ok: true, stdout: '' };
  };
  const cache = core.createPnpInventoryCache({ runCmdFn: mockRun, pnputilBin: 'pnputil.exe' });

  const storageRes = await core.removeDriverPackage(
    { infName: 'oem34.inf', execute: true, force: true },
    { platform: 'win32', runCmdFn: mockRun, pnpCache: cache }
  );
  assert.equal(storageRes.ok, false);
  assert.equal(storageRes.blocked, true);

  const netRes = await core.removeDriverPackage(
    { infName: 'oem55.inf', execute: true, force: true },
    { platform: 'win32', runCmdFn: mockRun, pnpCache: cache }
  );
  assert.equal(netRes.ok, false);
  assert.equal(netRes.blocked, true);

  const boundRes = await core.removeDriverPackage(
    { infName: 'oem12.inf', execute: true, force: false },
    { platform: 'win32', runCmdFn: mockRun, pnpCache: cache }
  );
  assert.equal(boundRes.ok, false);
  assert.equal(boundRes.inUse, true);
  assert.equal(boundRes.blocked, true);
});

test('removeRegistryKeys blocks core Windows system paths and aborts if backup fails', async () => {
  const tmpDesktop = makeTempDir();
  try {
    let deleteCalled = false;
    const mockRun = async (_bin, args) => {
      if (args[0] === 'query' && args[1].startsWith(VALID_CLSID)) {
        return { ok: true, stdout: '    (Default)    REG_SZ    C:\\Windows\\System32\\kernel32.dll' };
      }
      if (args[0] === 'query' && args[1].startsWith(VALID_CLSID_2)) {
        return { ok: true, stdout: '    (Default)    REG_SZ    C:\\Drivers\\AMD\\missing.dll' };
      }
      if (args[0] === 'export') {
        return { ok: false, error: 'Access denied writing backup' };
      }
      if (args[0] === 'delete') {
        deleteCalled = true;
        return { ok: true, stdout: '' };
      }
      return { ok: true, stdout: '' };
    };

    const res = await core.removeRegistryKeys(
      { keyPaths: [VALID_CLSID, VALID_CLSID_2], execute: true },
      { platform: 'win32', runCmdFn: mockRun, desktopDir: tmpDesktop, regBin: 'reg.exe' }
    );
    assert.equal(deleteCalled, false);
    assert.equal(res.removed.length, 0);
    assert.equal(res.failed.length, 2);
    assert.equal(res.summary.skipped, 1);
    assert.equal(res.summary.errors, 1);
    assert.equal(res.summary.modified, 0);
  } finally {
    fs.rmSync(tmpDesktop, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 2. winsweep-system.json Schema, Sensitive Data Redaction, Corrupt Inputs
// ---------------------------------------------------------------------------

test('buildSystemReport produces valid schema-compliant JSON and strips sensitive fields', () => {
  const dirtyInput = {
    System: {
      osName: 'Microsoft Windows 11 Pro',
      osBuild: '26100',
      cpu: 'AMD Ryzen 7 7800X3D',
      serialNumber: 'SECRET-SERIAL-1234',
      hostname: 'ALICE-PC',
      username: 'alice',
      macAddress: 'AA:BB:CC:DD:EE:FF',
      ipAddress: '192.168.1.42',
      sid: 'S-1-5-21-9999',
      gpus: [
        null,
        { name: 'AMD Radeon RX 7900 XTX', driverVersion: '32.0.12011.1036', vendor: 'AMD', uuid: 'SECRET-UUID' },
      ],
    },
    apiKey: 'AIza-secret',
    email: 'alice@example.com',
    boundInfs: ['OEM12.INF', 'bad-value', 'oem12.inf'],
    pnputilText: 'Path: C:\\Users\\AliceSecret\\Desktop\\driver.inf\n' + SAMPLE_PNPUTIL_EN,
  };

  const jsonStr = buildSystemReport(dirtyInput);
  const parsed = JSON.parse(jsonStr);

  assert.equal(parsed.schemaVersion, 1);
  assert.ok(!Number.isNaN(Date.parse(parsed.generatedAt)));
  assert.equal(parsed.system.osName, 'Microsoft Windows 11 Pro');
  assert.equal(parsed.system.gpus.length, 1);
  assert.deepEqual(parsed.boundInfs, ['oem12.inf']);
  assert.deepEqual(findSensitiveKeys(parsed), []);
  assert.equal(jsonStr.includes('AliceSecret'), false);
  assert.equal(jsonStr.includes('SECRET-SERIAL-1234'), false);
  assert.equal(jsonStr.includes('192.168.1.42'), false);
  assert.equal(parsed.pnputilText.includes('C:\\Users\\<USER>\\Desktop\\driver.inf'), true);
});

test('parseSystemImport handles UTF-8 BOM, null GPU entries, corrupt/truncated JSON, and empty input without crashing', async () => {
  // PowerShell 5.1 UTF-8 BOM
  const withBom = '\uFEFF' + buildSystemReport({
    System: {
      osName: 'Windows 11',
      osBuild: '26100',
      cpu: 'Intel Core i9',
      gpus: [{ name: 'Intel Arc B580', driverVersion: '32.0.1', vendor: 'Intel' }],
    },
    boundInfs: ['oem12.inf'],
    pnputilText: SAMPLE_PNPUTIL_EN,
  });
  const okRes = parseSystemImport(withBom);
  assert.equal(okRes.systemInfo?.detected, true);
  assert.equal(okRes.systemInfo?.source, 'ps_import');
  assert.equal(okRes.drivers.length, 3);
  assert.equal(okRes.summary.errors, 0);

  // Corrupt / truncated JSON
  const corrupt = parseSystemImport('{ "System": { "osName": "Win11", "gpus": [null,');
  assert.equal(corrupt.drivers.length, 0);
  assert.equal(corrupt.systemInfo, null);
  assert.equal(corrupt.summary.errors, 1);

  // Malformed GPU array & missing pnputilText
  const partial = sanitizeSystemReport({ System: { gpus: [null, 'oops', 123, {}] }, pnputilText: null });
  assert.equal(partial.system.gpus.length, 1);
  assert.equal(partial.system.gpus[0].name, 'Unknown GPU');
  assert.equal(partial.pnputilText, '');

  // Async import on empty & non-string input
  const emptyRes = await parseSystemImportAsync('   ');
  assert.equal(emptyRes.drivers.length, 0);
  assert.equal(emptyRes.summary.scanned, 0);

  const nullRes = await parseSystemImportAsync(/** @type {any} */ (null));
  assert.equal(nullRes.drivers.length, 0);
  assert.equal(nullRes.summary.errors, 1);
});

// ---------------------------------------------------------------------------
// 3. Permission Errors, Empty Results, Timeouts, Cancellation & Caching
// ---------------------------------------------------------------------------

test('runCmd cleanly classifies permission denied, timeout, and AbortSignal cancellation', async () => {
  const permRes = await core.runCmd('reg.exe', ['query', 'HKLM\\Test'], {
    execFileImpl: (_f, _a, _o, cb) => cb(Object.assign(new Error('Access is denied.'), { code: 'EACCES' }), '', 'Access is denied.'),
  });
  assert.equal(permRes.ok, false);
  assert.equal(permRes.errorType, 'permission_denied');

  const timeoutRes = await core.runCmd('pnputil.exe', ['/enum-drivers'], {
    timeoutMs: 100,
    execFileImpl: (_f, _a, _o, cb) => cb(Object.assign(new Error('Timed out'), { killed: true, signal: 'SIGTERM' }), '', ''),
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.timedOut, true);
  assert.equal(timeoutRes.errorType, 'timeout');

  const controller = new AbortController();
  controller.abort();
  const abortRes = await core.runCmd('pnputil.exe', ['/enum-drivers'], { signal: controller.signal });
  assert.equal(abortRes.ok, false);
  assert.equal(abortRes.cancelled, true);
  assert.equal(abortRes.errorType, 'aborted');

  // Null byte injection rejected before spawning
  const nullByteRes = await core.runCmd('pnputil.exe', ['oem1.inf\0evil']);
  assert.equal(nullByteRes.ok, false);
  assert.equal(nullByteRes.errorType, 'invalid_argument');
});

test('measureFolderAsync skips permission-denied/locked files and symlinks without failing', async () => {
  const tmpDir = makeTempDir();
  try {
    const goodFile = path.join(tmpDir, 'ok.bin');
    const lockedFile = path.join(tmpDir, 'locked.bin');
    fs.writeFileSync(goodFile, Buffer.alloc(1024));
    fs.writeFileSync(lockedFile, Buffer.alloc(2048));

    const wrappedFs = {
      readdir: fs.promises.readdir.bind(fs.promises),
      lstat: async (p) => {
        if (p.endsWith('locked.bin')) {
          throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' });
        }
        return fs.promises.lstat(p);
      },
    };

    const measured = await core.measureFolderAsync(tmpDir, { fsPromises: wrappedFs, timeoutMs: 5000 });
    assert.equal(measured.fileCount, 1);
    assert.equal(measured.summary.skipped >= 1, true);
    assert.equal(measured.summary.errors, 0);

    // Non-existent dir returns empty cleanly
    const missing = await core.measureFolderAsync(path.join(tmpDir, 'does-not-exist'));
    assert.equal(missing.fileCount, 0);
    assert.equal(missing.sizeMB, 0);

    // Pre-aborted signal returns cancelled summary immediately
    const ac = new AbortController();
    ac.abort();
    const cancelled = await core.measureFolderAsync(tmpDir, { signal: ac.signal });
    assert.equal(cancelled.summary.cancelled, true);
    assert.equal(cancelled.fileCount, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PnP inventory cache deduplicates concurrent calls, serves TTL hits, and invalidates after removal', async () => {
  let invocations = 0;
  let now = 1000;
  const mockRun = async (_bin, args) => {
    invocations += 1;
    await new Promise((r) => setTimeout(r, 15));
    if (args[0] === '/enum-drivers') return { ok: true, stdout: SAMPLE_PNPUTIL_TR };
    if (args[0] === '/enum-devices') return { ok: true, stdout: '' };
    return { ok: true, stdout: 'Deleted' };
  };

  const cache = core.createPnpInventoryCache({
    ttlMs: 10000,
    nowFn: () => now,
    runCmdFn: mockRun,
    pnputilBin: 'pnputil.exe',
  });

  // 3 concurrent calls must collapse to 1 invocation
  const [r1, r2, r3] = await Promise.all([cache.getDrivers(), cache.getDrivers(), cache.getDrivers()]);
  assert.equal(invocations, 1);
  assert.equal(r1.ok && r2.ok && r3.ok, true);

  // Within TTL -> cached hit
  const hit = await cache.getDrivers();
  assert.equal(invocations, 1);
  assert.equal(hit.cached, true);

  // Execute removal -> invalidates cache
  const rem = await core.removeDriverPackage(
    { infName: 'oem77.inf', execute: true },
    { platform: 'win32', runCmdFn: mockRun, pnpCache: cache, pnputilBin: 'pnputil.exe' }
  );
  assert.equal(rem.ok, true);
  assert.equal(rem.summary.modified, 1);

  await cache.getDrivers();
  // Calls: 1 (enum-drivers) + 1 (enum-devices) + 1 (delete-driver) + 1 (post-invalidation enum-drivers) = 4
  assert.equal(invocations, 4);
});

test('parsePnputilOutputAsync supports AbortSignal cancellation on large dumps', async () => {
  const bigDump = Array.from({ length: 250 }, (_, i) => `
Published Name: oem${i + 1}.inf
Original Name: drv_${i + 1}.inf
Provider Name: Vendor ${i + 1}
Class Name: MEDIA
Driver Version: 01/01/2025 1.0.${i}
`).join('\n');

  const controller = new AbortController();
  controller.abort();
  const res = await parsePnputilOutputAsync(bigDump, [], { signal: controller.signal, chunkSize: 10 });
  assert.equal(res.summary.cancelled, true);
  assert.equal(res.drivers.length, 0);
});

// ---------------------------------------------------------------------------
// 4. Long Paths, Special Characters, Injection Escaping, CSV Safety
// ---------------------------------------------------------------------------

test('long paths (>260 chars), extended \\\\?\\ prefix, Turkish Unicode and special characters are handled safely', () => {
  const longDir = 'C:\\Drivers\\' + 'ÇokUzun_Klasör_Adı_[Test]_(v2)$'.repeat(12) + '\\amd_drv.inf';
  assert.ok(longDir.length > 260);

  const extendedProtected = `\\\\?\\C:\\Windows\\WinSxS\\${'a'.repeat(260)}\\core.dll`;
  assert.equal(isProtectedWindowsBinaryPath(extendedProtected), true);
  assert.equal(core.isProtectedWindowsBinaryPath(extendedProtected), true);
  assert.equal(isProtectedWindowsBinaryPath('C:\\Windows\\System32\\DriverStore\\FileRepository\\nv.dll'), false);
  assert.equal(isProtectedWindowsBinaryPath('C:\\Windows\\Boot\\EFI\\bootmgfw.efi'), true);

  const dump = `
Published Name: oem99.inf
Original Name: ${longDir}
Provider Name: Örnek Sağlayıcı's $(Invoke-Expression 'bad') ; \`id\`
Class Name: Display
Driver Version: 12/21/2026 32.0.1
`;
  const drivers = parsePnputilOutput(dump);
  assert.equal(drivers.length, 1);
  assert.equal(drivers[0].infName, 'oem99.inf');
  assert.ok(drivers[0].originalName.length > 260);

  // Single-quote escaping neutralizes breakouts and control chars
  const escaped = escapePowerShellSingleQuote("a'b\r\nc\x00d");
  assert.equal(escaped, "a''b cd");

  // Script generation must neutralize malicious driver name/provider
  const script = generateRemovalScript(
    [
      {
        ...drivers[0],
        originalName: "evil'; Remove-Item C:\\ -Recurse; #",
        provider: 'Test\nInvoke-WebRequest http://evil',
        status: 'orphaned',
        risk: 'low',
        locked: false,
      },
    ],
    false
  );
  // Comment lines must not contain unescaped newlines breaking into executable commands
  assert.equal(script.includes('\nInvoke-WebRequest'), false);
  assert.equal(script.includes('\nRemove-Item'), false);
});

test('parseRegistryImport rejects core Windows paths and accepts valid GUIDs with special display names', () => {
  const payload = JSON.stringify([
    {
      keyPath: VALID_CLSID,
      displayName: 'Türkçe Ses Bileşeni (64-bit) [Eski]',
      missingTarget: 'C:\\Program Files\\Realtek\\Audio\\missing [1].dll',
      keyType: 'COM',
    },
    {
      keyPath: VALID_CLSID_2,
      displayName: 'Core OS DLL',
      missingTarget: 'C:\\Windows\\System32\\ole32.dll',
      keyType: 'COM',
    },
  ]);
  const parsed = parseRegistryImport('\uFEFF' + payload);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].keyPath, VALID_CLSID);

  const regFile = generateRegistryRemovalReg(parsed);
  assert.match(regFile, /^Windows Registry Editor Version 5\.00/);
  assert.match(regFile, /\[-HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\CLSID\\\{11111111-2222-3333-4444-555555555555\}\]/);
});

test('isCriticalDriverClass matches consistently between Electron core and renderer scanner', () => {
  for (const cls of ['DiskDrive', 'SCSIAdapter', 'Storage', 'Net', 'Firmware', 'Keyboard', 'Mouse', 'Processor', 'SecurityDevices', 'Computer']) {
    assert.equal(isCriticalDriverClass(cls), true, `Expected ${cls} critical in scanner`);
    assert.equal(core.isCriticalDriverClass(cls), true, `Expected ${cls} critical in core`);
  }
  assert.equal(isCriticalDriverClass('MEDIA'), false);
  assert.equal(core.isCriticalDriverClass('MEDIA'), false);
});

test('toCsv neutralizes formula injection payloads', () => {
  const csv = toCsv(
    ['INF', 'Provider', 'SizeMB'],
    [
      ['oem1.inf', '=cmd|"/C calc"!A0', 12.5],
      ['oem2.inf', '+SUM(A1:A2)', 0],
      ['oem3.inf', '@evil,name', 3],
    ]
  );
  assert.match(csv, /'=cmd\|/);
  assert.match(csv, /'\+SUM/);
  assert.match(csv, /"'@evil,name"/);
  assert.match(csv, /,12\.5$/m);
});
