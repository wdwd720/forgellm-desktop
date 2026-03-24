# OpenAI Normalizer Setup

This normalizer path is intentionally narrow:

- desktop app -> Electron main -> relay -> OpenAI Responses API
- OpenAI is translator-only
- the existing deterministic browser operator remains the executor

The relay is the only place that reads `OPENAI_API_KEY` and `OPENAI_MODEL`.

## One-command local desktop dev

From repo root:

```powershell
npm run forge
```

`npm run dev:all` is the same launcher.

What it does:

- starts the Vite dev server in Electron mode
- starts the local relay when the launcher should manage a local relay
- reads `.env.desktop` and `.env.relay` automatically when those files exist
- injects `FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL=http://127.0.0.1:<port>` for the dev process when it starts a local relay and no desktop relay URL is already set
- waits for readiness before reporting success
- lets `vite-plugin-electron` launch Electron in the same dev flow
- stops managed child processes when you press `Ctrl+C`

Relay behavior:

- if `FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL` points to an external relay, the launcher skips the local relay
- if `.env.desktop` or shell env points to the local relay URL, the launcher starts the local relay
- if local relay provider env is missing, the launcher can still start the local relay in `not-configured` mode so desktop status stays honest
- if no relay URL and no relay provider env are present, the launcher skips the relay and desktop runs without the normalizer

## Relay env

Create a local relay env file from `.env.relay.example` or set these variables directly:

```powershell
$env:OPENAI_API_KEY="your-openai-key"
$env:OPENAI_MODEL="gpt-5-mini"
$env:NORMALIZER_PORT="8787"
$env:NORMALIZER_TIMEOUT_MS="4000"
```

Start the relay:

```powershell
npm run relay:dev
```

## Desktop env

Create a local desktop env file from `.env.desktop.example` or set these variables before starting Electron:

```powershell
$env:FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL="http://127.0.0.1:8787"
$env:FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS="4000"
npm run dev:electron
```

## Manual fallback workflow

Separate processes still work:

```powershell
npm run dev
npm run relay:dev
npx electron .
```

Windows note:

- the old `scripts/dev-electron.mjs` used `spawn('npx.cmd', ...)`, which throws `spawn EINVAL` on Windows in this repo
- the launcher now runs the Node entrypoints directly instead of spawning `npx.cmd`

## Health check

The relay exposes `GET /health`.

Configured relay:

```powershell
Invoke-WebRequest http://127.0.0.1:8787/health | Select-Object -ExpandProperty Content
```

Expected response:

```json
{"status":"ready","provider":"openai","model":"gpt-5-mini","reason":null}
```

Unconfigured relay:

```json
{"status":"disabled","provider":null,"model":null,"reason":"not-configured"}
```

`/health` only reports relay configuration readiness. It does not validate that the configured OpenAI key is good by making a live normalization request.

## Healthy normalization example

With the relay running, Electron env configured, and Run privacy mode set to `Connected later`, try:

```text
find a good beginner video on training ai models
```

Expected behavior:

- the normalizer is attempted only after deterministic browser routing does not already match
- the relay returns a strict normalized browser task
- the store maps that task into the existing YouTube operator path
- the Run page shows `Normalizer: ready`

## Failure-path example

Set a bad desktop base URL:

```powershell
$env:FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL="http://127.0.0.1:9999"
npm run dev:electron
```

Then use the same high-level browser-worthy prompt.

Expected behavior:

- the app does not crash
- the normalizer call fails safely
- the store falls back to the existing deterministic non-LLM path
- the Run page shows `Normalizer: backend unavailable`

## Preview warning

Browser preview mode is not a valid way to verify the live normalizer path.

In preview:

- `workspaceEnvironment.normalizeBrowserIntent(...)` always returns `disabled/not-configured`
- no Electron bridge is involved
- no relay call is made

Use real Electron runtime for verification.
