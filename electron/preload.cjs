const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winsweepNative', {
  isDesktop: true,
  detectSystem: () => ipcRenderer.invoke('winsweep:detect-system'),
  removeNative: (infName, execute = false) =>
    ipcRenderer.invoke('winsweep:remove-native', { infName, execute }),
  scanRegistry: () => ipcRenderer.invoke('winsweep:scan-registry'),
  removeRegistry: (keyPaths) => ipcRenderer.invoke('winsweep:remove-registry', keyPaths),
  createRestorePoint: (label) => ipcRenderer.invoke('winsweep:create-restore-point', label),
});
