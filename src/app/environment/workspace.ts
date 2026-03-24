import type {
  ActionType,
  AssistantPackageManifestVerifyResult,
  AssistantPackageWritePayload,
  AssistantPackageWriteResult,
  BrowserSkillHealthReportVerifyResult,
  BrowserSkillHealthReportWritePayload,
  BrowserSkillHealthReportWriteResult,
  BrowserSkillPackageVerifyResult,
  BrowserSkillPackageWritePayload,
  BrowserSkillPackageWriteResult,
  BrowserSkillPatchProposalWritePayload,
  BrowserSkillPatchProposalWriteResult,
  BrowserSkillPatchProposalVerifyResult,
  BrowserIntentNormalizationOutcome,
  DatasetExportWriteResult,
  PreparedDatasetExportFilePayload,
  ProjectTrainingDraftManifestPayload,
  TrainingDraftManifestVerifyResult,
  TrainingDraftManifestWriteResult,
  WorkspaceConfig,
  WorkspaceSnapshot,
  WorkspaceSourceTextReadResult,
  WorkspaceSourceRecord,
  BrowserRunEvidenceBundle,
  BrowserRunEvidenceBundleWriteResult,
} from '@/types/mvp';

const previewSnapshotKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace::${workspace.id}::${workspace.path}`;

const previewDatasetExportsKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-datasets::${workspace.id}::${workspace.path}`;

const previewTrainingDraftsKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-training-drafts::${workspace.id}::${workspace.path}`;

const previewAssistantPackagesKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-assistant-packages::${workspace.id}::${workspace.path}`;

const previewBrowserRunsKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-browser-runs::${workspace.id}::${workspace.path}`;

const previewBrowserSkillsKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-browser-skills::${workspace.id}::${workspace.path}`;

const previewBrowserSkillPatchesKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-browser-skill-patches::${workspace.id}::${workspace.path}`;

const previewBrowserSkillHealthKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-browser-skill-health::${workspace.id}::${workspace.path}`;

const previewSourceContentsKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace-source-contents::${workspace.id}::${workspace.path}`;

const createId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
};

const nowIso = () => new Date().toISOString();

const getPreviewSourceFileExtension = (name: string) => {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  return extension ? `.${extension}` : '';
};

const isPreviewTextReadableFile = (name: string) =>
  ['.txt', '.md', '.json', '.csv'].includes(getPreviewSourceFileExtension(name));

const sanitizePreviewTrainingDraftName = (trainingDraftId: string) =>
  trainingDraftId.replace(/[^A-Za-z0-9._-]/g, '-');

const sanitizePreviewAssistantPackageName = (packageId: string) => packageId.replace(/[^A-Za-z0-9._-]/g, '-');

const sanitizePreviewBrowserSkillName = (skillId: string) => skillId.replace(/[^A-Za-z0-9._-]/g, '-');

const categoryFromName = (name: string, kind: WorkspaceSourceRecord['kind']) => {
  if (kind === 'folder') {
    return 'Folder import';
  }

  const extension = name.split('.').pop()?.toLowerCase();

  if (!extension) {
    return 'Document';
  }

  if (['pdf'].includes(extension)) {
    return 'PDF document';
  }

  if (['doc', 'docx', 'txt', 'md', 'rtf'].includes(extension)) {
    return 'Text document';
  }

  if (['csv', 'tsv', 'xlsx', 'xls'].includes(extension)) {
    return 'Structured data';
  }

  if (['json', 'yaml', 'yml', 'xml'].includes(extension)) {
    return 'Structured file';
  }

  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)) {
    return 'Image asset';
  }

  return `${extension.toUpperCase()} file`;
};

const promptForFiles = (directory: boolean) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;

    if (directory) {
      input.setAttribute('webkitdirectory', '');
    }

    input.addEventListener(
      'change',
      () => {
        resolve(Array.from(input.files ?? []));
      },
      { once: true },
    );

    input.click();
  });

const createPreviewFileSource = (workspace: WorkspaceConfig, file: File): WorkspaceSourceRecord => {
  const importedAt = nowIso();

  return {
    id: createId('source'),
    displayName: file.name,
    kind: 'file',
    category: categoryFromName(file.name, 'file'),
    originalPath: file.webkitRelativePath || file.name,
    storedPath: `preview://${workspace.id}/sources/${file.name}`,
    importMode: 'Preview reference',
    importedAt,
    modifiedAt: file.lastModified ? new Date(file.lastModified).toISOString() : null,
    sizeBytes: file.size,
    itemCount: 1,
    status: 'Ready',
    prepStatus: 'Pending',
  };
};

