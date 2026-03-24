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

  const installedPackages = assistants.flatMap((assistant) => {
    const assistantId = typeof assistant?.id === 'string' ? assistant.id : '(unknown-assistant)';
    const packages = Array.isArray(assistant?.projectData?.installedPackages)
      ? assistant.projectData.installedPackages
      : [];
    return packages.map((installedPackage) => ({
      assistantId,
      installedPackage,
    }));
  });

  if (!installedPackages.length) {
    console.log('No persisted installed assistant packages found.');
    return;
  }

  let hasMissingFiles = false;

  for (const { assistantId, installedPackage } of installedPackages) {
    const relativePackagePath = typeof installedPackage?.packagePath === 'string' ? installedPackage.packagePath : '';
    const relativeManifestPath = typeof installedPackage?.manifestPath === 'string' ? installedPackage.manifestPath : '';
    const relativeSnapshotPath = typeof installedPackage?.snapshotPath === 'string' ? installedPackage.snapshotPath : '';
    const absoluteManifestPath = path.join(
      effectiveWorkspaceRoot,
      relativeManifestPath.replace(/\//g, path.sep),
    );
    const absoluteSnapshotPath = path.join(
      effectiveWorkspaceRoot,
      relativeSnapshotPath.replace(/\//g, path.sep),
    );
    const manifestExists = relativeManifestPath ? await checkPathExists(absoluteManifestPath) : false;
    const snapshotExists = relativeSnapshotPath ? await checkPathExists(absoluteSnapshotPath) : false;

    if (!manifestExists || !snapshotExists) {
      hasMissingFiles = true;
    }

    console.log('');
    console.log(`Assistant: ${assistantId}`);
    console.log(`Package id: ${installedPackage?.id ?? '(missing-id)'}`);
    console.log(`Relative package path: ${relativePackagePath || '(missing)'}`);
    console.log(`Relative manifest path: ${relativeManifestPath || '(missing)'}`);
    console.log(`Absolute manifest path: ${absoluteManifestPath}`);
    console.log(`Relative snapshot path: ${relativeSnapshotPath || '(missing)'}`);
    console.log(`Absolute snapshot path: ${absoluteSnapshotPath}`);
    console.log(`Manifest exists: ${manifestExists}`);
    console.log(`Snapshot exists: ${snapshotExists}`);
  }

  if (hasMissingFiles) {
    process.exitCode = 1;
  }
};

main().catch((error) => {
  process.stderr.write(
    `check-installed-assistant-package failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
