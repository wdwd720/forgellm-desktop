import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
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
  DatasetExportWriteResult,
  PreparationStatus,
  PreparedDatasetExportFilePayload,
  ProjectTrainingDraftManifestPayload,
  TrainingDraftManifestVerifyResult,
  TrainingDraftManifestWriteResult,
  WorkspaceConfig,
  WorkspaceSourceRecord,
  BrowserRunEvidenceBundle,
  BrowserRunEvidenceBundleWriteResult,
} from '@/types/mvp';

const FORGE_DIR = '.forge';
const PREPARED_DIR = 'prepared';
const DATASETS_DIR = 'datasets';
const TRAINING_DRAFTS_DIR = 'training-drafts';
const ASSISTANT_PACKAGES_DIR = 'assistant-packages';
const BROWSER_RUNS_DIR = 'browser-runs';
const BROWSER_SKILLS_DIR = 'browser-skills';
const BROWSER_SKILL_PATCHES_DIR = 'browser-skill-patches';
const BROWSER_SKILL_HEALTH_DIR = 'browser-skill-health';

const getPreparedPath = (workspacePath: string, sourceId: string) =>
  path.join(workspacePath, FORGE_DIR, PREPARED_DIR, `${sourceId}.json`);

const sanitizeDatasetExportName = (datasetId: string) => datasetId.replace(/[^A-Za-z0-9._-]/g, '-');
const sanitizeTrainingDraftName = (trainingDraftId: string) => trainingDraftId.replace(/[^A-Za-z0-9._-]/g, '-');
const sanitizeAssistantPackageName = (packageId: string) => packageId.replace(/[^A-Za-z0-9._-]/g, '-');
const sanitizeBrowserSkillName = (skillId: string) => skillId.replace(/[^A-Za-z0-9._-]/g, '-');

const getDatasetExportRelativePath = (datasetId: string) =>
  path.posix.join(FORGE_DIR, DATASETS_DIR, `${sanitizeDatasetExportName(datasetId)}.json`);

const getDatasetExportPath = (workspacePath: string, datasetId: string) =>
  path.join(workspacePath, getDatasetExportRelativePath(datasetId));

const getTrainingDraftManifestRelativePath = (trainingDraftId: string) =>
  path.posix.join(FORGE_DIR, TRAINING_DRAFTS_DIR, sanitizeTrainingDraftName(trainingDraftId), 'manifest.json');

const getTrainingDraftManifestPath = (workspacePath: string, trainingDraftId: string) =>
  path.join(workspacePath, getTrainingDraftManifestRelativePath(trainingDraftId));

const getAssistantPackageRelativePath = (packageId: string) =>
  path.posix.join(FORGE_DIR, ASSISTANT_PACKAGES_DIR, sanitizeAssistantPackageName(packageId));

const getAssistantPackageManifestRelativePath = (packageId: string) =>
  path.posix.join(getAssistantPackageRelativePath(packageId), 'manifest.json');

const getAssistantPackageSnapshotRelativePath = (packageId: string) =>
  path.posix.join(getAssistantPackageRelativePath(packageId), 'assistant-snapshot.json');

const getAssistantPackageManifestPath = (workspacePath: string, packageId: string) =>
  path.join(workspacePath, getAssistantPackageManifestRelativePath(packageId));

const getAssistantPackageSnapshotPath = (workspacePath: string, packageId: string) =>
  path.join(workspacePath, getAssistantPackageSnapshotRelativePath(packageId));

const getBrowserSkillRelativePath = (skillId: string) =>
  path.posix.join(FORGE_DIR, BROWSER_SKILLS_DIR, sanitizeBrowserSkillName(skillId));

const getBrowserSkillPatchProposalRelativePath = (skillId: string, patchId: string) =>
  path.posix.join(FORGE_DIR, BROWSER_SKILL_PATCHES_DIR, sanitizeBrowserSkillName(skillId), sanitizeBrowserSkillName(patchId));

const getBrowserSkillHealthRelativePath = (skillId: string) =>
  path.posix.join(FORGE_DIR, BROWSER_SKILL_HEALTH_DIR, sanitizeBrowserSkillName(skillId));

const getBrowserSkillManifestRelativePath = (skillId: string) =>
  path.posix.join(getBrowserSkillRelativePath(skillId), 'manifest.json');

const getBrowserSkillTemplateRelativePath = (skillId: string) =>
  path.posix.join(getBrowserSkillRelativePath(skillId), 'template.json');

