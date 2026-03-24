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
    readSourceText: (workspace: unknown, source: unknown) => ipcRenderer.invoke('workspace:read-source-text', workspace, source),
    writeDatasetExport: (workspace: unknown, exportPayload: unknown) =>
      ipcRenderer.invoke('workspace:write-dataset-export', workspace, exportPayload),
    writeBrowserRunEvidenceBundle: (workspace: unknown, bundle: unknown) =>
      ipcRenderer.invoke('workspace:write-browser-run-evidence-bundle', workspace, bundle),
    writeTrainingDraftManifest: (workspace: unknown, manifestPayload: unknown) =>
      ipcRenderer.invoke('workspace:write-training-draft-manifest', workspace, manifestPayload),
    verifyTrainingDraftManifest: (workspace: unknown, manifestPath: string) =>
      ipcRenderer.invoke('workspace:verify-training-draft-manifest', workspace, manifestPath),
    writeInstalledAssistantPackage: (workspace: unknown, payload: unknown) =>
      ipcRenderer.invoke('workspace:write-installed-assistant-package', workspace, payload),
    verifyInstalledAssistantPackageManifest: (workspace: unknown, manifestPath: string) =>
      ipcRenderer.invoke('workspace:verify-installed-assistant-package-manifest', workspace, manifestPath),
    writeBrowserSkillPackage: (workspace: unknown, payload: unknown) =>
      ipcRenderer.invoke('workspace:write-browser-skill-package', workspace, payload),
    verifyBrowserSkillPackageFiles: (workspace: unknown, manifestPath: string) =>
      ipcRenderer.invoke('workspace:verify-browser-skill-package-files', workspace, manifestPath),
    writeBrowserSkillPatchProposal: (workspace: unknown, payload: unknown) =>
      ipcRenderer.invoke('workspace:write-browser-skill-patch-proposal', workspace, payload),
    verifyBrowserSkillPatchProposalFiles: (workspace: unknown, proposalPath: string) =>
      ipcRenderer.invoke('workspace:verify-browser-skill-patch-proposal-files', workspace, proposalPath),
    writeBrowserSkillHealthReport: (workspace: unknown, payload: unknown) =>
      ipcRenderer.invoke('workspace:write-browser-skill-health-report', workspace, payload),
    verifyBrowserSkillHealthReportFiles: (workspace: unknown, latestPath: string, historyPath: string) =>
      ipcRenderer.invoke('workspace:verify-browser-skill-health-report-files', workspace, latestPath, historyPath),
    normalizeBrowserIntent: (prompt: string) => ipcRenderer.invoke('workspace:normalize-browser-intent', prompt),
    executeAction: (workspace: unknown, type: string, payload: any) => ipcRenderer.invoke('workspace:execute-action', workspace, type, payload),
  },
});
