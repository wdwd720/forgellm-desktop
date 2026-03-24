import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { dialog } from 'electron';

import type { WorkspaceConfig, WorkspaceSnapshot, WorkspaceSourceRecord, WorkspaceSourceTextReadResult } from '@/types/mvp';

const FORGE_DIR = '.forge';
const SOURCES_DIR = 'sources';

const manifestPaths = (workspacePath: string) => {
  const root = path.resolve(workspacePath);
  const forgeRoot = path.join(root, FORGE_DIR);
  const sourcesRoot = path.join(forgeRoot, SOURCES_DIR);

  return {
    root,
    forgeRoot,
    sourcesRoot,
    workspace: path.join(forgeRoot, 'workspace.json'),
    assistants: path.join(forgeRoot, 'assistants.json'),
    sources: path.join(forgeRoot, 'sources.json'),
    activity: path.join(forgeRoot, 'activity.json'),
    uiState: path.join(forgeRoot, 'ui-state.json'),
  };
};

const ensureWorkspaceStructure = async (workspacePath: string) => {
  const paths = manifestPaths(workspacePath);
  await mkdir(paths.root, { recursive: true });
  await mkdir(paths.forgeRoot, { recursive: true });
  await mkdir(paths.sourcesRoot, { recursive: true });
  return paths;
};

const readJson = async <T>(filePath: string): Promise<T | null> => {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }

    throw error;
  }
};

const writeJson = async (filePath: string, value: unknown) => {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};

const sanitizeName = (value: string) =>
  value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'source';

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

const scanFolder = async (directoryPath: string) => {
  const entries = await readdir(directoryPath, { withFileTypes: true });

  let fileCount = 0;
  let sizeBytes = 0;
  let modifiedTime = 0;

  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);

    if (entry.isDirectory()) {
      const nested = await scanFolder(entryPath);
      fileCount += nested.fileCount;
      sizeBytes += nested.sizeBytes;
      modifiedTime = Math.max(modifiedTime, nested.modifiedTime);
      continue;
    }

    const entryStats = await stat(entryPath);
    fileCount += 1;
    sizeBytes += entryStats.size;
    modifiedTime = Math.max(modifiedTime, entryStats.mtimeMs);
  }

  return {
    fileCount,
    sizeBytes,
    modifiedTime,
  };
};

const createCopiedFileSource = async (
  sourcePath: string,
  sourcesRoot: string,
): Promise<WorkspaceSourceRecord> => {
  const sourceStats = await stat(sourcePath);
  const fileName = path.basename(sourcePath);
  const id = `source-${randomUUID()}`;
  const destinationName = `${id}-${sanitizeName(fileName)}`;
  const destinationPath = path.join(sourcesRoot, destinationName);

  await cp(sourcePath, destinationPath);

  return {
    id,
    displayName: fileName,
    kind: 'file',
    category: categoryFromName(fileName, 'file'),
    originalPath: sourcePath,
    storedPath: destinationPath,
    importMode: 'Copied',
    importedAt: new Date().toISOString(),
    modifiedAt: new Date(sourceStats.mtimeMs).toISOString(),
    sizeBytes: sourceStats.size,
    itemCount: 1,
    status: 'Ready',
    prepStatus: 'Pending',
  };
};

const findExistingCopiedFileSource = async (
  sourcePath: string,
  existingSources: WorkspaceSourceRecord[],
): Promise<WorkspaceSourceRecord | null> => {
  const resolvedSourcePath = path.resolve(sourcePath);
  const sourceStats = await stat(resolvedSourcePath);
  const modifiedAt = new Date(sourceStats.mtimeMs).toISOString();

  return (
    existingSources.find(
      (source) =>
        source.kind === 'file' &&
        source.importMode === 'Copied' &&
        path.resolve(source.originalPath) === resolvedSourcePath &&
        source.sizeBytes === sourceStats.size &&
        source.modifiedAt === modifiedAt,
    ) ?? null
  );
};

const createCopiedFolderSource = async (
  sourcePath: string,
  sourcesRoot: string,
): Promise<WorkspaceSourceRecord> => {
  const folderName = path.basename(sourcePath);
  const id = `source-${randomUUID()}`;
  const destinationPath = path.join(sourcesRoot, `${id}-${sanitizeName(folderName)}`);

  await cp(sourcePath, destinationPath, { recursive: true });

  const scan = await scanFolder(destinationPath);

  return {
    id,
    displayName: folderName,
    kind: 'folder',
    category: 'Folder import',
    originalPath: sourcePath,
    storedPath: destinationPath,
    importMode: 'Copied',
    importedAt: new Date().toISOString(),
    modifiedAt: scan.modifiedTime ? new Date(scan.modifiedTime).toISOString() : null,
    sizeBytes: scan.sizeBytes,
    itemCount: scan.fileCount,
    status: 'Ready',
    prepStatus: 'Pending',
  };
};

