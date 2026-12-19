const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winsweepNative', {
  isDesktop: true,
  scanNative: () => ipcRenderer.invoke('winsweep:scan-native'),
  removeNative: (infName, execute = false) =>
    ipcRenderer.invoke('winsweep:remove-native', { infName, execute }),
});
