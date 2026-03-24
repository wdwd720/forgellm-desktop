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

const validateHealthReport = (report) => {
  if (!report || typeof report !== 'object') {
    return 'health report is not an object';
  }

  if (report.schemaVersion !== 'v1') {
    return 'health report is missing schemaVersion=v1';
  }

  if (typeof report.skillId !== 'string' || report.skillId.trim().length === 0) {
    return 'health report is missing skillId';
  }

  if (typeof report.status !== 'string' || report.status.trim().length === 0) {
    return 'health report is missing status';
  }

  if (typeof report.trialCount !== 'number' || !Number.isFinite(report.trialCount)) {
    return 'health report is missing trialCount';
  }

  if (typeof report.passCount !== 'number' || !Number.isFinite(report.passCount)) {
    return 'health report is missing passCount';
  }

  if (
    !report.reportPaths ||
    typeof report.reportPaths.latestPath !== 'string' ||
    typeof report.reportPaths.historyPath !== 'string'
  ) {
    return 'health report is missing reportPaths.latestPath/historyPath';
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

  const compiledSkills = assistants.flatMap((assistant) => {
    const assistantId = typeof assistant?.id === 'string' ? assistant.id : '(unknown-assistant)';
    const browserSkills = Array.isArray(assistant?.projectData?.browserSkills) ? assistant.projectData.browserSkills : [];
    return browserSkills.map((skill) => ({
      assistantId,
      skill,
    }));
  });

  console.log(`Compiled browser skills found: ${compiledSkills.length}`);

  if (!compiledSkills.length) {
    console.log('No compiled browser skills are persisted under the resolved workspace.');
    process.exitCode = 1;
    return;
  }

  let invalidCount = 0;
  let checkedCount = 0;

  for (const { assistantId, skill } of compiledSkills) {
    const skillId = typeof skill?.id === 'string' ? skill.id : '(missing-id)';
    const health = skill?.health && typeof skill.health === 'object' ? skill.health : null;
    const latestHealthReportPath =
      typeof health?.latestHealthReportPath === 'string' && health.latestHealthReportPath.trim().length > 0
        ? health.latestHealthReportPath.trim()
        : null;

    console.log('');
    console.log(`Assistant: ${assistantId}`);
    console.log(`Skill: ${skillId}`);
    console.log(`Status: ${typeof skill?.status === 'string' ? skill.status : '(unknown)'}`);
    console.log(`Health: ${typeof health?.effectiveStatus === 'string' ? health.effectiveStatus : 'unknown'}`);
    console.log(
      `Pass rate: ${
        typeof health?.passRate === 'number' && Number.isFinite(health.passRate)
          ? `${Math.round(health.passRate * 100)}%`
          : 'not checked'
      }`,
    );
    console.log(
      `Dominant failure: ${typeof health?.dominantFailureCategory === 'string' ? health.dominantFailureCategory : 'none'}`,
    );
    console.log(`Latest report path: ${latestHealthReportPath ?? '(none)'}`);

    if (!latestHealthReportPath) {
      continue;
    }

    checkedCount += 1;
    const absoluteLatestPath = path.join(effectiveWorkspaceRoot, latestHealthReportPath.replace(/\//g, path.sep));
    const latestResult = await readJson(absoluteLatestPath);
    const latestIssue =
      latestResult.error === 'missing'
        ? 'missing latest.json'
        : typeof latestResult.error === 'string'
          ? `latest.json ${latestResult.error}`
          : validateHealthReport(latestResult.value);

    let historyIssue = null;
    let historyPath = null;

    if (!latestIssue) {
      historyPath =
        typeof latestResult.value?.reportPaths?.historyPath === 'string'
          ? latestResult.value.reportPaths.historyPath
          : null;
      if (!historyPath) {
        historyIssue = 'latest.json is missing reportPaths.historyPath';
      } else {
        const absoluteHistoryPath = path.join(effectiveWorkspaceRoot, historyPath.replace(/\//g, path.sep));
        const historyResult = await readJson(absoluteHistoryPath);
        historyIssue =
          historyResult.error === 'missing'
            ? 'missing history report'
            : typeof historyResult.error === 'string'
              ? `history report ${historyResult.error}`
              : validateHealthReport(historyResult.value);
      }
    }

    if (latestIssue || historyIssue) {
      invalidCount += 1;
      console.log(`Latest report valid: ${latestIssue ? 'false' : 'true'}`);
      console.log(`History report valid: ${historyIssue ? 'false' : 'true'}`);
      if (latestIssue) {
        console.log(`- ${latestIssue}`);
      }
      if (historyIssue) {
        console.log(`- ${historyIssue}`);
      }
      continue;
    }

    console.log(`Latest report valid: true`);
    console.log(`History report valid: true`);
    console.log(`History path: ${historyPath}`);
  }

  console.log('');
  console.log(`Skills with persisted health reports checked: ${checkedCount}`);
  console.log(`Skills with invalid or missing health reports: ${invalidCount}`);

  if (invalidCount > 0) {
    process.exitCode = 1;
    return;
  }

  console.log('Browser skill health reports are present and structurally valid.');
};

main().catch((error) => {
  process.stderr.write(
    `check-browser-skill-health failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
