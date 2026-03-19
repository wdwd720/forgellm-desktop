const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forgeDesktop', {
  platform: process.platform,
  versions: {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node,
  },
  windowControls: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  },
  onWindowStateChange: (callback: (state: { isFocused: boolean; isMaximized: boolean }) => void) => {
    const listener = (_event: unknown, payload: { isFocused: boolean; isMaximized: boolean }) => {
      callback(payload);
    };

    ipcRenderer.on('window-state', listener);

    return () => {
      ipcRenderer.removeListener('window-state', listener);
    };
  },
  workspace: {
    loadSnapshot: (workspace: unknown) => ipcRenderer.invoke('workspace:load-snapshot', workspace),
    saveSnapshot: (snapshot: unknown) => ipcRenderer.invoke('workspace:save-snapshot', snapshot),
    importFiles: (workspace: unknown) => ipcRenderer.invoke('workspace:import-files', workspace),
    importFolder: (workspace: unknown) => ipcRenderer.invoke('workspace:import-folder', workspace),
    prepareSource: (workspace: unknown, source: unknown) => ipcRenderer.invoke('workspace:prepare-source', workspace, source),
    readPreparedSource: (workspace: unknown, sourceId: string) => ipcRenderer.invoke('workspace:read-prepared-source', workspace, sourceId),
    executeAction: (workspace: unknown, type: string, payload: any) => ipcRenderer.invoke('workspace:execute-action', workspace, type, payload),
  },
});
