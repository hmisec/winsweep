const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winsweepNative', {
  isDesktop: true,
  detectSystem: (options = {}) =>
    ipcRenderer.invoke('winsweep:detect-system', {
      requestId: options && typeof options.requestId === 'string' ? options.requestId : undefined,
      forceRefresh: Boolean(options && options.forceRefresh),
    }),
  removeNative: (infName, execute = false, force = false, options = {}) =>
    ipcRenderer.invoke('winsweep:remove-native', {
      infName: String(infName || ''),
      execute: Boolean(execute),
      dryRun: !(Boolean(execute)),
      force: Boolean(force),
      requestId: options && typeof options.requestId === 'string' ? options.requestId : undefined,
    }),
  scanRegistry: (options = {}) =>
    ipcRenderer.invoke('winsweep:scan-registry', {
      requestId: options && typeof options.requestId === 'string' ? options.requestId : undefined,
      timeoutMs: options && Number.isFinite(options.timeoutMs) ? options.timeoutMs : undefined,
    }),
  removeRegistry: (keyPaths, execute = false, options = {}) =>
    ipcRenderer.invoke('winsweep:remove-registry', {
      keyPaths: Array.isArray(keyPaths) ? keyPaths : [],
      execute: Boolean(execute),
      dryRun: !(Boolean(execute)),
      requestId: options && typeof options.requestId === 'string' ? options.requestId : undefined,
    }),
  listRegistryBackups: () => ipcRenderer.invoke('winsweep:list-registry-backups'),
  restoreRegistry: (backupFile, execute = false, options = {}) =>
    ipcRenderer.invoke('winsweep:restore-registry', {
      backupFile: String(backupFile || ''),
      execute: Boolean(execute),
      dryRun: !(Boolean(execute)),
      requestId: options && typeof options.requestId === 'string' ? options.requestId : undefined,
    }),
  createRestorePoint: () => ipcRenderer.invoke('winsweep:create-restore-point'),
  cancelOperation: (requestId) =>
    ipcRenderer.invoke(
      'winsweep:cancel-operation',
      typeof requestId === 'string' ? requestId : undefined
    ),
});
