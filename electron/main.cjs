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

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
