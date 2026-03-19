import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PreparationStatus, WorkspaceConfig, WorkspaceSourceRecord } from '@/types/mvp';

const FORGE_DIR = '.forge';
const PREPARED_DIR = 'prepared';

const getPreparedPath = (workspacePath: string, sourceId: string) =>
  path.join(workspacePath, FORGE_DIR, PREPARED_DIR, `${sourceId}.json`);

const isSupportedFile = (filePath: string) => {
  const ext = path.extname(filePath).toLowerCase();
  return ['.txt', '.md', '.csv', '.json', '.html', '.yml', '.yaml'].includes(ext);
};

const chunkText = (text: string, maxChunkLength = 2000): string[] => {
  // Simple naive chunking by double newlines (paragraphs)
  // If a paragraph is too long, we could split it further, but this is a minimal MVP.
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  
  const chunks: string[] = [];
  let currentChunk = '';

  for (const para of paragraphs) {
    if (currentChunk.length + para.length > maxChunkLength && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = '';
    }
    currentChunk += (currentChunk ? '\n\n' : '') + para;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks.length > 0 ? chunks : [text.slice(0, maxChunkLength)];
};

const processFile = async (filePath: string): Promise<{ chunks: string[]; error?: string }> => {
  try {
    const text = await readFile(filePath, 'utf8');
    const chunks = chunkText(text);
    return { chunks };
  } catch (error) {
    return { chunks: [], error: (error as Error).message };
  }
};

const processFolder = async (folderPath: string): Promise<{ chunks: string[]; error?: string; processedFiles: number }> => {
  const entries = await readdir(folderPath, { withFileTypes: true });
  let allChunks: string[] = [];
  let processedFiles = 0;

  for (const entry of entries) {
    const entryPath = path.join(folderPath, entry.name);
    
    if (entry.isDirectory()) {
      const nested = await processFolder(entryPath);
      allChunks = allChunks.concat(nested.chunks);
      processedFiles += nested.processedFiles;
    } else if (isSupportedFile(entry.name)) {
      const result = await processFile(entryPath);
      if (result.chunks.length > 0) {
        allChunks = allChunks.concat(result.chunks);
        processedFiles += 1;
      }
    }
  }

  return { chunks: allChunks, processedFiles };
};

export const prepareWorkspaceSource = async (
  workspace: WorkspaceConfig,
  source: WorkspaceSourceRecord
): Promise<Partial<WorkspaceSourceRecord>> => {
  try {
    const preparedDir = path.join(workspace.path, FORGE_DIR, PREPARED_DIR);
    await mkdir(preparedDir, { recursive: true });

    const sourceStats = await stat(source.storedPath);
    let chunks: string[] = [];
    let errorReason: string | undefined;
    let prepStatus: PreparationStatus = 'Prepared';

    if (source.kind === 'file') {
      if (!isSupportedFile(source.originalPath)) {
        return {
          prepStatus: 'Unsupported',
          errorReason: 'File format not supported for automated prep',
          lastPreparedAt: new Date().toISOString()
        };
      }
      
      const result = await processFile(source.storedPath);
      chunks = result.chunks;
      if (result.error) {
        prepStatus = 'Failed';
        errorReason = result.error;
      } else if (chunks.length === 0) {
        prepStatus = 'Failed';
        errorReason = 'No extractable text found';
      }
    } else if (source.kind === 'folder') {
      const result = await processFolder(source.storedPath);
      chunks = result.chunks;
      
      if (result.processedFiles === 0) {
        prepStatus = 'Unsupported';
        errorReason = 'No supported file formats found in folder';
      } else if (result.processedFiles < source.itemCount) {
        // We processed some but not all files
        errorReason = `Prepared ${result.processedFiles} of ${source.itemCount} files (unsupported formats skipped)`;
      }
    }

    if (prepStatus === 'Prepared' && chunks.length > 0) {
      const preparedPath = getPreparedPath(workspace.path, source.id);
      await writeFile(preparedPath, JSON.stringify({ sourceId: source.id, chunks }, null, 2), 'utf8');
    }

    return {
      prepStatus,
      chunkCount: chunks.length > 0 ? chunks.length : undefined,
      errorReason,
      lastPreparedAt: new Date().toISOString()
    };
  } catch (error) {
    return {
      prepStatus: 'Failed',
      errorReason: (error as Error).message,
      lastPreparedAt: new Date().toISOString()
    };
  }
};

export const readPreparedSource = async (workspace: WorkspaceConfig, sourceId: string) => {
  try {
    const preparedPath = getPreparedPath(workspace.path, sourceId);
    const raw = await readFile(preparedPath, 'utf8');
    return JSON.parse(raw) as { sourceId: string; chunks: string[] };
  } catch {
    return null;
  }
};
