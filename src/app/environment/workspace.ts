import type { ActionType, WorkspaceConfig, WorkspaceSnapshot, WorkspaceSourceRecord } from '@/types/mvp';

const previewSnapshotKey = (workspace: WorkspaceConfig) =>
  `forge-preview-workspace::${workspace.id}::${workspace.path}`;

const createId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
};

const nowIso = () => new Date().toISOString();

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
    return files.map((file) => createPreviewFileSource(workspace, file));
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
  async executeAction(workspace: WorkspaceConfig, type: ActionType, payload: any): Promise<{ success: boolean; error?: string }> {
    if (hasNativeWorkspaceBridge()) {
      return window.forgeDesktop!.workspace.executeAction(workspace, type, payload);
    }
    
    // Mock browser execution
    await new Promise((resolve) => setTimeout(resolve, 600));
    console.log(`[Browser Mock Action] ${type}:`, payload);
    return { success: true };
  }
};
