import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const viteEntry = path.resolve(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const vitePort = 41733;
const viteUrl = `http://127.0.0.1:${vitePort}`;
const workspaceSnapshotKey = 'forge-project-source-smoke-workspace-snapshot';
const workspaceSourceFilesKey = 'forge-project-source-smoke-workspace-files';
const workspaceDatasetFilesKey = 'forge-project-source-smoke-dataset-files';
const workspaceTrainingDraftFilesKey = 'forge-project-source-smoke-training-draft-files';
const workspaceAssistantPackageFilesKey = 'forge-project-source-smoke-assistant-package-files';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const log = (message) => {
  process.stdout.write(`${message}\n`);
};

const waitForHttp = async (url, timeoutMs, label) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not ready';

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        headers: {
          Connection: 'close',
        },
      });
      if (response.ok) {
        return;
      }
      lastError = `status ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await wait(250);
  }

  throw new Error(`${label} did not become ready: ${lastError}`);
};

const spawnManagedNode = (args, env) =>
  spawn(process.execPath, args, {
    cwd: repoRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

const prefixStream = (stream, prefix) => {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) {
        log(`[${prefix}] ${trimmed}`);
      }
    }
  });
};

const killChildTree = (child) =>
  new Promise((resolve) => {
    if (!child || child.exitCode !== null) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    child.once('exit', finish);

    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      killer.once('exit', finish);
      killer.once('error', () => {
        try {
          child.kill('SIGTERM');
        } catch {}
        setTimeout(finish, 1000);
      });
      return;
    }

    try {
      child.kill('SIGTERM');
    } catch {}
    setTimeout(finish, 1000);
  });

const launchSmokeBrowser = async () => {
  for (const channel of ['msedge', 'chrome']) {
    try {
      const browser = await chromium.launch({
        channel,
        headless: true,
      });
      return { browser, channel };
    } catch (error) {
      log(`[browser] ${channel} unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  throw new Error('Could not launch a Chromium-based browser. Install Edge or Chrome to run project source smokes.');
};