export const loadWorkspaceSnapshot = async (
  workspace: WorkspaceConfig,
): Promise<WorkspaceSnapshot | null> => {
  const paths = manifestPaths(workspace.path);
  const workspaceMeta = await readJson<WorkspaceSnapshot['workspace']>(paths.workspace);

  if (!workspaceMeta) {
    return null;
  }

  const [assistants, sources, activity, uiState] = await Promise.all([
    readJson<WorkspaceSnapshot['assistants']>(paths.assistants),
    readJson<WorkspaceSnapshot['sources']>(paths.sources),
    readJson<WorkspaceSnapshot['activity']>(paths.activity),
    readJson<Pick<WorkspaceSnapshot, 'builderStyle' | 'selectedAssistantId' | 'lastRoute' | 'settings' | 'updatedAt'>>(
      paths.uiState,
    ),
  ]);

  return {
    version: 1,
    updatedAt: uiState?.updatedAt ?? new Date().toISOString(),
    workspace: workspaceMeta,
    builderStyle: uiState?.builderStyle ?? workspace.builderStyle,
    assistants: assistants ?? [],
    sources: sources ?? [],
    selectedAssistantId: uiState?.selectedAssistantId ?? null,
    lastRoute: uiState?.lastRoute ?? '/home',
    activity: activity ?? [],
    settings:
      uiState?.settings ?? {
        appearance: 'Graphite',
        updateChannel: 'Preview',
        privacyMode: 'Local only',
        commandHints: true,
        launchToRun: true,
      },
  };
};

export const saveWorkspaceSnapshot = async (snapshot: WorkspaceSnapshot) => {
  const paths = await ensureWorkspaceStructure(snapshot.workspace.path);

  await Promise.all([
    writeJson(paths.workspace, snapshot.workspace),
    writeJson(paths.assistants, snapshot.assistants),
    writeJson(paths.sources, snapshot.sources),
    writeJson(paths.activity, snapshot.activity),
    writeJson(paths.uiState, {
      updatedAt: snapshot.updatedAt,
      builderStyle: snapshot.builderStyle,
      selectedAssistantId: snapshot.selectedAssistantId,
      lastRoute: snapshot.lastRoute,
      settings: snapshot.settings,
    }),
  ]);
};

export const importWorkspaceFiles = async (workspace: WorkspaceConfig) => {
  const result = await dialog.showOpenDialog({
    title: 'Import files into ForgeLLM Desktop',
    properties: ['openFile', 'multiSelections'],
  });

  if (result.canceled || !result.filePaths.length) {
    return [] as WorkspaceSourceRecord[];
  }

  const paths = await ensureWorkspaceStructure(workspace.path);
  const existingSources = (await readJson<WorkspaceSourceRecord[]>(paths.sources)) ?? [];
  const importedSources: WorkspaceSourceRecord[] = [];
  const knownSources = [...existingSources];

  for (const filePath of result.filePaths) {
    const existingSource = await findExistingCopiedFileSource(filePath, knownSources);
    if (existingSource) {
      importedSources.push(existingSource);
      continue;
    }

    const createdSource = await createCopiedFileSource(filePath, paths.sourcesRoot);
    importedSources.push(createdSource);
    knownSources.push(createdSource);
  }

  return importedSources;
};

export const importWorkspaceFolder = async (workspace: WorkspaceConfig) => {
  const result = await dialog.showOpenDialog({
    title: 'Import folder into ForgeLLM Desktop',
    properties: ['openDirectory'],
  });

  if (result.canceled || !result.filePaths.length) {
    return [] as WorkspaceSourceRecord[];
  }

  const paths = await ensureWorkspaceStructure(workspace.path);
  const source = await createCopiedFolderSource(result.filePaths[0], paths.sourcesRoot);
  return [source];
};

const isTextReadableSource = (source: WorkspaceSourceRecord) => {
  if (source.kind !== 'file') {
    return false;
  }

  const extension = path.extname(source.displayName).toLowerCase();
  return ['.txt', '.md', '.json', '.csv'].includes(extension);
};

export const readWorkspaceSourceText = async (
  _workspace: WorkspaceConfig,
  source: WorkspaceSourceRecord,
): Promise<WorkspaceSourceTextReadResult | null> => {
  if (!isTextReadableSource(source)) {
    return null;
  }

  const content = await readFile(source.storedPath, 'utf8');
  return { content };
};
