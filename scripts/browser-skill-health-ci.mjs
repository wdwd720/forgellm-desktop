import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const smokeScript = path.resolve(repoRoot, 'scripts', 'browser-task-run-smokes.mjs');

const log = (message) => {
  process.stdout.write(`${message}\n`);
};

const run = async () =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [smokeScript], {
      cwd: repoRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });

    child.once('exit', (code) => {
      if (code === 0) {
        resolve(undefined);
        return;
      }
      reject(new Error(`browser-task-run-smokes exited with code ${code ?? 'unknown'}`));
    });
    child.once('error', reject);
  });

try {
  log('Running browser skill health CI via browser task run smokes...');
  await run();
  log('Browser skill health CI passed.');
} catch (error) {
  process.stderr.write(
    `browser skill health CI failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
