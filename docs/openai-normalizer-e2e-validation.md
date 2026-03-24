# OpenAI Normalizer E2E Validation

Date: 2026-03-22

## Commands Used

- `npm run forge`
- `@' ... '@ | node -`

The inline Node harness used:

- `npm run forge` as the real stack entrypoint
- `playwright-core` `_electron.launch(...)` to open a second real Electron instance against the same dev-server URL for repeatable interaction and evidence capture
- tiny in-process HTTP stub servers on ephemeral localhost ports for accepted / rejected / malformed-response cases

## Environment Setup Used

Actual local environment state during validation:

- `OPENAI_API_KEY`: not set
- `OPENAI_MODEL`: not set
- `.env.relay`: not present
- `.env.desktop`: not present

Scenario-specific setup:

- backend unavailable:
  - `FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL=http://127.0.0.1:9999`
- not configured:
  - no desktop relay URL set
- accepted / reject / invalid response:
  - `FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL=http://127.0.0.1:<ephemeral-stub-port>`
  - stub responses injected outside repo code only

Per scenario, the Electron test instance was given:

- `VITE_DEV_SERVER_URL=<forge dev server url>`
- `ELECTRON_RUN_AS_NODE` removed from child env

Each scenario also seeded a fresh temporary workspace path plus a prepared source file so retrieval fallback could run without crashing.

## Scenario Results

### 1. Healthy normalizer path with real OpenAI relay

- Prompt: `find a good beginner video on training ai models`
- Expected:
  - reachable relay with real OpenAI creds
  - accepted normalized task
  - browser operator path selected
  - approvals preserved
- Observed:
  - not run
  - local environment did not provide `OPENAI_API_KEY` or `OPENAI_MODEL`
- Result: `BLOCKED`

### 1a. Accepted desktop path via controlled relay stub

- Prompt: `find a good beginner video on training ai models`
- Stub response:
  - `status=accepted`
  - `site=youtube`
  - `goal=open_best_result`
  - `confidence=0.91`
- Observed:
  - Electron did not crash
  - stub received `POST /normalize-intent`
  - Run page showed `Normalizer: ready`
  - assistant response became an approval card, not a freeform answer
  - generated action was `Go to URL in browser`
  - payload included deterministic operator commands:
    - `go to https://www.youtube.com`
    - `go to https://www.youtube.com/results?search_query=training%20ai%20models`
    - `read current browser page`
    - `click text=<best visible result>`
  - approval buttons remained present
- Result: `PASS`

This validates the desktop-side accepted-path mapping and confirms the normalizer remains translator-only while the deterministic browser operator remains executor.

### 2. Backend unavailable fallback

- Prompt: `find a good beginner video on training ai models`
- Desktop relay URL:
  - `http://127.0.0.1:9999`
- Observed:
  - Electron did not crash
  - Run page showed `Normalizer: backend unavailable`
  - no approval card was generated
  - fallback response came from the existing non-LLM path
  - no fake `ready` or fake action success was shown
- Result: `PASS`

### 3. Not configured fallback

- Prompt: `find a good beginner video on training ai models`
- Desktop relay URL:
  - unset
- Observed:
  - Electron did not crash
  - Run page showed `Normalizer: not configured`
  - no approval card was generated
  - fallback response came from the existing non-LLM path
- Result: `PASS`

### 4. Unsupported / reject path

- Prompt: `find something good and open it`
- Stub response:
  - `status=rejected`
  - `reason=unsupported-task`
- Observed:
  - Electron did not crash
  - stub received `POST /normalize-intent`
  - Run page showed `Normalizer: unsupported task`
  - no approval card was generated
  - fallback remained safe and non-LLM
- Result: `PASS`

### 5. Invalid response handling

#### 5a. Malformed JSON

- Prompt: `find a good beginner video on training ai models`
- Stub response:
  - malformed JSON body
- Observed:
  - Electron did not crash
  - Run page showed `Normalizer: invalid response`
  - no approval card was generated
  - fallback remained safe
- Result: `PASS`

#### 5b. Invalid schema

- Prompt: `find a good beginner video on training ai models`
- Stub response:
  - `status=accepted` with an invalid task shape (`query=''`)
- Observed:
  - Electron did not crash
  - Run page showed `Normalizer: invalid schema`
  - no approval card was generated
  - fallback remained safe
- Result: `PASS`

## Code Changes Made Because of Failures

- None

No repo bug was exposed in the current desktop normalizer seam during these validations, so no runtime code changes were made.

## Remaining Limitations

- The true OpenAI-backed happy path remains unverified in this environment because `OPENAI_API_KEY` and `OPENAI_MODEL` were not available locally.
- The true OpenAI-backed reject path also remains unverified for the same reason.
- The accepted-path validation used a controlled localhost stub, so it proves:
  - Electron transport to the normalizer
  - desktop validation of accepted output
  - mapping into the deterministic browser operator
  - approval preservation
  - honest Run-page status

  It does not prove:
  - the real relay can successfully call OpenAI with a valid key from this environment
  - the live OpenAI model consistently returns acceptable structured outputs for the healthy prompt

## Final Truth Statement

The desktop-side normalizer integration is usable today for:

- accepted structured outcomes
- rejected structured outcomes
- unavailable relay fallback
- disabled/not-configured fallback
- malformed/invalid response fallback

The feature is not yet fully proven end to end against the real OpenAI-backed relay in this environment, because the required backend credentials were not present during validation.
