import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const viteEntry = path.resolve(repoRoot, 'node_modules/vite/bin/vite.js');
const relayEntry = path.resolve(repoRoot, 'server/normalize-intent-relay.mjs');
const defaultRelayPort = '8787';
const readinessTimeoutMs = 30_000;
const pollIntervalMs = 500;

let shuttingDown = false;
let exitCode = 0;
const managedChildren = new Set();

const log = (prefix, message) => {
  process.stdout.write(`[${prefix}] ${message}\n`);
};

const logError = (prefix, message) => {
  process.stderr.write(`[${prefix}] ${message}\n`);
};

const stripAnsi = (value) => value.replace(/\u001b\[[0-9;]*m/g, '');

const readEnvFile = (filename) => {
  const filepath = path.resolve(repoRoot, filename);
  if (!fs.existsSync(filepath)) {
    return {};
  }

  const lines = fs.readFileSync(filepath, 'utf8').split(/\r?\n/);
  const values = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const separatorIndex = line.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      values[key] = value;
    }
  }

  return values;
};

const mergeEnv = (...sources) => Object.assign({}, ...sources);

const withoutElectronRunAsNode = (env) => {
  const next = { ...env };
  delete next.ELECTRON_RUN_AS_NODE;
  return next;
};

const normalizeUrl = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return '';
  }

  try {
    return new URL(trimmed).toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
};

const getRelayPort = (env) => {
  const raw = String(env.NORMALIZER_PORT || '').trim();
  if (!raw) {
    return defaultRelayPort;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 65535) {
    return defaultRelayPort;
  }

  return String(Math.round(parsed));
};

const isLocalRelayUrl = (value, relayPort) => {
  const normalized = normalizeUrl(value);
  if (!normalized) {
    return false;
  }

  try {
    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return (hostname === '127.0.0.1' || hostname === 'localhost') && port === relayPort;
  } catch {
    return false;
  }
};

const prefixStream = (stream, prefix, writer, onLine) => {
  if (!stream) {
    return;
  }

  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.replace(/\r/g, '');
      if (trimmed) {
        onLine?.(stripAnsi(trimmed));
        writer(prefix, trimmed);
      }
    }
  });
  stream.on('end', () => {
    const trimmed = buffer.replace(/\r/g, '').trim();
    if (trimmed) {
      onLine?.(stripAnsi(trimmed));
      writer(prefix, trimmed);
    }
  });
};

const spawnManaged = (label, args, env, options = {}) => {
  const child = spawn(process.execPath, args, {
    cwd: repoRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: false,
  });

  managedChildren.add(child);

  prefixStream(child.stdout, label, log, options.onStdoutLine);
  prefixStream(child.stderr, label, logError, options.onStderrLine);

  child.once('error', (error) => {
    logError(label, `failed to start: ${error.message}`);
  });

  child.once('exit', (code, signal) => {
    managedChildren.delete(child);
    if (!shuttingDown) {
      const reason = signal ? `signal ${signal}` : `code ${code ?? 0}`;
      logError(label, `exited unexpectedly (${reason})`);
      exitCode = typeof code === 'number' && code !== 0 ? code : 1;
      void shutdownAndExit(exitCode);
    }
  });

  return child;
};

