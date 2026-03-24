import { readFile, readdir, stat } from 'node:fs/promises';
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

const validateEvidenceBundle = (bundle) => {
  if (!bundle || typeof bundle !== 'object') {
    return 'evidence.json is not an object';
  }

  if (typeof bundle.runId !== 'string' || bundle.runId.trim().length === 0) {
    return 'evidence.json is missing runId';
  }

  return null;
};

const validateSummary = (summary) => {
  if (!summary || typeof summary !== 'object') {
    return 'summary.json is not an object';
  }

  if (typeof summary.outcomeLabel !== 'string' || summary.outcomeLabel.trim().length === 0) {
    return 'summary.json is missing outcomeLabel';
  }

  if (typeof summary.outcomeStatus !== 'string' || summary.outcomeStatus.trim().length === 0) {
    return 'summary.json is missing outcomeStatus';
  }

  return null;
};

const describeRun = async (runsDir, entry) => {
  const runDirPath = path.join(runsDir, entry.name);
  const evidencePath = path.join(runDirPath, 'evidence.json');
  const summaryPath = path.join(runDirPath, 'summary.json');

  const [runStats, evidenceResult, summaryResult] = await Promise.all([
    stat(runDirPath),
    readJson(evidencePath),
    readJson(summaryPath),
  ]);

  const issues = [];
  if (evidenceResult.error === 'missing') {
    issues.push('missing evidence.json');
  } else if (typeof evidenceResult.error === 'string') {
    issues.push(`evidence.json ${evidenceResult.error}`);
  } else {
    const evidenceShapeIssue = validateEvidenceBundle(evidenceResult.value);
    if (evidenceShapeIssue) {
      issues.push(evidenceShapeIssue);
    }
  }

  if (summaryResult.error === 'missing') {
    issues.push('missing summary.json');
  } else if (typeof summaryResult.error === 'string') {
    issues.push(`summary.json ${summaryResult.error}`);
  } else {
    const summaryShapeIssue = validateSummary(summaryResult.value);
    if (summaryShapeIssue) {
      issues.push(summaryShapeIssue);
    }
  }

  return {
    runId: entry.name,
    runDirPath,
    lastModifiedAt: runStats.mtime.toISOString(),
    outcomeStatus:
      summaryResult.value && typeof summaryResult.value.outcomeStatus === 'string'
        ? summaryResult.value.outcomeStatus
        : null,
    outcomeLabel:
      summaryResult.value && typeof summaryResult.value.outcomeLabel === 'string'
        ? summaryResult.value.outcomeLabel
        : null,
    issues,
  };
};

const main = async () => {
  const requestedWorkspaceRoot = path.resolve(parseWorkspaceArg(process.argv.slice(2)));
  const workspaceMetadataPath = path.join(requestedWorkspaceRoot, '.forge', 'workspace.json');
  const workspaceMetadataResult = await readJson(workspaceMetadataPath);
  const workspaceMetadata = workspaceMetadataResult.error ? null : workspaceMetadataResult.value;
  const effectiveWorkspaceRoot =
    workspaceMetadata && typeof workspaceMetadata.path === 'string' && workspaceMetadata.path.trim().length > 0
      ? path.resolve(workspaceMetadata.path)
      : requestedWorkspaceRoot;
  const runsDir = path.join(effectiveWorkspaceRoot, '.forge', 'browser-runs');

  console.log(`Requested workspace root: ${requestedWorkspaceRoot}`);
  console.log(`Resolved workspace metadata path: ${workspaceMetadataPath}`);
  console.log(`Effective workspace root: ${effectiveWorkspaceRoot}`);
  console.log(`Resolved browser-runs path: ${runsDir}`);

  const requestedWorkspaceStats = await statSafe(requestedWorkspaceRoot);
  if (!requestedWorkspaceStats || !requestedWorkspaceStats.isDirectory()) {
    console.log('Workspace root does not exist or is not a directory.');
    process.exitCode = 1;
    return;
  }

  const runsDirStats = await statSafe(runsDir);
  if (!runsDirStats || !runsDirStats.isDirectory()) {
    console.log('The resolved .forge/browser-runs directory does not exist.');
    process.exitCode = 1;
    return;
  }

  const entries = await readdir(runsDir, { withFileTypes: true });
  const runDirs = entries.filter((entry) => entry.isDirectory());

  console.log(`Run folders found: ${runDirs.length}`);

  if (!runDirs.length) {
    console.log('No browser run folders were found under the resolved workspace.');
    process.exitCode = 1;
    return;
  }

  const describedRuns = await Promise.all(runDirs.map((entry) => describeRun(runsDir, entry)));
  describedRuns.sort((left, right) => right.lastModifiedAt.localeCompare(left.lastModifiedAt));

  const validRuns = describedRuns.filter((run) => run.issues.length === 0);
  const invalidRuns = describedRuns.filter((run) => run.issues.length > 0);

  console.log(`Valid evidence bundles: ${validRuns.length}`);
  console.log(`Missing or invalid bundles: ${invalidRuns.length}`);

  const recentRuns = describedRuns.slice(0, 5);
  console.log('Recent run ids:');
  for (const run of recentRuns) {
    const status = run.outcomeStatus || 'unknown';
    console.log(`- ${run.runId} (${status})`);
  }

  if (invalidRuns.length > 0) {
    console.log('');
    console.log('Invalid or missing browser run evidence:');
    for (const run of invalidRuns) {
      console.log(`- ${run.runId}`);
      for (const issue of run.issues) {
        console.log(`  ${issue}`);
      }
    }
    process.exitCode = 1;
    return;
  }

  console.log('');
  console.log('All browser run evidence bundles are present and structurally valid.');
};

main().catch((error) => {
  process.stderr.write(
    `check-browser-run-evidence failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