const injectSmokeBridge = async (context) => {
  await context.addInitScript(({ snapshotKey, sourceFilesKey, datasetFilesKey, trainingDraftFilesKey, assistantPackageFilesKey }) => {
    const importedAt = '2026-03-22T16:00:00.000Z';
    const modifiedAt = '2026-03-22T15:30:00.000Z';
    const markdownContent = '# Training guide\n\nUse this file for future project parsing and curation.\n\n## Dataset ideas\n\nCapture useful examples before training.';
    const markdownSourceId = 'source-upload-markdown-smoke';
    const imageSourceId = 'source-upload-image-smoke';

    const buildStoredPath = (workspace, fileName, sourceId) =>
      `${String(workspace?.path || 'C:/ForgeLLM/workspaces/forge-foundry').replace(/\\/g, '/')}/.forge/sources/${sourceId}-${fileName}`;

    const getSmokeSources = (workspace) => [
      {
        id: markdownSourceId,
        displayName: 'training-guide.md',
        kind: 'file',
        category: 'Text document',
        originalPath: 'C:/Users/Tester/Documents/training-guide.md',
        storedPath: buildStoredPath(workspace, 'training-guide.md', markdownSourceId),
        importMode: 'Copied',
        importedAt,
        modifiedAt,
        sizeBytes: markdownContent.length,
        itemCount: 1,
        status: 'Ready',
        prepStatus: 'Pending',
      },
      {
        id: imageSourceId,
        displayName: 'cover.png',
        kind: 'file',
        category: 'Image asset',
        originalPath: 'C:/Users/Tester/Documents/cover.png',
        storedPath: buildStoredPath(workspace, 'cover.png', imageSourceId),
        importMode: 'Copied',
        importedAt,
        modifiedAt,
        sizeBytes: 2048,
        itemCount: 1,
        status: 'Ready',
        prepStatus: 'Pending',
      },
    ];

    globalThis.forgeDesktop = {
      platform: 'win32',
      versions: {
        electron: 'smoke',
        chrome: null,
        node: 'smoke',
      },
      windowControls: {
        minimize: async () => undefined,
        toggleMaximize: async () => false,
        close: async () => undefined,
        isMaximized: async () => false,
      },
      onWindowStateChange: () => () => undefined,
      workspace: {
        loadSnapshot: async () => {
          const raw = localStorage.getItem(snapshotKey);
          return raw ? JSON.parse(raw) : null;
        },
        saveSnapshot: async (snapshot) => {
          localStorage.setItem(snapshotKey, JSON.stringify(snapshot));
        },
        importFiles: async (workspace) => {
          const smokeSources = getSmokeSources(workspace);
          const raw = localStorage.getItem(sourceFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            sourceFilesKey,
            JSON.stringify({
              ...existing,
              [smokeSources[0].storedPath]: markdownContent,
              [smokeSources[1].storedPath]: 'binary-image-placeholder',
            }),
          );
          return smokeSources;
        },
        importFolder: async () => [],
        prepareSource: async () => ({
          prepStatus: 'Prepared',
          chunkCount: 1,
          lastPreparedAt: new Date().toISOString(),
        }),
        readPreparedSource: async (_workspace, sourceIdArg) => ({
          sourceId: sourceIdArg,
          chunks: [markdownContent],
        }),
        readSourceText: async (_workspace, source) => {
          if (!String(source?.displayName || '').toLowerCase().match(/\.(txt|md|json|csv)$/)) {
            return null;
          }

          const raw = localStorage.getItem(sourceFilesKey);
          const fileMap = raw ? JSON.parse(raw) : {};
          const content = typeof fileMap?.[source?.storedPath] === 'string' ? fileMap[source.storedPath] : null;
          return content ? { content } : null;
        },
        writeDatasetExport: async (_workspace, exportPayload) => {
          const exportedPath = `.forge/datasets/${exportPayload?.datasetId}.json`;
          const raw = localStorage.getItem(datasetFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            datasetFilesKey,
            JSON.stringify({
              ...existing,
              [exportedPath]: exportPayload,
            }),
          );
          return { exportedPath };
        },
        writeTrainingDraftManifest: async (_workspace, manifestPayload) => {
          const manifestPath = `.forge/training-drafts/${manifestPayload?.trainingDraftId}/manifest.json`;
          const raw = localStorage.getItem(trainingDraftFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            trainingDraftFilesKey,
            JSON.stringify({
              ...existing,
              [manifestPath]: manifestPayload,
            }),
          );
          return { manifestPath };
        },
        verifyTrainingDraftManifest: async (_workspace, manifestPath) => {
          const raw = localStorage.getItem(trainingDraftFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          return {
            exists: Object.prototype.hasOwnProperty.call(existing, manifestPath),
          };
        },
        writeInstalledAssistantPackage: async (_workspace, payload) => {
          const packagePath = `.forge/assistant-packages/${payload?.packageId}`;
          const manifestPath = `${packagePath}/manifest.json`;
          const snapshotPath = `${packagePath}/assistant-snapshot.json`;
          const raw = localStorage.getItem(assistantPackageFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            assistantPackageFilesKey,
            JSON.stringify({
              ...existing,
              [manifestPath]: {
                ...payload?.manifest,
                packagePath,
                manifestPath,
                snapshotPath,
              },
              [snapshotPath]: payload?.snapshot ?? null,
            }),
          );
          return {
            packagePath,
            manifestPath,
            snapshotPath,
          };
        },
        verifyInstalledAssistantPackageManifest: async (_workspace, manifestPath) => {
          const raw = localStorage.getItem(assistantPackageFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          return {
            exists: Object.prototype.hasOwnProperty.call(existing, manifestPath),
          };
        },
        normalizeBrowserIntent: async () => ({
          status: 'disabled',
          provider: null,
          model: null,
          reason: 'not-configured',
        }),
        executeAction: async () => ({
          success: true,
        }),
      },
    };
  }, {
    snapshotKey: workspaceSnapshotKey,
    sourceFilesKey: workspaceSourceFilesKey,
    datasetFilesKey: workspaceDatasetFilesKey,
    trainingDraftFilesKey: workspaceTrainingDraftFilesKey,
    assistantPackageFilesKey: workspaceAssistantPackageFilesKey,
  });
};

const setupBuildKnowledgeAssistant = async (page) =>
  page.evaluate(async () => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    useForgeStore.getState().completeOnboarding();
    const assistantId = useForgeStore.getState().createAssistant('Project Source Smoke');
    useForgeStore.getState().updateAssistantIdentity(assistantId, {
      purpose: 'Protect raw uploaded project source ingestion.',
    });
    useForgeStore.getState().setBuildStep(assistantId, 'knowledge');

    return {
      assistantId,
      workspaceId: useForgeStore.getState().workspace.id,
    };
  });

const readProjectSourceState = async (page, assistantId) =>
  page.evaluate(async ({
    targetAssistantId,
    snapshotKey,
    sourceFilesKey,
    datasetFilesKey,
    trainingDraftFilesKey,
    assistantPackageFilesKey,
  }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId) ?? null;
    const projectSources = assistant?.projectData?.sources ?? [];
    const projectExamples = assistant?.projectData?.examples ?? [];
    const defaultDataset =
      assistant?.projectData?.datasets?.find?.((dataset) => dataset?.kind === 'training-example-dataset') ?? null;
    const defaultDatasetExport =
      assistant?.projectData?.datasetExports?.find?.(
        (datasetExport) =>
          datasetExport?.kind === 'training-prepared-dataset-export' &&
          datasetExport?.datasetId === defaultDataset?.id,
      ) ?? null;
    const defaultTrainingDraft =
      assistant?.projectData?.trainingDrafts?.find?.(
        (trainingDraft) =>
          trainingDraft?.kind === 'prepared-dataset-training-draft' &&
          trainingDraft?.sourceDatasetExportId === defaultDatasetExport?.id,
      ) ?? null;
    const installedPackage =
      assistant?.projectData?.installedPackages?.find?.(
        (candidate) => candidate?.kind === 'local-assistant-package' && candidate?.assistantId === targetAssistantId,
      ) ?? null;
    const workspaceSources = useForgeStore.getState().sources ?? [];
    const snapshotRaw = localStorage.getItem(snapshotKey);
    const snapshot = snapshotRaw ? JSON.parse(snapshotRaw) : null;
    const snapshotAssistant = snapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ?? null;
    const snapshotProjectSources = snapshotAssistant?.projectData?.sources ?? [];
    const snapshotProjectExamples = snapshotAssistant?.projectData?.examples ?? [];
    const snapshotDefaultDataset =
      snapshotAssistant?.projectData?.datasets?.find?.((dataset) => dataset?.kind === 'training-example-dataset') ?? null;
    const snapshotDefaultDatasetExport =
      snapshotAssistant?.projectData?.datasetExports?.find?.(
        (datasetExport) =>
          datasetExport?.kind === 'training-prepared-dataset-export' &&
          datasetExport?.datasetId === snapshotDefaultDataset?.id,
      ) ?? null;
    const snapshotDefaultTrainingDraft =
      snapshotAssistant?.projectData?.trainingDrafts?.find?.(
        (trainingDraft) =>
          trainingDraft?.kind === 'prepared-dataset-training-draft' &&
          trainingDraft?.sourceDatasetExportId === snapshotDefaultDatasetExport?.id,
      ) ?? null;
    const snapshotInstalledPackage =
      snapshotAssistant?.projectData?.installedPackages?.find?.(
        (candidate) => candidate?.kind === 'local-assistant-package' && candidate?.assistantId === targetAssistantId,
      ) ?? null;
    const fileMapRaw = localStorage.getItem(sourceFilesKey);
    const fileMap = fileMapRaw ? JSON.parse(fileMapRaw) : {};
    const datasetFilesRaw = localStorage.getItem(datasetFilesKey);
    const datasetFiles = datasetFilesRaw ? JSON.parse(datasetFilesRaw) : {};
    const trainingDraftFilesRaw = localStorage.getItem(trainingDraftFilesKey);
    const trainingDraftFiles = trainingDraftFilesRaw ? JSON.parse(trainingDraftFilesRaw) : {};
    const assistantPackageFilesRaw = localStorage.getItem(assistantPackageFilesKey);
    const assistantPackageFiles = assistantPackageFilesRaw ? JSON.parse(assistantPackageFilesRaw) : {};
    return {
      projectSourceCount: projectSources.length,
      projectExampleCount: projectExamples.length,
      workspaceSourceCount: workspaceSources.length,
      projectSources,
      projectExamples,
      defaultDataset,
      defaultDatasetExport,
      defaultTrainingDraft,
      installedPackage,
      workspaceSources,
      snapshotProjectSourceCount: snapshotProjectSources.length,
      snapshotProjectExampleCount: snapshotProjectExamples.length,
      snapshotProjectSources,
      snapshotProjectExamples,
      snapshotDefaultDataset,
      snapshotDefaultDatasetExport,
      snapshotDefaultTrainingDraft,
      snapshotInstalledPackage,
      fileMap,
      datasetFiles,
      trainingDraftFiles,
      assistantPackageFiles,
    };
  }, {
    targetAssistantId: assistantId,
    snapshotKey: workspaceSnapshotKey,
    sourceFilesKey: workspaceSourceFilesKey,
    datasetFilesKey: workspaceDatasetFilesKey,
    trainingDraftFilesKey: workspaceTrainingDraftFilesKey,
    assistantPackageFilesKey: workspaceAssistantPackageFilesKey,
  });