const getBrowserSkillContractRelativePath = (skillId: string) =>
  path.posix.join(getBrowserSkillRelativePath(skillId), 'contract.json');

const getBrowserSkillHealthLatestRelativePath = (skillId: string) =>
  path.posix.join(getBrowserSkillHealthRelativePath(skillId), 'latest.json');

const getBrowserSkillHealthHistoryRelativePath = (skillId: string, historyKey: string) =>
  path.posix.join(getBrowserSkillHealthRelativePath(skillId), 'history', `${historyKey}.json`);

const getBrowserSkillManifestPath = (workspacePath: string, skillId: string) =>
  path.join(workspacePath, getBrowserSkillManifestRelativePath(skillId));

const getBrowserSkillTemplatePath = (workspacePath: string, skillId: string) =>
  path.join(workspacePath, getBrowserSkillTemplateRelativePath(skillId));

const getBrowserSkillContractPath = (workspacePath: string, skillId: string) =>
  path.join(workspacePath, getBrowserSkillContractRelativePath(skillId));

const getBrowserSkillHealthLatestPath = (workspacePath: string, skillId: string) =>
  path.join(workspacePath, getBrowserSkillHealthLatestRelativePath(skillId));

const getBrowserSkillHealthHistoryPath = (workspacePath: string, skillId: string, historyKey: string) =>
  path.join(workspacePath, getBrowserSkillHealthHistoryRelativePath(skillId, historyKey));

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

export const writeDatasetExport = async (
  workspace: WorkspaceConfig,
  exportPayload: PreparedDatasetExportFilePayload,
): Promise<DatasetExportWriteResult> => {
  const datasetId = String(exportPayload.datasetId || '').trim();
  if (!datasetId) {
    throw new Error('Dataset export requires a datasetId.');
  }

  const datasetsDir = path.join(workspace.path, FORGE_DIR, DATASETS_DIR);
  await mkdir(datasetsDir, { recursive: true });

  const exportedPath = getDatasetExportRelativePath(datasetId);
  const absolutePath = getDatasetExportPath(workspace.path, datasetId);
  await writeFile(absolutePath, JSON.stringify(exportPayload, null, 2), 'utf8');

  return { exportedPath };
};

export const writeBrowserRunEvidenceBundle = async (
  workspace: WorkspaceConfig,
  bundle: BrowserRunEvidenceBundle,
): Promise<BrowserRunEvidenceBundleWriteResult> => {
  const runId = String(bundle.runId || '').trim();
  if (!runId) {
    throw new Error('Browser run evidence bundle requires a runId.');
  }

  const runDirRelativePaths = path.posix.join(FORGE_DIR, BROWSER_RUNS_DIR, sanitizeDatasetExportName(runId));
  const absoluteRunDir = path.join(workspace.path, runDirRelativePaths);

  await mkdir(absoluteRunDir, { recursive: true });

  const evidenceRelativePath = path.posix.join(runDirRelativePaths, 'evidence.json');
  const evidencePath = path.join(workspace.path, evidenceRelativePath);
  await writeFile(evidencePath, JSON.stringify(bundle, null, 2), 'utf8');

  let summaryRelativePath = null;
  if (bundle.outcomeSummary) {
    summaryRelativePath = path.posix.join(runDirRelativePaths, 'summary.json');
    const summaryPath = path.join(workspace.path, summaryRelativePath);
    await writeFile(summaryPath, JSON.stringify(bundle.outcomeSummary, null, 2), 'utf8');
  }

  return {
    evidencePath: evidenceRelativePath,
    summaryPath: summaryRelativePath,
  };
};

export const writeTrainingDraftManifest = async (
  workspace: WorkspaceConfig,
  manifestPayload: ProjectTrainingDraftManifestPayload,
): Promise<TrainingDraftManifestWriteResult> => {
  const trainingDraftId = String(manifestPayload.trainingDraftId || '').trim();
  if (!trainingDraftId) {
    throw new Error('Training draft manifest requires a trainingDraftId.');
  }

  const manifestPath = getTrainingDraftManifestRelativePath(trainingDraftId);
  const absolutePath = getTrainingDraftManifestPath(workspace.path, trainingDraftId);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, JSON.stringify(manifestPayload, null, 2), 'utf8');

  return { manifestPath };
};

