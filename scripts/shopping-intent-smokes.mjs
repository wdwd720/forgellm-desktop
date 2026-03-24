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
const vitePort = 41738;
const viteUrl = `http://127.0.0.1:${vitePort}`;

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

const runCompilerSmoke = async (browser) => {
  const context = await browser.newContext();

  try {
    const page = await context.newPage();
    await page.goto(viteUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    return await page.evaluate(async () => {
      const { compileShoppingIntent } = await import('/src/lib/shopping-compiler.ts');
      const { rankShoppingCandidates } = await import('/src/lib/shopping-scorer.ts');

      const tests = {
        clean: compileShoppingIntent('buy a toothpaste off amazon'),
        ambiguous: compileShoppingIntent('buy a bike off amazon'),
        compatibility: compileShoppingIntent('buy brakes for my ebike'),
        constrained: compileShoppingIntent('open amazon, find me Tektro E10.11 brake pads under 40 dollars, and stop before checkout'),
        
        // Debugging the failure case
        debugScorer: (() => {
          const prompt = 'open amazon, find me Tektro E10.11 brake pads under 40 dollars, compare a few options, and buy it';
          const intent = compileShoppingIntent(prompt);
          const candidates = [
            {
              title: 'Tektro E10.11 organic brake pads pair',
              priceUsd: 24.99,
              subtitle: 'Tektro E10.11 organic brake pads pair $24.99 Prime delivery',
              url: 'https://www.amazon.com/dp/SMOKE123'
            }
          ];
          const ranked = rankShoppingCandidates(intent, candidates);
          return { intent, ranked };
        })()
      };

      return tests;
    });
  } finally {
    await context.close();
  }
};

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

    const results = await runCompilerSmoke(browser);

    const fs = await import('node:fs');
    fs.writeFileSync(path.resolve(repoRoot, 'smokes-debug.json'), JSON.stringify(results, null, 2));

    log('Saved smokes-debug.json');

    // Assert Clean
    assert.equal(results.clean.itemQuery, 'toothpaste');
    assert.equal(results.clean.domainTarget, 'amazon.com');
    assert.equal(results.clean.intendedSideEffect, 'buy');
    assert.equal(results.clean.clarificationNeeded, false);
    log('PASS clean-prompt');

    // Assert Ambiguous
    assert.equal(results.ambiguous.itemQuery, 'bike');
    assert.equal(results.ambiguous.clarificationNeeded, false);
    assert.equal(results.ambiguous.itemCategoryHint, 'bicycles');
    log('PASS ambiguous-prompt');

    // Assert Compatibility
    assert.equal(results.compatibility.clarificationNeeded, false);
    assert.equal(results.compatibility.itemQuery, 'brakes for my ebike');
    log('PASS compatibility-prompt');

    // Assert Constrained
    assert.equal(results.constrained.itemQuery, 'amazon Tektro E10 11 brake pads dollars');
    const priceConstraint = results.constrained.hardConstraints.find(c => c.kind === 'max_price');
    assert.ok(priceConstraint);
    assert.equal(priceConstraint.normalizedValue, 40);
    assert.equal(results.constrained.stopBoundary, 'before_checkout');
    log('PASS constrained-prompt');

    log('All shopping intent compilation smokes passed.');
  } finally {
    if (browser) {
      await browser.close();
    }
    await killChildTree(vite);
  }
};

main().catch((error) => {
  process.stderr.write(`shopping-intent-smokes failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
