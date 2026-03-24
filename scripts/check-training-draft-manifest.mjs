import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_WORKSPACE_ROOT = 'C:/ForgeLLM/workspaces/forge-foundry';

const parseWorkspaceArg = (argv) => {
  const workspaceFlagIndex = argv.findIndex((value) => value === '--workspace');
  if (workspaceFlagIndex === -1) {
    return DEFAULT_WORKSPACE_ROOT;
  }

  const candidate = argv[workspaceFlagIndex + 1];
  return typeof candidate === 'string' && candidate.trim().length > 0
    ? candidate.trim()
    : DEFAULT_WORKSPACE_ROOT;
};

const readJson = async (filePath) => {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
};

const checkPathExists = async (filePath) => {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return false;
    }

    throw error;
  }
};

const main = async () => {
  const requestedWorkspaceRoot = parseWorkspaceArg(process.argv.slice(2));
  const workspaceMetadataPath = path.join(requestedWorkspaceRoot, '.forge', 'workspace.json');
  const assistantsPath = path.join(requestedWorkspaceRoot, '.forge', 'assistants.json');

  const workspaceMetadata = await readJson(workspaceMetadataPath);
  const effectiveWorkspaceRoot =
    workspaceMetadata && typeof workspaceMetadata.path === 'string' && workspaceMetadata.path.trim().length > 0
      ? workspaceMetadata.path
      : requestedWorkspaceRoot;

  console.log(`Requested workspace root: ${requestedWorkspaceRoot}`);
  console.log(`Workspace metadata path: ${workspaceMetadataPath}`);
  console.log(`Assistants metadata path: ${assistantsPath}`);
  console.log(`Effective workspace root: ${effectiveWorkspaceRoot}`);

  if (!workspaceMetadata) {
    console.log('No workspace.json found. Nothing to verify.');
    return;
  }

  const assistants = await readJson(assistantsPath);
  if (!Array.isArray(assistants)) {
    console.log('No assistants.json found or assistants payload is empty. Nothing to verify.');
    return;
  }

  const trainingDrafts = assistants.flatMap((assistant) => {
    const assistantId = typeof assistant?.id === 'string' ? assistant.id : '(unknown-assistant)';
    const drafts = Array.isArray(assistant?.projectData?.trainingDrafts) ? assistant.projectData.trainingDrafts : [];
    return drafts.map((draft) => ({
      assistantId,
      draft,
    }));
  });

  if (!trainingDrafts.length) {
    console.log('No persisted training drafts found.');
    return;
  }

  let hasMissingManifest = false;

  for (const { assistantId, draft } of trainingDrafts) {
    const relativeManifestPath = typeof draft?.manifestPath === 'string' ? draft.manifestPath : '';
    const absoluteManifestPath = path.join(
      effectiveWorkspaceRoot,
      relativeManifestPath.replace(/\//g, path.sep),
    );
    const exists = relativeManifestPath ? await checkPathExists(absoluteManifestPath) : false;

    if (!exists) {
      hasMissingManifest = true;
    }

    console.log('');
    console.log(`Assistant: ${assistantId}`);
    console.log(`Draft id: ${draft?.id ?? '(missing-id)'}`);
    console.log(`Relative manifest path: ${relativeManifestPath || '(missing)'}`);
    console.log(`Absolute manifest path: ${absoluteManifestPath}`);
    console.log(`Exists: ${exists}`);
  }

  if (hasMissingManifest) {
    process.exitCode = 1;
  }
};

main().catch((error) => {
  process.stderr.write(
    `check-training-draft-manifest failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