const waitForHttp = async (url, check, timeoutMs, label) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not ready yet';

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Connection: 'close',
        },
      });
      const body = await response.text();
      const status = { code: response.status, body };
      if (check(status)) {
        return status;
      }
      lastError = `unexpected status ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(`${label} readiness check timed out: ${lastError}`);
};

const killChildTree = (child) =>
  new Promise((resolve) => {
    if (!child || child.killed || child.exitCode !== null) {
      resolve();
      return;
    }

    const finish = () => resolve();
    child.once('exit', finish);

    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      killer.once('error', () => {
        try {
          child.kill('SIGTERM');
        } catch {}
      });
      killer.once('exit', () => {
        setTimeout(() => {
          if (child.exitCode === null) {
            try {
              child.kill('SIGKILL');
            } catch {}
          }
        }, 500);
      });
      return;
    }

    try {
      child.kill('SIGTERM');
    } catch {}

    setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {}
      }
    }, 1000);
  });

const shutdownAndExit = async (code = 0) => {
  if (shuttingDown) {
    process.exit(code);
    return;
  }

  shuttingDown = true;

  const children = Array.from(managedChildren);
  await Promise.all(children.map((child) => killChildTree(child)));
  process.exit(code);
};

process.once('SIGINT', () => {
  void shutdownAndExit(exitCode);
});

process.once('SIGTERM', () => {
  void shutdownAndExit(exitCode);
});

const waitForViteReady = (env) =>
  new Promise((resolve, reject) => {
    const deadline = setTimeout(() => {
      reject(new Error('vite readiness check timed out while waiting for the dev server URL'));
    }, readinessTimeoutMs);

    const handleLine = (line) => {
      const match = line.match(/\bLocal:\s+(https?:\/\/\S+)/);
      if (!match) {
        return;
      }

      clearTimeout(deadline);
      resolve(match[1]);
    };

    const child = spawnManaged('vite', [viteEntry], env, {
      onStdoutLine: handleLine,
      onStderrLine: handleLine,
    });

    child.once('error', (error) => {
      clearTimeout(deadline);
      reject(error);
    });
  });

const relayFileEnv = readEnvFile('.env.relay');
const desktopFileEnv = readEnvFile('.env.desktop');
const relayEnv = mergeEnv(relayFileEnv, process.env);
const appEnv = mergeEnv(desktopFileEnv, process.env);

const relayPort = getRelayPort(relayEnv);
const localRelayUrl = `http://127.0.0.1:${relayPort}`;
const relayHasProviderConfig = Boolean(
  String(relayEnv.OPENAI_API_KEY || '').trim() && String(relayEnv.OPENAI_MODEL || '').trim(),
);

const requestedBaseUrl = normalizeUrl(appEnv.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL);
const shouldManageLocalRelay = !requestedBaseUrl
  ? relayHasProviderConfig
  : isLocalRelayUrl(requestedBaseUrl, relayPort);

let effectiveBaseUrl = requestedBaseUrl;
let relayChild = null;

if (shouldManageLocalRelay) {
  if (!effectiveBaseUrl) {
    effectiveBaseUrl = localRelayUrl;
  }

  log(
    'relay',
    relayHasProviderConfig
      ? `starting local relay on ${localRelayUrl}`
      : `starting local relay on ${localRelayUrl} without provider config`,
  );

  relayChild = spawnManaged('relay', [relayEntry], relayEnv);

  const relayStatus = await waitForHttp(
    `${localRelayUrl}/health`,
    ({ code, body }) => {
      if (relayHasProviderConfig) {
        return code === 200 && body.includes('"status":"ready"');
      }
      return code === 503 && body.includes('"reason":"not-configured"');
    },
    readinessTimeoutMs,
    'relay',
  );

  log(
    'relay',
    relayHasProviderConfig
      ? `ready on ${localRelayUrl}`
      : `running in not-configured mode on ${localRelayUrl}`,
  );
  if (relayStatus.code !== 200) {
    log('relay', 'desktop normalizer will stay disabled until provider env is set');
  }
} else if (requestedBaseUrl) {
  log('relay', `using external relay URL ${requestedBaseUrl}; skipping local relay`);
} else {
  log('relay', 'no local relay config found; skipping relay');
}

const viteEnv = withoutElectronRunAsNode({
  ...appEnv,
  FORGE_DESKTOP_PREVIEW: 'electron',
});

if (effectiveBaseUrl) {
  viteEnv.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL = effectiveBaseUrl;
}

log('vite', 'starting Vite dev server and Electron dev runtime');
if (process.env.ELECTRON_RUN_AS_NODE) {
  log('electron', 'clearing inherited ELECTRON_RUN_AS_NODE for Electron browser-process startup');
}
log('electron', 'launch is managed by vite-plugin-electron once Vite is ready');

const viteUrl = await waitForViteReady(viteEnv);

log('vite', `ready at ${viteUrl}`);
log('app', 'development stack is up; press Ctrl+C to stop everything');

await new Promise(() => {});