export const verifyTrainingDraftManifest = async (
  workspace: WorkspaceConfig,
  manifestPath: string,
): Promise<TrainingDraftManifestVerifyResult> => {
  const normalizedManifestPath = String(manifestPath || '').trim();
  if (!normalizedManifestPath) {
    throw new Error('Training draft manifest verification requires a manifestPath.');
  }

  const absolutePath = path.join(workspace.path, normalizedManifestPath.replace(/\//g, path.sep));

  try {
    await stat(absolutePath);
    return { exists: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { exists: false };
    }

    throw error;
  }
};

export const writeInstalledAssistantPackage = async (
  workspace: WorkspaceConfig,
  payload: AssistantPackageWritePayload,
): Promise<AssistantPackageWriteResult> => {
  const packageId = String(payload.packageId || '').trim();
  if (!packageId) {
    throw new Error('Installed assistant package requires a packageId.');
  }

  const packagePath = getAssistantPackageRelativePath(packageId);
  const manifestPath = getAssistantPackageManifestRelativePath(packageId);
  const snapshotPath = getAssistantPackageSnapshotRelativePath(packageId);
  const absoluteManifestPath = getAssistantPackageManifestPath(workspace.path, packageId);
  const absoluteSnapshotPath = getAssistantPackageSnapshotPath(workspace.path, packageId);

  await mkdir(path.dirname(absoluteManifestPath), { recursive: true });
  await writeFile(
    absoluteManifestPath,
    JSON.stringify(
      {
        ...payload.manifest,
        packagePath,
        manifestPath,
        snapshotPath,
      },
      null,
      2,
    ),
    'utf8',
  );
  await writeFile(absoluteSnapshotPath, JSON.stringify(payload.snapshot, null, 2), 'utf8');

  return {
    packagePath,
    manifestPath,
    snapshotPath,
  };
};

export const verifyInstalledAssistantPackageManifest = async (
  workspace: WorkspaceConfig,
  manifestPath: string,
): Promise<AssistantPackageManifestVerifyResult> => {
  const normalizedManifestPath = String(manifestPath || '').trim();
  if (!normalizedManifestPath) {
    throw new Error('Installed assistant package verification requires a manifestPath.');
  }

  const absolutePath = path.join(workspace.path, normalizedManifestPath.replace(/\//g, path.sep));

  try {
    await stat(absolutePath);
    return { exists: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { exists: false };
    }

    throw error;
  }
};

export const writeBrowserSkillPackage = async (
  workspace: WorkspaceConfig,
  payload: BrowserSkillPackageWritePayload,
): Promise<BrowserSkillPackageWriteResult> => {
  const skillId = String(payload.skillId || '').trim();
  if (!skillId) {
    throw new Error('Browser skill package requires a skillId.');
  }

  let relDir = getBrowserSkillRelativePath(skillId);
  if (payload.versionId) {
    const versionStr = String(payload.versionId).trim();
    if (versionStr) {
      relDir = path.posix.join(relDir, 'versions', sanitizeBrowserSkillName(versionStr));
    }
  }

  const manifestPath = path.posix.join(relDir, 'manifest.json');
  const templatePath = path.posix.join(relDir, 'template.json');
  const contractPath = path.posix.join(relDir, 'contract.json');
  const absoluteManifestPath = path.join(workspace.path, manifestPath);
  const absoluteTemplatePath = path.join(workspace.path, templatePath);
  const absoluteContractPath = path.join(workspace.path, contractPath);

  await mkdir(path.dirname(absoluteManifestPath), { recursive: true });
  await writeFile(
    absoluteManifestPath,
    JSON.stringify(
      {
        ...payload.manifest,
        artifactPaths: {
          manifestPath,
          templatePath,
          contractPath,
        },
      },
      null,
      2,
    ),
    'utf8',
  );
  await writeFile(absoluteTemplatePath, JSON.stringify(payload.template, null, 2), 'utf8');
  await writeFile(absoluteContractPath, JSON.stringify(payload.contract, null, 2), 'utf8');

  return {
    manifestPath,
    templatePath,
    contractPath,
  };
};

export const verifyBrowserSkillPackageFiles = async (
  workspace: WorkspaceConfig,
  manifestPath: string,
): Promise<BrowserSkillPackageVerifyResult> => {
  const normalizedManifestPath = String(manifestPath || '').trim();
  if (!normalizedManifestPath) {
    throw new Error('Browser skill package verification requires a manifestPath.');
  }

  const normalizedSkillDir = normalizedManifestPath.replace(/\/manifest\.json$/i, '');
  const templatePath = `${normalizedSkillDir}/template.json`;
  const contractPath = `${normalizedSkillDir}/contract.json`;

  const checkPath = async (relativePath: string) => {
    const absolutePath = path.join(workspace.path, relativePath.replace(/\//g, path.sep));
    try {
      await stat(absolutePath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  };

  return {
    manifestExists: await checkPath(normalizedManifestPath),
    templateExists: await checkPath(templatePath),
    contractExists: await checkPath(contractPath),
  };
};

export const writeBrowserSkillPatchProposal = async (
  workspace: WorkspaceConfig,
  payload: BrowserSkillPatchProposalWritePayload,
): Promise<BrowserSkillPatchProposalWriteResult> => {
  const skillId = String(payload.skillId || '').trim();
  const patchId = String(payload.patchId || '').trim();
  if (!skillId || !patchId) {
    throw new Error('Browser skill patch proposal requires skillId and patchId.');
  }

  const proposalRelativeDir = getBrowserSkillPatchProposalRelativePath(skillId, patchId);
  const absoluteDir = path.join(workspace.path, proposalRelativeDir);

  const proposalPath = path.posix.join(proposalRelativeDir, 'proposal.json');
  const diffPath = path.posix.join(proposalRelativeDir, 'diff.json');
  const absoluteProposalPath = path.join(absoluteDir, 'proposal.json');

  await mkdir(absoluteDir, { recursive: true });
  await writeFile(absoluteProposalPath, JSON.stringify(payload.proposal, null, 2), 'utf8');

  return {
    proposalPath,
    diffPath,
  };
};

export const verifyBrowserSkillPatchProposalFiles = async (
  workspace: WorkspaceConfig,
  proposalPath: string,
): Promise<BrowserSkillPatchProposalVerifyResult> => {
  const normalizedPath = String(proposalPath || '').trim();
  if (!normalizedPath) {
    throw new Error('Browser skill patch proposal verification requires a proposalPath.');
  }

  const checkPath = async (relativePath: string) => {
    const absolutePath = path.join(workspace.path, relativePath.replace(/\//g, path.sep));
    try {
      await stat(absolutePath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  };

  return {
    proposalExists: await checkPath(normalizedPath),
    diffExists: false, // Strict
  };
};

export const writeBrowserSkillHealthReport = async (
  workspace: WorkspaceConfig,
  payload: BrowserSkillHealthReportWritePayload,
): Promise<BrowserSkillHealthReportWriteResult> => {
  const skillId = String(payload.skillId || '').trim();
  if (!skillId) {
    throw new Error('Browser skill health report requires a skillId.');
  }

  const historyKey =
    typeof payload.historyKey === 'string' && payload.historyKey.trim().length > 0
      ? payload.historyKey.trim()
      : new Date().toISOString().replace(/[:.]/g, '-');
  const latestPath = getBrowserSkillHealthLatestRelativePath(skillId);
  const historyPath = getBrowserSkillHealthHistoryRelativePath(skillId, historyKey);
  const absoluteLatestPath = getBrowserSkillHealthLatestPath(workspace.path, skillId);
  const absoluteHistoryPath = getBrowserSkillHealthHistoryPath(workspace.path, skillId, historyKey);

  await mkdir(path.dirname(absoluteHistoryPath), { recursive: true });
  await writeFile(absoluteLatestPath, JSON.stringify(payload.report, null, 2), 'utf8');
  await writeFile(absoluteHistoryPath, JSON.stringify(payload.report, null, 2), 'utf8');

  return {
    latestPath,
    historyPath,
  };
};

export const verifyBrowserSkillHealthReportFiles = async (
  workspace: WorkspaceConfig,
  latestPath: string,
  historyPath: string,
): Promise<BrowserSkillHealthReportVerifyResult> => {
  const normalizedLatestPath = String(latestPath || '').trim();
  const normalizedHistoryPath = String(historyPath || '').trim();
  if (!normalizedLatestPath || !normalizedHistoryPath) {
    throw new Error('Browser skill health report verification requires latestPath and historyPath.');
  }

  const checkPath = async (relativePath: string) => {
    const absolutePath = path.join(workspace.path, relativePath.replace(/\//g, path.sep));
    try {
      await stat(absolutePath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  };

  return {
    latestExists: await checkPath(normalizedLatestPath),
    historyExists: await checkPath(normalizedHistoryPath),
  };
};
