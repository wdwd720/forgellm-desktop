import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

// This is a specialized test harness for Proof-Carrying Execution (PCE) v0.
// It verifies that browser runs generate correct verifier results and evidence bundles.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const viteEntry = path.resolve(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const vitePort = 41739;
const viteUrl = `http://127.0.0.1:${vitePort}`;
const taskPrompt = 'open amazon, find me Tektro E10.11 brake pads under 40 dollars, compare a few options, and buy it';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const log = (message) => {
  process.stdout.write(`${message}\n`);
};

const waitForHttp = async (url, timeoutMs, label) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not ready';

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { headers: { Connection: 'close' } });
      if (response.ok) return;
      lastError = `status ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await wait(250);
  }
  throw new Error(`${label} did not become ready: ${lastError}`);
};

const killChildTree = (child) =>
  new Promise((resolve) => {
    if (!child || child.exitCode !== null) {
      resolve(); return;
    }
    let settled = false;
    const finish = () => { if (!settled) { settled = true; resolve(); } };
    child.once('exit', finish);
    try { child.kill('SIGTERM'); } catch {}
    setTimeout(finish, 1000);
  });

const launchSmokeBrowser = async () => {
  for (const channel of ['msedge', 'chrome']) {
    try {
      const browser = await chromium.launch({ channel, headless: true });
      return { browser, channel };
    } catch (error) {}
  }
  throw new Error('Could not launch a Chromium-based browser.');
};

const runPCEVerificationScenario = async (page) =>
  page.evaluate(async ({ prompt }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    
    // Minimal mock for workspaceEnvironment to track evidence bundle writes
    globalThis.__pceEvidenceBundles = [];
    const originalWorkspaceEnv = await import('/src/app/environment/workspace.ts');
    const originalWrite = originalWorkspaceEnv.workspaceEnvironment.writeBrowserRunEvidenceBundle;
    originalWorkspaceEnv.workspaceEnvironment.writeBrowserRunEvidenceBundle = async (workspace, bundle) => {
      globalThis.__pceEvidenceBundles.push(bundle);
      return originalWrite(workspace, bundle);
    };

    useForgeStore.getState().completeOnboarding();
    const assistantId = useForgeStore.getState().createAssistant('PCE verification');
    useForgeStore.getState().activateAssistant(assistantId);

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) return value;
        await sleep(50);
      }
      throw new Error('PCE verification timed out');
    };

    const getLatestAction = () => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === assistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      return [...conversation].reverse().find((message) => message.action?.status === 'Requested');
    };

    useForgeStore.getState().appendRunMessage(assistantId, prompt);

    const createdRun = await waitFor(() => {
      const runs = Object.values(useForgeStore.getState().browserTaskRuns)
        .filter((run) => run.assistantId === assistantId)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      return runs[0] ?? null;
    }, 4000);

    const seenMessageIds = new Set();

    while (true) {
      const currentRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
      if (!currentRun) throw new Error('Run disappeared');

      if (currentRun.status === 'completed' || currentRun.status === 'blocked' || currentRun.status === 'failed') {
        return {
          runId: currentRun.id,
          status: currentRun.status,
          outcomeSummary: currentRun.outcomeSummary,
          verifierResults: currentRun.verifierResults,
          failureAttribution: currentRun.failureAttribution,
          evidenceBundlePath: currentRun.evidenceBundlePath,
          bundlesWritten: globalThis.__pceEvidenceBundles,
        };
      }

      let pendingMessage = await waitFor(() => {
        const latest = getLatestAction();
        return latest && !seenMessageIds.has(latest.id) ? latest : null;
      }, 5000);

      seenMessageIds.add(pendingMessage.id);
      
      // Override standard navigation to force a quick test finish
      if (pendingMessage.action?.type === 'browser-go-to-url') {
         // Auto approve everything to complete fast
         await useForgeStore.getState().resolveRunAction(assistantId, pendingMessage.id, true);
      } else {
         // Deny action to trigger failure state and generate bundle
         await useForgeStore.getState().resolveRunAction(assistantId, pendingMessage.id, false);
      }
    }
  }, { prompt: taskPrompt });

const main = async () => {
  let browser, vite;
  try {
    vite = spawn(process.execPath, [viteEntry, '--port', String(vitePort), '--strictPort'], {
      cwd: repoRoot,
      env: { ...process.env, NODE_ENV: 'development' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    
    await waitForHttp(viteUrl, 20000, 'Vite dev server');
    
    const launchResult = await launchSmokeBrowser();
    browser = launchResult.browser;
    
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(viteUrl);
    
    // Wait for app to be ready
    await page.getByText(/Get started/).waitFor({ state: 'visible', timeout: 15000 });
    
    const pceResult = await runPCEVerificationScenario(page);
    
    assert.equal(pceResult.status, 'blocked');
    assert.deepEqual(pceResult.bundlesWritten.length, 1);
    
    const bundle = pceResult.bundlesWritten[0];
    assert.equal(bundle.runId, pceResult.runId);
    assert.ok(bundle.verifierResults.length > 0, "Verifier results should be present in bundle");
    assert.ok(bundle.outcomeSummary != null, "Outcome summary should be present in bundle");
    assert.ok(pceResult.evidenceBundlePath.includes(pceResult.runId));

    log('PASS browser-agent-ci PCE validation');
    
    await context.close();
  } finally {
    if (browser) await browser.close();
    await killChildTree(vite);
  }
};

main().catch((error) => {
  process.stderr.write(`browser agent ci failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
