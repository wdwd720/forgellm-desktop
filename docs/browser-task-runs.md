# Browser Task Runs

This is the current narrow durability layer for multi-step browser tasks in ForgeLLM Desktop.

## What It Adds

- A persisted browser task run record for the existing deterministic browser operator
- A small typed browser step engine built from reusable primitives instead of task-kind-specific run wiring
- Explicit deterministic ranking and selection steps for visible YouTube results
- A tiny durable browser artifact for completed YouTube open-best-result runs
- Deterministic retrieval of saved project examples for new browser task runs
- Ordered step state with:
  - `pending`
  - `running`
  - `completed`
  - `failed`
  - `blocked`
  - `cancelled`
- Checkpoints after meaningful step transitions
- Resume from the next pending or blocked step after reload or restart
- A small Run-page progress surface with `Resume` and `Restart`

## What It Covers

V1 only wraps the current narrow Google/YouTube flows:

- Google search
- YouTube search
- YouTube open-best-result

It does not add a planner, executor redesign, or background job system.

## Typed Step Engine

Current browser task runs are stored and resumed as a linear typed step pipeline:

- `navigate`
- `search-query`
- `extract-results`
- `rank-results`
- `select-result`
- `open-result`
- `verify-page`
- `capture-structured-output`

Each step carries:

- `key`
- `kind`
- `label`
- typed `params`
- optional `output`
- `status`
- `attempts`
- timestamps
- `error`

The current flows compile into these steps:

- YouTube search:
  - `navigate`
  - `search-query`
- YouTube open best:
  - `navigate`
  - `search-query`
  - `extract-results`
  - `rank-results`
  - `select-result`
  - `open-result`
  - `verify-page`
  - `capture-structured-output`
- Google search:
  - `search-query`

`rank-results`, `select-result`, and `capture-structured-output` are internal deterministic store steps. They do not create a new approval boundary.

For completed YouTube open-best-result runs, the store now persists one small structured artifact:

- selected title
- selected URL
- page title
- selection reason
- source site
- prompt/run linkage
- capture timestamp
- assistant/workspace linkage

## Persistence Model

Browser task runs are still persisted in the app state store alongside the rest of the Run/UI state.

That means:

- progress survives renderer reload and app restart
- completed steps are not blindly rerun on resume
- interrupted `running` steps are restored as `blocked`

Completed browser artifacts are additionally promoted into `assistant.runtime.artifacts`, which already flows through the existing workspace snapshot persistence path:

- `WorkspacePersistence`
- `workspaceEnvironment.saveSnapshot(...)`
- Electron workspace snapshot save
- `.forge/assistants.json`

That means saved browser artifacts survive reload and restart even when transient run-state durability is cleared, and they remain linked back to the originating run by `runId`.

This runtime artifact layer is intentionally separate from promoted project data. A saved browser artifact is raw runtime output until the user explicitly promotes it into an assistant-scoped project example.

## Resume Rules

Resume is intentionally conservative.

- If the next step is still safe to reconstruct, the app re-queues only that step.
- If the next step is an internal step like `rank-results`, `select-result`, or `capture-structured-output`, the store resolves it from the checkpointed observation and then queues the next actionable step when needed.
- If the checkpoint is too incomplete to resume safely, the task stays blocked and the user should restart it.
- `Restart` cancels the old run record and submits the original prompt again through the existing Run flow.

## UI Surface

The Run page now shows a small browser task card with:

- run status
- step progress
- next step label
- last error if blocked or failed
- `Resume` when safe
- `Restart` when a restart is the honest option

When a durable browser artifact exists, Run also shows a small `Latest artifact` surface sourced from `assistant.runtime.artifacts`.

When the current browser task run has matching saved project examples, Run also shows a compact `Relevant project examples` section sourced from `assistant.projectData.examples`.

Those retrieved example links are persisted on the browser task run as stable ids plus compact score/reason metadata so resume and reload do not need to recompute them.

That surface now also supports one narrow ingestion action:

- `Save as project example`

Promoted project examples are stored separately from runtime artifacts so future retrieval, feedback, and training-oriented flows can use curated project data instead of every raw browser capture.

## Deterministic Example Use

Saved project examples now influence one runtime seam:

- when a new supported browser task run is created, the store deterministically retrieves up to a few relevant saved examples
- for YouTube open-best-result flows, `rank-results` gives a small capped score boost to visible candidates that closely match one of those retrieved examples
- if that boost matters, the selection reason includes `matched saved project example`

This remains deterministic project-example reuse. It is not model training, fine-tuning, or a general memory system.

## Smoke Check

Run:

```powershell
npm run smoke:browser-task-runs
```

It verifies exactly this narrow contract:

1. supported YouTube flow compiles into reusable typed steps
2. supported Google flow compiles into reusable typed steps
3. checkpoint after the first completed step is persisted
4. explicit ranking and selection steps remain separate in the YouTube pipeline
5. completion captures and persists a small structured artifact
6. the artifact is written into the workspace snapshot path
7. promoting the artifact creates one durable project example and avoids duplicates
8. reload restores both the artifact and the promoted project example from the workspace snapshot
9. relevant saved project examples are attached to new related runs and surfaced in Run
10. resume picks the next pending step instead of replaying the completed one

## What This Does Not Cover

- Real Electron window automation
- Browser bridge / extension execution fidelity
- Full end-to-end YouTube result selection
- Artifact search, editing, export, or a separate artifact database
- A full project-data manager or retrieval/training integration
- Normalizer relay behavior
- File or shell actions
- A generic planner, graph engine, or background workflow system
