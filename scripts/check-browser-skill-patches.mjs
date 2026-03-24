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
    return { value: JSON.parse(raw), error: null };
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return { value: null, error: 'missing' };
    }

    if (error instanceof SyntaxError) {
      return { value: null, error: `invalid JSON: ${error.message}` };
    }

    throw error;
  }
};

const statSafe = async (filePath) => {
  try {
    return await stat(filePath);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
};

const validatePatchProposal = (proposal) => {
  if (!proposal || typeof proposal !== 'object') {
    return 'patch proposal is not an object';
  }

  if (proposal.schemaVersion !== 'v1') {
    return 'patch proposal is missing schemaVersion=v1';
  }

  if (typeof proposal.skillId !== 'string' || proposal.skillId.trim().length === 0) {
    return 'patch proposal is missing skillId';
  }

  if (typeof proposal.id !== 'string' || proposal.id.trim().length === 0) {
    return 'patch proposal is missing id';
  }

  if (typeof proposal.status !== 'string' || proposal.status.trim().length === 0) {
    return 'patch proposal is missing status';
  }

  if (!Array.isArray(proposal.proposedChanges)) {
    return 'patch proposal proposedChanges must be an array';
  }

  if (
    !proposal.artifactPaths ||
    typeof proposal.artifactPaths.proposalPath !== 'string' ||
    typeof proposal.artifactPaths.diffPath !== 'string'
  ) {
    return 'patch proposal is missing artifactPaths.proposalPath/diffPath';
  }

  return null;
};

const main = async () => {
  const requestedWorkspaceRoot = path.resolve(parseWorkspaceArg(process.argv.slice(2)));
  const workspaceMetadataPath = path.join(requestedWorkspaceRoot, '.forge', 'workspace.json');
  const assistantsPath = path.join(requestedWorkspaceRoot, '.forge', 'assistants.json');
  const workspaceMetadataResult = await readJson(workspaceMetadataPath);
  const workspaceMetadata = workspaceMetadataResult.error ? null : workspaceMetadataResult.value;
  const effectiveWorkspaceRoot =
    workspaceMetadata && typeof workspaceMetadata.path === 'string' && workspaceMetadata.path.trim().length > 0
      ? path.resolve(workspaceMetadata.path)
      : requestedWorkspaceRoot;

  console.log(`Requested workspace root: ${requestedWorkspaceRoot}`);
  console.log(`Resolved workspace metadata path: ${workspaceMetadataPath}`);
  console.log(`Resolved assistants metadata path: ${assistantsPath}`);
  console.log(`Effective workspace root: ${effectiveWorkspaceRoot}`);

  const requestedWorkspaceStats = await statSafe(requestedWorkspaceRoot);
  if (!requestedWorkspaceStats || !requestedWorkspaceStats.isDirectory()) {
    console.log('Workspace root does not exist or is not a directory.');
    process.exitCode = 1;
    return;
  }

  const assistantsResult = await readJson(assistantsPath);
  const assistants = Array.isArray(assistantsResult.value) ? assistantsResult.value : [];
  if (!assistants.length) {
    console.log('No assistants.json payload found under the resolved workspace.');
    process.exitCode = 1;
    return;
  }

  const patches = assistants.flatMap((assistant) => {
    const assistantId = typeof assistant?.id === 'string' ? assistant.id : '(unknown-assistant)';
    const browserSkillPatches = Array.isArray(assistant?.projectData?.browserSkillPatches) ? assistant.projectData.browserSkillPatches : [];
    return browserSkillPatches.map((patch) => ({
      assistantId,
      patch,
    }));
  });

  console.log(`Generated browser skill patches found: ${patches.length}`);

  if (!patches.length) {
    console.log('No generated browser skill patches are persisted under the resolved workspace.');
    return;
  }

  let invalidCount = 0;
  let checkedCount = 0;

  for (const { assistantId, patch } of patches) {
    const patchId = typeof patch?.id === 'string' ? patch.id : '(missing-id)';
    const skillId = typeof patch?.skillId === 'string' ? patch.skillId : '(missing-skill-id)';
    const proposalPath = typeof patch?.artifactPaths?.proposalPath === 'string' ? patch.artifactPaths.proposalPath : null;
    const diffPath = typeof patch?.artifactPaths?.diffPath === 'string' ? patch.artifactPaths.diffPath : null;

    console.log('');
    console.log(`Assistant: ${assistantId}`);
    console.log(`Skill: ${skillId}`);
    console.log(`Patch: ${patchId}`);
    console.log(`Status: ${typeof patch?.status === 'string' ? patch.status : '(unknown)'}`);
    console.log(`Changes: ${Array.isArray(patch?.proposedChanges) ? patch.proposedChanges.length : 0}`);
    console.log(`Proposal path: ${proposalPath ?? '(none)'}`);

    if (!proposalPath) {
      console.log('- missing artifactPaths.proposalPath in state');
      invalidCount += 1;
      continue;
    }

    checkedCount += 1;
    const absoluteProposalPath = path.join(effectiveWorkspaceRoot, proposalPath.replace(/\//g, path.sep));
    const proposalResult = await readJson(absoluteProposalPath);
    const proposalIssue =
      proposalResult.error === 'missing'
        ? `missing proposal.json at ${absoluteProposalPath}`
        : typeof proposalResult.error === 'string'
          ? `proposal.json ${proposalResult.error}`
          : validatePatchProposal(proposalResult.value);

    let diffIssue = null;
    if (!proposalIssue && diffPath) {
       const absoluteDiffPath = path.join(effectiveWorkspaceRoot, diffPath.replace(/\//g, path.sep));
       const diffResult = await statSafe(absoluteDiffPath);
       if (!diffResult) {
          diffIssue = `missing diff.json at ${absoluteDiffPath}`;
       }
    }

    if (proposalIssue || diffIssue) {
      invalidCount += 1;
      console.log(`Proposal valid: ${proposalIssue ? 'false' : 'true'}`);
      if (proposalIssue) {
        console.log(`- ${proposalIssue}`);
      }
      if (diffIssue) {
        console.log(`- ${diffIssue}`);
      }
      continue;
    }

    console.log(`Proposal valid: true`);
  }

  console.log('');
  console.log(`Browser skill patches checked: ${checkedCount}`);
  console.log(`Patches with invalid or missing artifacts: ${invalidCount}`);

  if (invalidCount > 0) {
    process.exitCode = 1;
    return;
  }

  console.log('Browser skill patches are present and structurally valid.');
};

main().catch((error) => {
  process.stderr.write(
    `check-browser-skill-patches failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
