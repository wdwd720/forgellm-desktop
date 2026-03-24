# OpenAI Normalizer Safety Plan

## Current Architecture Truth

The live normalizer path is already narrow and correctly shaped:

- `src/app/store/forge-store.ts` routes Run prompts.
- The store only attempts browser intent normalization after deterministic browser routing fails and only when `settings.privacyMode === 'Connected later'` and `isLikelyHighLevelBrowserTaskPrompt(...)` returns true.
- `src/app/environment/workspace.ts` forwards normalization requests through the Electron bridge in desktop mode and returns `disabled/not-configured` in preview mode.
- `electron/main.ts` and `electron/preload.ts` only forward the request; they do not read provider secrets.
- `electron/browser-intent-normalizer.ts` is a desktop-side backend client. It only reads:
  - `FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL`
  - `FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS`
- `server/normalize-intent-relay.mjs` is the only place that reads:
  - `OPENAI_API_KEY`
  - `OPENAI_MODEL`
- Accepted normalized tasks still map into the existing deterministic browser operator only:
  - `youtube + search`
  - `youtube + open_best_result`
  - `google + search`

The OpenAI layer remains translator-only. The deterministic browser operator remains the executor. Approval authority remains unchanged.

## Files To Change

The smallest safe patch is limited to:

- `package.json`
- `server/normalize-intent-relay.mjs`
- `src/app/store/forge-store.ts`
- `src/pages/run.tsx`
- `docs/openai-normalizer-setup.md`
- `.env.relay.example`
- `.env.desktop.example`

No changes are required in:

- `electron/main.ts`
- `electron/preload.ts`
- `src/app/environment/workspace.ts`
- `src/lib/browser-intent.ts`
- extension files
- packaging/export flow
- lockfiles

## Minimal Changes Proposed

1. Relay operability
- Add `relay:dev` script in `package.json`.
- Add `GET /health` to `server/normalize-intent-relay.mjs`.
- Keep `POST /normalize-intent` contract unchanged.
- Make wrong-route and wrong-method responses machine-readable and stable.

2. Honest desktop status
- Add one small store field for the last-known normalization outcome.
- Update it only when normalization is actually attempted.
- Add one compact status badge/line in `src/pages/run.tsx`.
- Derive status only from existing settings and the last-known outcome.
- Do not add proactive probing, settings UI, or new IPC.

3. Setup docs
- Add `.env.relay.example`.
- Add `.env.desktop.example`.
- Add `docs/openai-normalizer-setup.md` with local run commands, health check, healthy path, failure path, and preview warning.

## Non-Goals

This patch must not:

- widen the supported normalized task schema
- let the LLM emit raw browser steps
- change approvals or execution ownership
- add auth, sessions, or SaaS platform behavior
- add preview-mode realism
- add OpenAI key handling to renderer, preload, Electron main, or extension code
- refactor the browser operator
- change unrelated runtime flows

## Risks

Main risks to avoid:

- breaking the existing `/normalize-intent` desktop compatibility contract
- showing a status more confident than the code actually knows
- persisting misleading normalizer state across unrelated flows
- expanding the patch beyond the narrow normalizer path

## Stop Conditions

Stop after this document and do not implement further if any of these become necessary:

- preload or IPC changes
- dependency or lockfile changes
- schema widening beyond the current tiny task set
- approval-flow changes
- browser-operator changes outside the normalizer status path
- unrelated routing or navigation changes

## Decision

**GO**

This feature can be completed as a small, low-risk patch under the stated constraints:

- no dependency upgrades
- no new major dependencies
- no lockfile churn
- no secret exposure
- no schema widening
- no executor or approval redesign
- small, local file touch set