const getProjectSourceByName = (sources, fileName) =>
  sources.find((source) => source?.originalFilename === fileName) ?? null;

const getWorkspaceSourceByName = (sources, fileName) =>
  sources.find((source) => source?.displayName === fileName) ?? null;

const getProjectExampleBySourceId = (examples, sourceId) =>
  examples.find((example) => example?.sourceId === sourceId) ?? null;

const writeStalePersistedState = async (page, assistantId) =>
  page.evaluate(({ targetAssistantId }) => {
    const raw = localStorage.getItem('forge-llm-desktop-mvp');
    if (!raw) {
      return false;
    }

    const persisted = JSON.parse(raw);
    if (!persisted || typeof persisted !== 'object' || !persisted.state) {
      return false;
    }

    persisted.state.assistants = Array.isArray(persisted.state.assistants)
      ? persisted.state.assistants.map((assistant) =>
          assistant?.id === targetAssistantId
            ? {
                ...assistant,
                projectData: {
                  ...(assistant.projectData ?? {}),
                  sources: [],
                  examples: [],
                  datasets: [],
                  datasetExports: [],
                  trainingDrafts: [],
                  installedPackages: [],
                },
              }
            : assistant,
        )
      : [];

    persisted.state.sources = [];
    localStorage.setItem('forge-llm-desktop-mvp', JSON.stringify(persisted));
    return true;
  }, { targetAssistantId: assistantId });

