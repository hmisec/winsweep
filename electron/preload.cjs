const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winsweepNative', {
  isDesktop: true,
  detectSystem: () => ipcRenderer.invoke('winsweep:detect-system'),
  removeNative: (infName, execute = false, force = false) =>
    ipcRenderer.invoke('winsweep:remove-native', {
      infName: String(infName || ''),
      execute: Boolean(execute),
      force: Boolean(force),
    }),
  scanRegistry: () => ipcRenderer.invoke('winsweep:scan-registry'),
  removeRegistry: (keyPaths) =>
    ipcRenderer.invoke('winsweep:remove-registry', Array.isArray(keyPaths) ? keyPaths : []),
  listRegistryBackups: () => ipcRenderer.invoke('winsweep:list-registry-backups'),
  restoreRegistry: (backupFile) =>
    ipcRenderer.invoke('winsweep:restore-registry', { backupFile: String(backupFile || '') }),
  createRestorePoint: () => ipcRenderer.invoke('winsweep:create-restore-point'),
});
