import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const viteEntry = path.resolve(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const vitePort = 41731;
const viteUrl = `http://127.0.0.1:${vitePort}`;
const supportedPrompt = 'beginner-friendly YouTube tutorial for training ai models';
const unsupportedPrompt = 'open my downloads folder';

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
  const attempts = ['msedge', 'chrome'];

  for (const channel of attempts) {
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

  throw new Error('Could not launch a Chromium-based browser. Install Edge or Chrome to run smoke checks.');
};

const buildAcceptedOutcome = () => ({
  status: 'accepted',
  provider: 'openai',
  model: 'gpt-5-mini',
  reason: null,
  task: {
    kind: 'browser_task',
    shouldUseBrowser: true,
    site: 'youtube',
    goal: 'open_best_result',
    query: 'beginner tutorial training AI models',
    audience: 'beginner',
    intentTags: ['beginner', 'tutorial', 'training ai'],
    needsClarification: false,
    clarificationReason: null,
    confidence: 0.9,
  },
});

const injectSmokeBridge = async (context, outcomes) => {
  await context.addInitScript(({ seededOutcomes }) => {
    const queue = Array.isArray(seededOutcomes) ? seededOutcomes.map((item) => structuredClone(item)) : [];
    const smokeState = {
      calls: [],
      outcomes: queue,
    };

    globalThis.__normalizerSmoke = smokeState;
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
        loadSnapshot: async () => null,
        saveSnapshot: async () => undefined,
        importFiles: async () => [],
        importFolder: async () => [],
        prepareSource: async () => ({
          prepStatus: 'Prepared',
          chunkCount: 1,
          lastPreparedAt: new Date().toISOString(),
        }),
        readPreparedSource: async (_workspace, sourceId) => ({
          sourceId,
          chunks: ['Smoke source chunk for retrieval fallback tests.'],
        }),
        normalizeBrowserIntent: async (prompt) => {
          smokeState.calls.push(prompt);
          const nextOutcome = smokeState.outcomes.length
            ? smokeState.outcomes.shift()
            : {
                status: 'disabled',
                provider: null,
                model: null,
                reason: 'not-configured',
              };
          return structuredClone(nextOutcome);
        },
        executeAction: async () => ({
          success: false,
          error: 'executeAction is not used by normalizer regression smokes.',
        }),
      },
    };
  }, { seededOutcomes: outcomes });
};

const runRendererScenario = async (browser, prompt, outcomes) => {
  const context = await browser.newContext();

  try {
    await injectSmokeBridge(context, outcomes);
    const page = await context.newPage();
    await page.goto(viteUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    return await page.evaluate(async ({ scenarioPrompt }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');

      const nowIso = new Date().toISOString();
      useForgeStore.getState().completeOnboarding();
      const assistantId = useForgeStore.getState().createAssistant('Smoke Assistant');
      useForgeStore.getState().updateAssistantIdentity(assistantId, {
        purpose: 'Protect the current normalizer/runtime seam.',
      });

      useForgeStore.getState().importWorkspaceSources([
        {
          id: 'smoke-source',
          displayName: 'smoke-source.md',
          kind: 'file',
          category: 'Text document',
          originalPath: 'smoke-source.md',
          storedPath: 'C:/tmp/smoke-source.md',
          importMode: 'Imported',
          importedAt: nowIso,
          modifiedAt: nowIso,
          sizeBytes: 64,
          itemCount: 1,
          status: 'Ready',
          prepStatus: 'Prepared',
          chunkCount: 1,
          lastPreparedAt: nowIso,
          errorReason: null,
        },
      ]);
      useForgeStore.getState().attachWorkspaceSource(assistantId, 'smoke-source');
      useForgeStore.getState().runValidation(assistantId);
      useForgeStore.getState().activateAssistant(assistantId);
      useForgeStore.getState().updateSettings({ privacyMode: 'Connected later' });
      useForgeStore.setState({ lastBrowserIntentNormalizationOutcome: null });
      useForgeStore.getState().appendRunMessage(assistantId, scenarioPrompt);

      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const deadline = Date.now() + 5000;

      while (Date.now() < deadline) {
        const state = useForgeStore.getState();
        const assistant = state.assistants.find((item) => item.id === assistantId);
        const conversation = assistant?.runtime?.conversation ?? [];
        const lastAssistantMessage = [...conversation].reverse().find((message) => message.role === 'assistant');

        if (lastAssistantMessage && !lastAssistantMessage.isLoading) {
          return {
            outcome: state.lastBrowserIntentNormalizationOutcome,
            normalizerCalls: [...(globalThis.__normalizerSmoke?.calls ?? [])],
            conversation: conversation.map((message) => ({
              role: message.role,
              content: message.content,
              isLoading: Boolean(message.isLoading),
              actionType: message.action?.type ?? null,
              actionStatus: message.action?.status ?? null,
              actionPayload: message.action?.payload ?? null,
            })),
          };
        }

        await sleep(100);
      }

      throw new Error('Renderer smoke scenario timed out before conversation settled.');
    }, { scenarioPrompt: prompt });
  } finally {
    await context.close();
  }
};

const runDeadRelaySmoke = async () => {
  const normalizerModuleUrl = pathToFileURL(path.resolve(repoRoot, 'electron', 'browser-intent-normalizer.ts')).href;
  const previousBaseUrl = process.env.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL;
  const previousTimeout = process.env.FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS;

  try {
    process.env.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL = 'http://127.0.0.1:9999';
    process.env.FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS = '1000';

    const { normalizeBrowserIntent } = await import(normalizerModuleUrl);
    return await normalizeBrowserIntent(supportedPrompt);
  } finally {
    if (previousBaseUrl === undefined) {
      delete process.env.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL;
    } else {
      process.env.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL = previousBaseUrl;
    }

    if (previousTimeout === undefined) {
      delete process.env.FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS;
    } else {
      process.env.FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS = previousTimeout;
    }
  }
};

const getLastAssistantMessage = (conversation) => [...conversation].reverse().find((message) => message.role === 'assistant') ?? null;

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

    const supportedResult = await runRendererScenario(browser, supportedPrompt, [buildAcceptedOutcome()]);
    const supportedMessage = getLastAssistantMessage(supportedResult.conversation);
    assert.equal(supportedResult.outcome?.status, 'accepted');
    assert.deepEqual(supportedResult.normalizerCalls, [supportedPrompt]);
    assert.equal(supportedMessage?.actionType, 'browser-go-to-url');
    assert.ok(supportedMessage?.actionPayload?._operatorTaskId, 'supported prompt should create an operator task id');
    log('PASS supported-browser-prompt');

    const unsupportedResult = await runRendererScenario(browser, unsupportedPrompt, [buildAcceptedOutcome()]);
    const unsupportedMessage = getLastAssistantMessage(unsupportedResult.conversation);
    assert.equal(unsupportedResult.outcome, null);
    assert.deepEqual(unsupportedResult.normalizerCalls, []);
    assert.equal(unsupportedMessage?.actionType, null);
    assert.match(String(unsupportedMessage?.content ?? ''), /not available yet/i);
    log('PASS unsupported-local-prompt');

    const deadRelayOutcome = await runDeadRelaySmoke();
    assert.equal(deadRelayOutcome.status, 'error');
    assert.equal(deadRelayOutcome.reason, 'backend-unavailable');
    log('PASS dead-relay-fallback');

    log('All normalizer regression smokes passed.');
  } finally {
    if (browser) {
      await browser.close();
    }
    await killChildTree(vite);
  }
};

main().catch((error) => {
  process.stderr.write(`normalizer regression smokes failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
