import type { WorkspaceConfig, WorkspaceSnapshot, WorkspaceSourceRecord } from '@/types/mvp';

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
};
