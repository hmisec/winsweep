const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winsweepNative', {
  isDesktop: true,
  scanNative: () => ipcRenderer.invoke('winsweep:scan-native'),
  detectSystem: () => ipcRenderer.invoke('winsweep:detect-system'),
  removeNative: (infName, execute = false) =>
    ipcRenderer.invoke('winsweep:remove-native', { infName, execute }),
  createRestorePoint: (label) => ipcRenderer.invoke('winsweep:create-restore-point', label),
});