const createPreviewFolderSource = (workspace: WorkspaceConfig, files: File[]): WorkspaceSourceRecord | null => {
  if (!files.length) {
    return null;
  }

  const first = files[0];
  const rootName = first.webkitRelativePath?.split('/')[0] || first.name;
  const importedAt = nowIso();
  const sizeBytes = files.reduce((total, file) => total + file.size, 0);
  const modifiedAt = files.reduce<number>(
    (latest, file) => Math.max(latest, file.lastModified || 0),
    0,
  );

  return {
    id: createId('source'),
    displayName: rootName,
    kind: 'folder',
    category: 'Folder import',
    originalPath: rootName,
    storedPath: `preview://${workspace.id}/sources/${rootName}`,
    importMode: 'Preview reference',
    importedAt,
    modifiedAt: modifiedAt ? new Date(modifiedAt).toISOString() : null,
    sizeBytes,
    itemCount: files.length,
    status: 'Ready',
    prepStatus: 'Pending',
  };
};

const hasNativeWorkspaceBridge = () =>
  typeof window !== 'undefined' && Boolean(window.forgeDesktop?.workspace);

export const workspaceEnvironment = {
  async loadSnapshot(workspace: WorkspaceConfig) {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.loadSnapshot(workspace);
    }

    const raw = localStorage.getItem(previewSnapshotKey(workspace));
    return raw ? (JSON.parse(raw) as WorkspaceSnapshot) : null;
  },
  async saveSnapshot(snapshot: WorkspaceSnapshot) {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.saveSnapshot(snapshot);
    }

    localStorage.setItem(previewSnapshotKey(snapshot.workspace), JSON.stringify(snapshot));
  },
  async importFiles(workspace: WorkspaceConfig) {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.importFiles(workspace);
    }

    const files = await promptForFiles(false);
    const fileSources = files.map((file) => createPreviewFileSource(workspace, file));
    const raw = localStorage.getItem(previewSourceContentsKey(workspace));
    const existingContents = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const nextContents = { ...existingContents };

    await Promise.all(
      files.map(async (file, index) => {
        if (!isPreviewTextReadableFile(file.name)) {
          return;
        }

        nextContents[fileSources[index]!.storedPath] = await file.text();
      }),
    );

    localStorage.setItem(previewSourceContentsKey(workspace), JSON.stringify(nextContents));
    return fileSources;
  },
  async importFolder(workspace: WorkspaceConfig) {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.importFolder(workspace);
    }

    const files = await promptForFiles(true);
    const source = createPreviewFolderSource(workspace, files);
    return source ? [source] : [];
  },
  async prepareSource(workspace: WorkspaceConfig, source: WorkspaceSourceRecord): Promise<Partial<WorkspaceSourceRecord>> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.prepareSource(workspace, source);
    }

    // Mock preview processing
    await new Promise((resolve) => setTimeout(resolve, 800));

    if (source.kind === 'folder') {
      return { prepStatus: 'Prepared', chunkCount: 22, lastPreparedAt: nowIso() };
    }

    const isSupported = ['.txt', '.md', '.csv', '.json', '.html', '.yml', '.yaml'].some((ext) =>
      source.displayName.toLowerCase().endsWith(ext),
    );

    if (!isSupported) {
      return {
        prepStatus: 'Unsupported',
        errorReason: 'File format not supported for automated prep',
        lastPreparedAt: nowIso(),
      };
    }

    return { prepStatus: 'Prepared', chunkCount: 4, lastPreparedAt: nowIso() };
  },
  async readPreparedSource(workspace: WorkspaceConfig, sourceId: string): Promise<{ sourceId: string; chunks: string[] } | null> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.readPreparedSource(workspace, sourceId);
    }
    
    return {
      sourceId,
      chunks: [
        'Mock prepared segment 1. This would contain real extracted context if using the native bridge.',
        'Mock prepared segment 2. Simulated content for browser preview mode.'
      ]
    };
  },
  async readSourceText(
    workspace: WorkspaceConfig,
    source: WorkspaceSourceRecord,
  ): Promise<WorkspaceSourceTextReadResult | null> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.readSourceText(workspace, source);
    }

    const raw = localStorage.getItem(previewSourceContentsKey(workspace));
    if (!raw) {
      return null;
    }

    const contents = JSON.parse(raw) as Record<string, string>;
    const content = contents[source.storedPath];
    return typeof content === 'string' ? { content } : null;
  },
  async writeDatasetExport(
    workspace: WorkspaceConfig,
    exportPayload: PreparedDatasetExportFilePayload,
  ): Promise<DatasetExportWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeDatasetExport(workspace, exportPayload);
    }

    const raw = localStorage.getItem(previewDatasetExportsKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, PreparedDatasetExportFilePayload>) : {};
    const exportedPath = `.forge/datasets/${exportPayload.datasetId}.json`;
    localStorage.setItem(
      previewDatasetExportsKey(workspace),
      JSON.stringify({
        ...existing,
        [exportedPath]: exportPayload,
      }),
    );
    return { exportedPath };
  },
  async writeBrowserRunEvidenceBundle(
    workspace: WorkspaceConfig,
    bundle: BrowserRunEvidenceBundle,
  ): Promise<BrowserRunEvidenceBundleWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeBrowserRunEvidenceBundle(workspace, bundle);
    }

    const raw = localStorage.getItem(previewBrowserRunsKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    
    const evidencePath = `.forge/browser-runs/${bundle.runId}/evidence.json`;
    const summaryPath = bundle.outcomeSummary ? `.forge/browser-runs/${bundle.runId}/summary.json` : null;

    localStorage.setItem(
      previewBrowserRunsKey(workspace),
      JSON.stringify({
        ...existing,
        [evidencePath]: bundle,
        ...(summaryPath ? { [summaryPath]: bundle.outcomeSummary } : {})
      }),
    );

    return { evidencePath, summaryPath };
  },
  async writeTrainingDraftManifest(
    workspace: WorkspaceConfig,
    manifestPayload: ProjectTrainingDraftManifestPayload,
  ): Promise<TrainingDraftManifestWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeTrainingDraftManifest(workspace, manifestPayload);
    }

    const raw = localStorage.getItem(previewTrainingDraftsKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, ProjectTrainingDraftManifestPayload>) : {};
    const manifestPath = `.forge/training-drafts/${sanitizePreviewTrainingDraftName(
      manifestPayload.trainingDraftId,
    )}/manifest.json`;
    localStorage.setItem(
      previewTrainingDraftsKey(workspace),
      JSON.stringify({
        ...existing,
        [manifestPath]: manifestPayload,
      }),
    );
    return { manifestPath };
  },
  async verifyTrainingDraftManifest(
    workspace: WorkspaceConfig,
    manifestPath: string,
  ): Promise<TrainingDraftManifestVerifyResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.verifyTrainingDraftManifest(workspace, manifestPath);
    }

    const raw = localStorage.getItem(previewTrainingDraftsKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, ProjectTrainingDraftManifestPayload>) : {};
    return {
      exists: Object.prototype.hasOwnProperty.call(existing, manifestPath),
    };
  },
  async writeInstalledAssistantPackage(
    workspace: WorkspaceConfig,
    payload: AssistantPackageWritePayload,
  ): Promise<AssistantPackageWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeInstalledAssistantPackage(workspace, payload);
    }

    const packageName = sanitizePreviewAssistantPackageName(payload.packageId);
    const packagePath = `.forge/assistant-packages/${packageName}`;
    const manifestPath = `${packagePath}/manifest.json`;
    const snapshotPath = `${packagePath}/assistant-snapshot.json`;
    const raw = localStorage.getItem(previewAssistantPackagesKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(
      previewAssistantPackagesKey(workspace),
      JSON.stringify({
        ...existing,
        [manifestPath]: {
          ...payload.manifest,
          packagePath,
          manifestPath,
          snapshotPath,
        },
        [snapshotPath]: payload.snapshot,
      }),
    );
    return {
      packagePath,
      manifestPath,
      snapshotPath,
    };
  },
  async verifyInstalledAssistantPackageManifest(
    workspace: WorkspaceConfig,
    manifestPath: string,
  ): Promise<AssistantPackageManifestVerifyResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.verifyInstalledAssistantPackageManifest(workspace, manifestPath);
    }

    const raw = localStorage.getItem(previewAssistantPackagesKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return {
      exists: Object.prototype.hasOwnProperty.call(existing, manifestPath),
    };
  },
  async writeBrowserSkillPackage(
    workspace: WorkspaceConfig,
    payload: BrowserSkillPackageWritePayload,
  ): Promise<BrowserSkillPackageWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeBrowserSkillPackage(workspace, payload);
    }

    const skillDir = `.forge/browser-skills/${sanitizePreviewBrowserSkillName(payload.skillId)}`;
    const manifestPath = `${skillDir}/manifest.json`;
    const templatePath = `${skillDir}/template.json`;
    const contractPath = `${skillDir}/contract.json`;
    const raw = localStorage.getItem(previewBrowserSkillsKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(
      previewBrowserSkillsKey(workspace),
      JSON.stringify({
        ...existing,
        [manifestPath]: {
          ...payload.manifest,
          artifactPaths: {
            manifestPath,
            templatePath,
            contractPath,
          },
        },
        [templatePath]: payload.template,
        [contractPath]: payload.contract,
      }),
    );

    return {
      manifestPath,
      templatePath,
      contractPath,
    };
  },
  async verifyBrowserSkillPackageFiles(
    workspace: WorkspaceConfig,
    manifestPath: string,
  ): Promise<BrowserSkillPackageVerifyResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.verifyBrowserSkillPackageFiles(workspace, manifestPath);
    }

    const raw = localStorage.getItem(previewBrowserSkillsKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const normalizedManifestPath = String(manifestPath || '').trim();
    const skillDir = normalizedManifestPath.replace(/\/manifest\.json$/i, '');
    const templatePath = `${skillDir}/template.json`;
    const contractPath = `${skillDir}/contract.json`;
    return {
      manifestExists: Object.prototype.hasOwnProperty.call(existing, normalizedManifestPath),
      templateExists: Object.prototype.hasOwnProperty.call(existing, templatePath),
      contractExists: Object.prototype.hasOwnProperty.call(existing, contractPath),
    };
  },
  async writeBrowserSkillPatchProposal(
    workspace: WorkspaceConfig,
    payload: BrowserSkillPatchProposalWritePayload,
  ): Promise<BrowserSkillPatchProposalWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeBrowserSkillPatchProposal(workspace, payload);
    }

    const proposalDir = `.forge/browser-skill-patches/${sanitizePreviewBrowserSkillName(payload.skillId)}/${payload.patchId}`;
    const proposalPath = `${proposalDir}/proposal.json`;
    const diffPath = `${proposalDir}/diff.json`;
    const raw = localStorage.getItem(previewBrowserSkillPatchesKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    
    // Minimal mock saving
    localStorage.setItem(
      previewBrowserSkillPatchesKey(workspace),
      JSON.stringify({
        ...existing,
        [proposalPath]: payload.proposal,
      }),
    );

    return {
      proposalPath,
      diffPath,
    };
  },
  async verifyBrowserSkillPatchProposalFiles(
    workspace: WorkspaceConfig,
    proposalPath: string,
  ): Promise<BrowserSkillPatchProposalVerifyResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.verifyBrowserSkillPatchProposalFiles(workspace, proposalPath);
    }

    const raw = localStorage.getItem(previewBrowserSkillPatchesKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const normalizedProposalPath = String(proposalPath || '').trim();
    // Simplified existence test
    return {
      proposalExists: Object.prototype.hasOwnProperty.call(existing, normalizedProposalPath),
      diffExists: false, // Strict mock
    };
  },
  async writeBrowserSkillHealthReport(
    workspace: WorkspaceConfig,
    payload: BrowserSkillHealthReportWritePayload,
  ): Promise<BrowserSkillHealthReportWriteResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.writeBrowserSkillHealthReport(workspace, payload);
    }

    const skillDir = `.forge/browser-skill-health/${sanitizePreviewBrowserSkillName(payload.skillId)}`;
    const historyKey =
      typeof payload.historyKey === 'string' && payload.historyKey.trim().length > 0
        ? payload.historyKey.trim()
        : new Date().toISOString().replace(/[:.]/g, '-');
    const latestPath = `${skillDir}/latest.json`;
    const historyPath = `${skillDir}/history/${historyKey}.json`;
    const raw = localStorage.getItem(previewBrowserSkillHealthKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(
      previewBrowserSkillHealthKey(workspace),
      JSON.stringify({
        ...existing,
        [latestPath]: payload.report,
        [historyPath]: payload.report,
      }),
    );

    return {
      latestPath,
      historyPath,
    };
  },
  async verifyBrowserSkillHealthReportFiles(
    workspace: WorkspaceConfig,
    latestPath: string,
    historyPath: string,
  ): Promise<BrowserSkillHealthReportVerifyResult> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.verifyBrowserSkillHealthReportFiles(workspace, latestPath, historyPath);
    }

    const raw = localStorage.getItem(previewBrowserSkillHealthKey(workspace));
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return {
      latestExists: Object.prototype.hasOwnProperty.call(existing, latestPath),
      historyExists: Object.prototype.hasOwnProperty.call(existing, historyPath),
    };
  },
  async normalizeBrowserIntent(prompt: string): Promise<BrowserIntentNormalizationOutcome> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.normalizeBrowserIntent(prompt);
    }

    return {
      status: 'disabled',
      provider: null,
      model: null,
      reason: 'not-configured',
    };
  },
  async executeAction(
    workspace: WorkspaceConfig,
    type: ActionType,
    payload: any,
  ): Promise<{ success: boolean; error?: string; data?: string; meta?: any }> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.executeAction(workspace, type, payload);
    }
    
    // Mock browser execution
    await new Promise((resolve) => setTimeout(resolve, 600));
    console.log(`[Browser Mock Action] ${type}:`, payload);
    
    if (type === 'read-file') {
      return { success: true, data: `Mock content for browser preview of ${payload.path}\n\nThis is safely simulated execution.` };
    }

    if (type === 'open-url') {
      return { success: true, data: `Mock: opened ${payload.url} in default browser` };
    }

    if (
      type === 'browser-reset' ||
      type === 'connect-browser' ||
      type === 'browser-navigate' ||
      type === 'browser-read-page' ||
      type === 'browser-click' ||
      type === 'browser-type' ||
      type === 'browser-press-key' ||
      type === 'browser-wait-for-selector' ||
      type === 'browser-wait-for-text' ||
      type === 'browser-wait-for-url' ||
      type === 'browser-assert-selector' ||
      type === 'browser-get-element-text' ||
      type === 'browser-clear-field' ||
      type === 'browser-screenshot' ||
      type === 'browser-list-tabs' ||
      type === 'browser-switch-tab' ||
      type === 'browser-close-tab' ||
      type === 'browser-new-tab' ||
      type === 'browser-go-to-url' ||
      type === 'browser-run-sequence'
    ) {
      return {
        success: false,
        error: 'Browser bridge requires Electron desktop runtime.',
        meta: {
          browserBridge: {
            status: 'failed',
            kind: 'chrome',
            mode: 'managed-browser',
            sessionId: null,
            targetId: null,
            pageTitle: '',
            pageUrl: '',
            lastReadAt: null,
            lastError: 'Browser bridge requires Electron desktop runtime.',
            connectedAt: null,
            isManagedSession: true,
            contextLabel: 'Managed browser session',
            usedFallback: true,
            diagnostics: ['Preview runtime has no Electron CDP bridge.'],
            profileName: null,
            profileDirectory: null,
          },
        },
      };
    }
    
    return { success: true };
  }
};