const readUiState = async (page) => ({
  uploadSectionVisible: await page.getByText('Uploaded project sources', { exact: true }).isVisible().catch(() => false),
  emptyStateVisible: await page.getByText('No uploaded project sources', { exact: true }).isVisible().catch(() => false),
  sourceNameVisible: await page.getByText('training-guide.md', { exact: true }).first().isVisible().catch(() => false),
  imageNameVisible: await page.getByText('cover.png', { exact: true }).first().isVisible().catch(() => false),
  sourceCountText: (await page.getByText(/raw source/).first().textContent().catch(() => null))?.trim() ?? null,
  parsedVisible: await page.getByText('Parsed', { exact: true }).isVisible().catch(() => false),
  classifiedOnlyVisible: await page.getByText('Classified only', { exact: true }).isVisible().catch(() => false),
  markdownBadgeVisible: await page.getByText('Markdown', { exact: true }).isVisible().catch(() => false),
  trainingDraftCardVisible: await page.getByText('Training draft', { exact: true }).isVisible().catch(() => false),
  installedPackageCardVisible: await page
    .getByText('Installed assistant package', { exact: true })
    .isVisible()
    .catch(() => false),
  preparedDatasetVisible: await page.getByText('Prepared dataset', { exact: true }).isVisible().catch(() => false),
  trainingDraftReadyVisible: await page.getByText('Training draft ready', { exact: true }).isVisible().catch(() => false),
  installedPackageReadyVisible: await page
    .getByText('Installed package ready', { exact: true })
    .isVisible()
    .catch(() => false),
  manifestPresentVisible: (await page.getByText('Manifest present', { exact: true }).count().catch(() => 0)) > 0,
  manifestMissingVisible: (await page.getByText('Manifest missing', { exact: true }).count().catch(() => 0)) > 0,
  manifestNotVerifiedVisible: (await page.getByText('Manifest not verified', { exact: true }).count().catch(() => 0)) > 0,
  saveAsProjectExampleButtonCount: await page.getByRole('button', { name: 'Save as project example' }).count().catch(() => 0),
  addToDatasetButtonCount: await page.getByRole('button', { name: 'Add to dataset' }).count().catch(() => 0),
  prepareDatasetButtonCount: await page.getByRole('button', { name: 'Prepare dataset' }).count().catch(() => 0),
  createTrainingDraftButtonCount: await page.getByRole('button', { name: 'Create training draft' }).count().catch(() => 0),
  createInstalledPackageButtonCount: await page
    .getByRole('button', { name: 'Create installed package' })
    .count()
    .catch(() => 0),
  verifyManifestButtonCount: await page.getByRole('button', { name: 'Verify manifest' }).count().catch(() => 0),
  verifyPackageManifestButtonCount: await page
    .getByRole('button', { name: 'Verify package manifest' })
    .count()
    .catch(() => 0),
  savedToProjectExamplesVisible: await page.getByText('Saved to project examples', { exact: true }).isVisible().catch(() => false),
  addedToDatasetVisible: await page.getByText('Added to dataset', { exact: true }).isVisible().catch(() => false),
  workspaceRootVisible:
    (await page.getByText(/Workspace root:\s+C:\/ForgeLLM\/workspaces\/forge-foundry/).count().catch(() => 0)) > 0,
  manifestVisible: await page.getByText(/Manifest:\s+\.forge\/training-drafts\//).isVisible().catch(() => false),
  absoluteManifestVisible: await page
    .getByText(/Absolute manifest:\s+C:\/ForgeLLM\/workspaces\/forge-foundry\/\.forge\/training-drafts\//)
    .isVisible()
    .catch(() => false),
  packagePathVisible: await page.getByText(/Package path:\s+\.forge\/assistant-packages\//).isVisible().catch(() => false),
  packageManifestVisible: await page
    .getByText(/Manifest:\s+\.forge\/assistant-packages\//)
    .isVisible()
    .catch(() => false),
  packageAbsoluteManifestVisible: await page
    .getByText(/Absolute manifest:\s+C:\/ForgeLLM\/workspaces\/forge-foundry\/\.forge\/assistant-packages\//)
    .isVisible()
    .catch(() => false),
  packageSnapshotVisible: await page
    .getByText(/Snapshot:\s+\.forge\/assistant-packages\//)
    .isVisible()
    .catch(() => false),
  verifiedVisible: (await page.getByText(/Verified\s+/).count().catch(() => 0)) > 0,
  promotionHelpVisible: await page
    .getByText('Only parsed text-like sources can be saved as project examples.', { exact: true })
    .isVisible()
    .catch(() => false),
});

const main = async () => {
  const baseEnv = { ...process.env };
  delete baseEnv.ELECTRON_RUN_AS_NODE;

  const vite = spawnManagedNode([viteEntry, '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], baseEnv);
  prefixStream(vite.stdout, 'vite');
  prefixStream(vite.stderr, 'vite');

  let browser = null;

  try {
    await waitForHttp(viteUrl, 30000, 'Vite smoke server');
    const launched = await launchSmokeBrowser();
    browser = launched.browser;
    log(`[browser] using ${launched.channel}`);

    const context = await browser.newContext();
    await injectSmokeBridge(context);
    const page = await context.newPage();
    await page.goto(`${viteUrl}/#/build`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    const { assistantId } = await setupBuildKnowledgeAssistant(page);
    await page.getByText('Uploaded project sources', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('No uploaded project sources', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

    await page.getByRole('button', { name: 'Upload files' }).click();
    await page.getByText('training-guide.md', { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('cover.png', { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });

    const firstImportState = await readProjectSourceState(page, assistantId);
    const markdownProjectSource = getProjectSourceByName(firstImportState.projectSources, 'training-guide.md');
    const imageProjectSource = getProjectSourceByName(firstImportState.projectSources, 'cover.png');
    const markdownWorkspaceSource = getWorkspaceSourceByName(firstImportState.workspaceSources, 'training-guide.md');
    const imageWorkspaceSource = getWorkspaceSourceByName(firstImportState.workspaceSources, 'cover.png');
    const snapshotMarkdownSource = getProjectSourceByName(firstImportState.snapshotProjectSources, 'training-guide.md');

    assert.equal(firstImportState.projectSourceCount, 2);
    assert.equal(firstImportState.workspaceSourceCount, 2);
    assert.equal(firstImportState.snapshotProjectSourceCount, 2);
    assert.equal(markdownProjectSource?.kind, 'uploaded-file');
    assert.equal(markdownProjectSource?.workspaceSourceId, 'source-upload-markdown-smoke');
    assert.equal(markdownProjectSource?.sourceOrigin, 'user-upload');
    assert.equal(markdownProjectSource?.contentCategory, 'text');
    assert.equal(markdownProjectSource?.status, 'Ready');
    assert.equal(markdownProjectSource?.parse, null);
    assert.equal(markdownProjectSource?.relativePath, '.forge/sources/source-upload-markdown-smoke-training-guide.md');
    assert.equal(imageProjectSource?.contentCategory, 'image');
    assert.equal(imageProjectSource?.parse, null);
    assert.equal(snapshotMarkdownSource?.workspaceSourceId, 'source-upload-markdown-smoke');
    assert.equal(
      markdownWorkspaceSource?.storedPath.replace(/\\/g, '/').endsWith('/.forge/sources/source-upload-markdown-smoke-training-guide.md'),
      true,
    );
    assert.equal(
      imageWorkspaceSource?.storedPath.replace(/\\/g, '/').endsWith('/.forge/sources/source-upload-image-smoke-cover.png'),
      true,
    );
    assert.equal(typeof firstImportState.fileMap?.[markdownWorkspaceSource?.storedPath], 'string');
    assert.equal(typeof firstImportState.fileMap?.[imageWorkspaceSource?.storedPath], 'string');
    log('PASS project-source-upload');

    await page.getByRole('button', { name: 'Upload files' }).click();
    const duplicateImportState = await readProjectSourceState(page, assistantId);
    assert.equal(duplicateImportState.projectSourceCount, 2);
    assert.equal(duplicateImportState.workspaceSourceCount, 2);
    log('PASS project-source-dedupe');

    await page.getByRole('button', { name: 'Parse sources' }).click();
    await page.getByText('Parsed', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('Classified only', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

    const parsedState = await readProjectSourceState(page, assistantId);
    const parsedMarkdownSource = getProjectSourceByName(parsedState.projectSources, 'training-guide.md');
    const parsedImageSource = getProjectSourceByName(parsedState.projectSources, 'cover.png');
    const snapshotParsedMarkdown = getProjectSourceByName(parsedState.snapshotProjectSources, 'training-guide.md');
    const snapshotParsedImage = getProjectSourceByName(parsedState.snapshotProjectSources, 'cover.png');

    assert.equal(parsedMarkdownSource?.parse?.status, 'parsed');
    assert.equal(parsedMarkdownSource?.parse?.parserKind, 'markdown');
    assert.equal(parsedMarkdownSource?.parse?.contentCategory, 'text');
    assert.equal(typeof parsedMarkdownSource?.parse?.textPreview, 'string');
    assert.equal((parsedMarkdownSource?.parse?.textPreview ?? '').length > 0, true);
    assert.equal((parsedMarkdownSource?.parse?.lineCount ?? 0) > 0, true);
    assert.equal((parsedMarkdownSource?.parse?.characterCount ?? 0) > 0, true);
    assert.equal((parsedMarkdownSource?.parse?.summary ?? '').includes('Training guide'), true);
    assert.equal(snapshotParsedMarkdown?.parse?.status, 'parsed');
    assert.equal(parsedImageSource?.parse?.status, 'classified-only');
    assert.equal(parsedImageSource?.parse?.parserKind, 'none');
    assert.equal(parsedImageSource?.parse?.textPreview, null);
    assert.equal((parsedImageSource?.parse?.summary ?? '').includes('content parsing is not supported yet'), true);
    assert.equal(snapshotParsedImage?.parse?.status, 'classified-only');
    log('PASS project-source-parse');

    const parsedUi = await readUiState(page);
    assert.equal(parsedUi.saveAsProjectExampleButtonCount, 1);
    assert.equal(parsedUi.addToDatasetButtonCount, 0);
    assert.equal(parsedUi.promotionHelpVisible, true);

    await page.getByRole('button', { name: 'Save as project example' }).click();
    await page.getByText('Saved to project examples', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

    const promotedState = await readProjectSourceState(page, assistantId);
    const promotedExample = getProjectExampleBySourceId(promotedState.projectExamples, parsedMarkdownSource.id);
    const snapshotPromotedExample = getProjectExampleBySourceId(
      promotedState.snapshotProjectExamples,
      parsedMarkdownSource.id,
    );

    assert.equal(promotedState.projectExampleCount, 1);
    assert.equal(promotedExample?.kind, 'uploaded-source-example');
    assert.equal(promotedExample?.sourceId, parsedMarkdownSource.id);
    assert.equal(promotedExample?.workspaceSourceId, parsedMarkdownSource.workspaceSourceId);
    assert.equal(promotedExample?.sourcePath, parsedMarkdownSource.relativePath);
    assert.equal(promotedExample?.sourceArtifactId, null);
    assert.equal(promotedExample?.sourceRunId, null);
    assert.equal(promotedExample?.sourceSite, null);
    assert.equal(promotedExample?.sourceUrl, null);
    assert.equal(snapshotPromotedExample?.sourceId, parsedMarkdownSource.id);

    await page.evaluate(async ({ targetAssistantId, targetSourceId }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      useForgeStore.getState().promoteParsedProjectSourceToProjectExample(targetAssistantId, targetSourceId);
    }, {
      targetAssistantId: assistantId,
      targetSourceId: parsedMarkdownSource.id,
    });

    const duplicatePromotionState = await readProjectSourceState(page, assistantId);
    assert.equal(duplicatePromotionState.projectExampleCount, 1);
    log('PASS project-source-promotion');

    await page.getByRole('button', { name: 'Add to dataset' }).click();
    await page.getByText('Added to dataset', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

    const curatedState = await readProjectSourceState(page, assistantId);
    const curatedExample = getProjectExampleBySourceId(curatedState.projectExamples, parsedMarkdownSource.id);
    const curatedDataset = curatedState.defaultDataset;
    const curatedDatasetItem =
      curatedDataset?.items?.find?.((item) => item?.sourceExampleId === curatedExample?.id) ?? null;
    const snapshotCuratedDataset = curatedState.snapshotDefaultDataset;
    const snapshotCuratedDatasetItem =
      snapshotCuratedDataset?.items?.find?.((item) => item?.sourceExampleId === curatedExample?.id) ?? null;

    assert.equal(curatedDataset?.itemCount, 1);
    assert.equal(typeof curatedExample?.id, 'string');
    assert.equal(curatedDatasetItem?.sourceExampleId, curatedExample?.id);
    assert.equal(curatedDatasetItem?.sourceArtifactId, null);
    assert.equal(curatedDatasetItem?.sourcePath, parsedMarkdownSource.relativePath);
    assert.equal(curatedDatasetItem?.sourceUrl, null);
    assert.equal(snapshotCuratedDataset?.itemCount, 1);
    assert.equal(snapshotCuratedDatasetItem?.sourceExampleId, curatedExample?.id);

    await page.evaluate(async ({ targetAssistantId, targetExampleId }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      useForgeStore.getState().addProjectExampleToDefaultDataset(targetAssistantId, targetExampleId);
    }, {
      targetAssistantId: assistantId,
      targetExampleId: curatedExample.id,
    });

    const duplicateDatasetState = await readProjectSourceState(page, assistantId);
    assert.equal(duplicateDatasetState.defaultDataset?.itemCount, 1);
    log('PASS project-source-dataset');

    const datasetReadyUi = await readUiState(page);
    assert.equal(datasetReadyUi.trainingDraftCardVisible, true);
    assert.equal(datasetReadyUi.prepareDatasetButtonCount, 1);

    await page.getByRole('button', { name: 'Prepare dataset' }).click();
    await page.getByText('Prepared dataset', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

    const exportedState = await readProjectSourceState(page, assistantId);
    const datasetExport = exportedState.defaultDatasetExport;
    const snapshotDatasetExport = exportedState.snapshotDefaultDatasetExport;
    const exportedFile = datasetExport ? exportedState.datasetFiles?.[datasetExport.exportedPath] ?? null : null;
    const exportedRecord = exportedFile?.records?.[0] ?? null;

    assert.equal(datasetExport?.recordCount, 1);
    assert.equal(datasetExport?.sourceItemCount, 1);
    assert.equal(datasetExport?.textReadyRecordCount, 1);
    assert.equal(snapshotDatasetExport?.textReadyRecordCount, 1);
    assert.equal(datasetExport?.exportedPath, `.forge/datasets/${curatedDataset.id}.json`);
    assert.equal(exportedFile?.recordCount, 1);
    assert.equal(exportedFile?.sourceItemCount, 1);
    assert.equal(exportedFile?.textReadyRecordCount, 1);
    assert.equal(exportedRecord?.contentAvailable, true);
    assert.equal(exportedRecord?.contentKind, 'normalized-text');
    assert.equal(exportedRecord?.contentSourceParserKind, 'markdown');
    assert.equal(typeof exportedRecord?.contentText, 'string');
    assert.equal((exportedRecord?.contentText ?? '').includes('Training guide'), true);
    assert.equal(typeof exportedRecord?.contentPreview, 'string');
    assert.equal((exportedRecord?.contentPreview ?? '').length > 0, true);
    assert.equal(exportedRecord?.sourcePath, parsedMarkdownSource.relativePath);
    log('PASS project-source-dataset-export');

    const exportReadyUi = await readUiState(page);
    assert.equal(exportReadyUi.preparedDatasetVisible, true);
    assert.equal(exportReadyUi.createTrainingDraftButtonCount, 1);
    assert.equal(exportReadyUi.installedPackageCardVisible, true);
    assert.equal(exportReadyUi.createInstalledPackageButtonCount, 1);

    await page.getByRole('button', { name: 'Create training draft' }).click();
    await page.waitForTimeout(500);

    await page.evaluate(async ({ targetAssistantId }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      await useForgeStore.getState().createTrainingDraftFromDefaultDatasetExport(targetAssistantId);
    }, {
      targetAssistantId: assistantId,
    });

    const draftedState = await readProjectSourceState(page, assistantId);
    const trainingDraft = draftedState.defaultTrainingDraft;
    const snapshotTrainingDraft = draftedState.snapshotDefaultTrainingDraft;
    const trainingDraftManifest = trainingDraft ? draftedState.trainingDraftFiles?.[trainingDraft.manifestPath] ?? null : null;

    assert.equal(typeof trainingDraft?.id, 'string');
    assert.equal(trainingDraft?.sourceDatasetId, curatedDataset?.id);
    assert.equal(trainingDraft?.sourceDatasetExportId, datasetExport?.id);
    assert.equal(trainingDraft?.recordCount, datasetExport?.recordCount);
    assert.equal(trainingDraft?.textReadyRecordCount, datasetExport?.textReadyRecordCount);
    assert.equal(trainingDraft?.sourceExportPath, datasetExport?.exportedPath);
    assert.equal(trainingDraft?.manifestPath, `.forge/training-drafts/${trainingDraft.id}/manifest.json`);
    assert.equal(trainingDraft?.manifestExists, true);
    assert.equal(typeof trainingDraft?.manifestVerifiedAt, 'string');
    assert.equal(trainingDraft?.modalitySummary?.normalizedTextRecordCount, 1);
    assert.equal(trainingDraft?.modalitySummary?.metadataOnlyRecordCount, 0);
    assert.equal(snapshotTrainingDraft?.sourceDatasetExportId, datasetExport?.id);
    assert.equal(snapshotTrainingDraft?.manifestExists, true);
    assert.equal(trainingDraftManifest?.trainingDraftId, trainingDraft?.id);
    assert.equal(trainingDraftManifest?.sourceDatasetExportId, datasetExport?.id);
    assert.equal(trainingDraftManifest?.sourceExportPath, datasetExport?.exportedPath);
    assert.equal(trainingDraftManifest?.recordCount, 1);
    assert.equal(trainingDraftManifest?.textReadyRecordCount, 1);
    assert.equal(trainingDraftManifest?.modalitySummary?.normalizedTextRecordCount, 1);
    assert.equal(trainingDraftManifest?.modalitySummary?.metadataOnlyRecordCount, 0);
    assert.equal(Array.isArray(trainingDraftManifest?.notes), true);
    assert.equal(Object.keys(draftedState.trainingDraftFiles ?? {}).length, 1);
    log('PASS project-source-training-draft');

    const draftedUi = await readUiState(page);
    assert.equal(draftedUi.trainingDraftReadyVisible, true);
    assert.equal(draftedUi.manifestPresentVisible, true);
    assert.equal(draftedUi.manifestMissingVisible, false);
    assert.equal(draftedUi.manifestNotVerifiedVisible, false);
    assert.equal(draftedUi.workspaceRootVisible, true);
    assert.equal(draftedUi.manifestVisible, true);
    assert.equal(draftedUi.absoluteManifestVisible, true);
    assert.equal(draftedUi.verifiedVisible, true);
    assert.equal(draftedUi.verifyManifestButtonCount, 1);

    await page.getByRole('button', { name: 'Create installed package' }).click();
    await page.waitForTimeout(500);

    const packagedState = await readProjectSourceState(page, assistantId);
    const installedPackage = packagedState.installedPackage;
    const snapshotInstalledPackage = packagedState.snapshotInstalledPackage;
    const installedPackageManifest = installedPackage
      ? packagedState.assistantPackageFiles?.[installedPackage.manifestPath] ?? null
      : null;
    const installedPackageSnapshot = installedPackage
      ? packagedState.assistantPackageFiles?.[installedPackage.snapshotPath] ?? null
      : null;

    assert.equal(typeof installedPackage?.id, 'string');
    assert.equal(installedPackage?.kind, 'local-assistant-package');
    assert.equal(installedPackage?.id, `assistant-package-${assistantId}`);
    assert.equal(installedPackage?.assistantId, assistantId);
    assert.equal(installedPackage?.sourceTrainingDraftId, trainingDraft?.id ?? null);
    assert.equal(installedPackage?.sourceDatasetExportId, datasetExport?.id ?? null);
    assert.equal(installedPackage?.sourceManifestPath, trainingDraft?.manifestPath ?? null);
    assert.equal(installedPackage?.packagePath, `.forge/assistant-packages/${installedPackage.id}`);
    assert.equal(installedPackage?.manifestPath, `.forge/assistant-packages/${installedPackage.id}/manifest.json`);
    assert.equal(
      installedPackage?.snapshotPath,
      `.forge/assistant-packages/${installedPackage.id}/assistant-snapshot.json`,
    );
    assert.equal(installedPackage?.manifestExists, true);
    assert.equal(typeof installedPackage?.manifestVerifiedAt, 'string');
    assert.equal(installedPackage?.summary?.uploadedSourceCount, 2);
    assert.equal(installedPackage?.summary?.projectExampleCount, 1);
    assert.equal(installedPackage?.summary?.datasetCount, 1);
    assert.equal(installedPackage?.summary?.trainingDraftCount, 1);
    assert.equal(installedPackage?.summary?.hasDefaultTrainingDraft, true);
    assert.equal(snapshotInstalledPackage?.manifestPath, installedPackage?.manifestPath);
    assert.equal(snapshotInstalledPackage?.snapshotPath, installedPackage?.snapshotPath);
    assert.equal(snapshotInstalledPackage?.manifestExists, true);
    assert.equal(installedPackageManifest?.packageId, installedPackage?.id);
    assert.equal(installedPackageManifest?.sourceTrainingDraftId, trainingDraft?.id ?? null);
    assert.equal(installedPackageManifest?.sourceDatasetExportId, datasetExport?.id ?? null);
    assert.equal(installedPackageManifest?.sourceTrainingDraftManifestPath, trainingDraft?.manifestPath ?? null);
    assert.equal(installedPackageManifest?.sourceDatasetExportPath, datasetExport?.exportedPath ?? null);
    assert.equal(installedPackageManifest?.packagePath, installedPackage?.packagePath);
    assert.equal(installedPackageManifest?.manifestPath, installedPackage?.manifestPath);
    assert.equal(installedPackageManifest?.snapshotPath, installedPackage?.snapshotPath);
    assert.equal(installedPackageSnapshot?.packageId, installedPackage?.id);
    assert.equal(installedPackageSnapshot?.assistantId, assistantId);
    assert.equal(installedPackageSnapshot?.references?.sourceTrainingDraftId, trainingDraft?.id ?? null);
    assert.equal(installedPackageSnapshot?.references?.sourceDatasetExportId, datasetExport?.id ?? null);
    assert.equal(installedPackageSnapshot?.references?.sourceTrainingDraftManifestPath, trainingDraft?.manifestPath ?? null);
    assert.equal(installedPackageSnapshot?.references?.sourceDatasetExportPath, datasetExport?.exportedPath ?? null);
    assert.equal(Array.isArray(Object.keys(packagedState.assistantPackageFiles ?? {})), true);
    assert.equal(Object.keys(packagedState.assistantPackageFiles ?? {}).length, 2);
    log('PASS project-source-installed-package');

    const packagedUi = await readUiState(page);
    assert.equal(packagedUi.installedPackageCardVisible, true);
    assert.equal(packagedUi.installedPackageReadyVisible, true);
    assert.equal(packagedUi.manifestPresentVisible, true);
    assert.equal(packagedUi.packagePathVisible, true);
    assert.equal(packagedUi.packageManifestVisible, true);
    assert.equal(packagedUi.packageAbsoluteManifestVisible, true);
    assert.equal(packagedUi.packageSnapshotVisible, true);
    assert.equal(packagedUi.verifyPackageManifestButtonCount, 1);

    const wroteStaleState = await writeStalePersistedState(page, assistantId);
    assert.equal(wroteStaleState, true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    await page.getByText('Uploaded project sources', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('training-guide.md', { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('cover.png', { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });

    const reloadedUi = await readUiState(page);
    assert.equal(reloadedUi.uploadSectionVisible, true);
    assert.equal(reloadedUi.emptyStateVisible, false);
    assert.equal(reloadedUi.sourceNameVisible, true);
    assert.equal(reloadedUi.imageNameVisible, true);
    assert.equal(reloadedUi.sourceCountText?.includes('2 raw sources'), true);
    assert.equal(reloadedUi.parsedVisible, true);
    assert.equal(reloadedUi.classifiedOnlyVisible, true);
    assert.equal(reloadedUi.markdownBadgeVisible, true);
    assert.equal(reloadedUi.trainingDraftCardVisible, true);
    assert.equal(reloadedUi.installedPackageCardVisible, true);
    assert.equal(reloadedUi.preparedDatasetVisible, true);
    assert.equal(reloadedUi.trainingDraftReadyVisible, true);
    assert.equal(reloadedUi.installedPackageReadyVisible, true);
    assert.equal(reloadedUi.manifestPresentVisible, true);
    assert.equal(reloadedUi.manifestMissingVisible, false);
    assert.equal(reloadedUi.manifestNotVerifiedVisible, false);
    assert.equal(reloadedUi.savedToProjectExamplesVisible, true);
    assert.equal(reloadedUi.addedToDatasetVisible, true);
    assert.equal(reloadedUi.saveAsProjectExampleButtonCount, 0);
    assert.equal(reloadedUi.addToDatasetButtonCount, 0);
    assert.equal(reloadedUi.prepareDatasetButtonCount, 0);
    assert.equal(reloadedUi.createTrainingDraftButtonCount, 0);
    assert.equal(reloadedUi.verifyManifestButtonCount, 1);
    assert.equal(reloadedUi.createInstalledPackageButtonCount, 1);
    assert.equal(reloadedUi.verifyPackageManifestButtonCount, 1);
    assert.equal(reloadedUi.workspaceRootVisible, true);
    assert.equal(reloadedUi.manifestVisible, true);
    assert.equal(reloadedUi.absoluteManifestVisible, true);
    assert.equal(reloadedUi.packagePathVisible, true);
    assert.equal(reloadedUi.packageManifestVisible, true);
    assert.equal(reloadedUi.packageAbsoluteManifestVisible, true);
    assert.equal(reloadedUi.packageSnapshotVisible, true);
    assert.equal(reloadedUi.verifiedVisible, true);
    assert.equal(reloadedUi.promotionHelpVisible, true);

    const reloadedState = await readProjectSourceState(page, assistantId);
    const reloadedMarkdownSource = getProjectSourceByName(reloadedState.projectSources, 'training-guide.md');
    const reloadedImageSource = getProjectSourceByName(reloadedState.projectSources, 'cover.png');
    const reloadedProjectExample = getProjectExampleBySourceId(
      reloadedState.projectExamples,
      reloadedMarkdownSource?.id,
    );
    const reloadedDatasetItem =
      reloadedState.defaultDataset?.items?.find?.((item) => item?.sourceExampleId === reloadedProjectExample?.id) ?? null;
    const reloadedDatasetExport = reloadedState.defaultDatasetExport;
    const reloadedExportedFile = reloadedDatasetExport
      ? reloadedState.datasetFiles?.[reloadedDatasetExport.exportedPath] ?? null
      : null;
    const reloadedTrainingDraft = reloadedState.defaultTrainingDraft;
    const reloadedTrainingDraftManifest = reloadedTrainingDraft
      ? reloadedState.trainingDraftFiles?.[reloadedTrainingDraft.manifestPath] ?? null
      : null;
    const reloadedInstalledPackage = reloadedState.installedPackage;
    const reloadedInstalledPackageManifest = reloadedInstalledPackage
      ? reloadedState.assistantPackageFiles?.[reloadedInstalledPackage.manifestPath] ?? null
      : null;
    const reloadedInstalledPackageSnapshot = reloadedInstalledPackage
      ? reloadedState.assistantPackageFiles?.[reloadedInstalledPackage.snapshotPath] ?? null
      : null;
    assert.equal(reloadedState.projectSourceCount, 2);
    assert.equal(reloadedState.projectExampleCount, 1);
    assert.equal(reloadedState.workspaceSourceCount, 2);
    assert.equal(reloadedState.snapshotProjectSourceCount, 2);
    assert.equal(reloadedState.snapshotProjectExampleCount, 1);
    assert.equal(reloadedMarkdownSource?.workspaceSourceId, 'source-upload-markdown-smoke');
    assert.equal(reloadedMarkdownSource?.parse?.status, 'parsed');
    assert.equal(reloadedImageSource?.parse?.status, 'classified-only');
    assert.equal(reloadedProjectExample?.kind, 'uploaded-source-example');
    assert.equal(reloadedProjectExample?.sourceId, reloadedMarkdownSource?.id);
    assert.equal(reloadedState.defaultDataset?.itemCount, 1);
    assert.equal(reloadedDatasetItem?.sourceExampleId, reloadedProjectExample?.id);
    assert.equal(reloadedDatasetExport?.textReadyRecordCount, 1);
    assert.equal(reloadedExportedFile?.textReadyRecordCount, 1);
    assert.equal(reloadedExportedFile?.records?.[0]?.contentAvailable, true);
    assert.equal(reloadedExportedFile?.records?.[0]?.contentKind, 'normalized-text');
    assert.equal(reloadedExportedFile?.records?.[0]?.contentSourceParserKind, 'markdown');
    assert.equal(reloadedTrainingDraft?.recordCount, 1);
    assert.equal(reloadedTrainingDraft?.textReadyRecordCount, 1);
    assert.equal(reloadedTrainingDraft?.manifestPath, `.forge/training-drafts/${reloadedTrainingDraft.id}/manifest.json`);
    assert.equal(reloadedTrainingDraft?.manifestExists, true);
    assert.equal(typeof reloadedTrainingDraft?.manifestVerifiedAt, 'string');
    assert.equal(reloadedTrainingDraftManifest?.sourceExportPath, reloadedDatasetExport?.exportedPath);
    assert.equal(reloadedTrainingDraftManifest?.textReadyRecordCount, 1);
    assert.equal(reloadedInstalledPackage?.id, `assistant-package-${assistantId}`);
    assert.equal(reloadedInstalledPackage?.manifestExists, true);
    assert.equal(typeof reloadedInstalledPackage?.manifestVerifiedAt, 'string');
    assert.equal(reloadedInstalledPackage?.sourceTrainingDraftId, reloadedTrainingDraft?.id);
    assert.equal(reloadedInstalledPackage?.sourceDatasetExportId, reloadedDatasetExport?.id);
    assert.equal(reloadedInstalledPackageManifest?.manifestPath, reloadedInstalledPackage?.manifestPath);
    assert.equal(reloadedInstalledPackageSnapshot?.packageId, reloadedInstalledPackage?.id);

    await page.getByRole('button', { name: 'Verify manifest' }).click();
    await page.waitForTimeout(250);

    const postVerifyState = await readProjectSourceState(page, assistantId);
    assert.equal(postVerifyState.defaultTrainingDraft?.id, reloadedTrainingDraft?.id);
    assert.equal(postVerifyState.defaultTrainingDraft?.recordCount, 1);
    assert.equal(postVerifyState.defaultTrainingDraft?.textReadyRecordCount, 1);
    assert.equal(postVerifyState.defaultTrainingDraft?.manifestExists, true);
    assert.equal(typeof postVerifyState.defaultTrainingDraft?.manifestVerifiedAt, 'string');

    await page.getByRole('button', { name: 'Verify package manifest' }).click();
    await page.waitForTimeout(250);

    const postPackageVerifyState = await readProjectSourceState(page, assistantId);
    assert.equal(postPackageVerifyState.installedPackage?.id, reloadedInstalledPackage?.id);
    assert.equal(postPackageVerifyState.installedPackage?.manifestExists, true);
    assert.equal(typeof postPackageVerifyState.installedPackage?.manifestVerifiedAt, 'string');

    await page.getByRole('button', { name: 'Parse sources' }).click();
    const postReloadDuplicateState = await readProjectSourceState(page, assistantId);
    assert.equal(postReloadDuplicateState.projectSourceCount, 2);
    assert.equal(postReloadDuplicateState.projectExampleCount, 1);
    assert.equal(postReloadDuplicateState.workspaceSourceCount, 2);
    assert.equal(postReloadDuplicateState.defaultDataset?.itemCount, 1);
    assert.equal(postReloadDuplicateState.defaultDatasetExport?.textReadyRecordCount, 1);
    assert.equal(postReloadDuplicateState.defaultTrainingDraft?.textReadyRecordCount, 1);
    assert.equal(postReloadDuplicateState.defaultTrainingDraft?.manifestExists, true);
    assert.equal(postReloadDuplicateState.installedPackage?.manifestExists, true);
    assert.equal(postReloadDuplicateState.installedPackage?.id, `assistant-package-${assistantId}`);
    assert.equal(
      getProjectSourceByName(postReloadDuplicateState.projectSources, 'training-guide.md')?.parse?.status,
      'parsed',
    );
    log('PASS project-source-persisted');

    await context.close();
    log('All project source smokes passed.');
  } finally {
    if (browser) {
      await browser.close();
    }
    await killChildTree(vite);
  }
};

main().catch((error) => {
  process.stderr.write(`project source smokes failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
