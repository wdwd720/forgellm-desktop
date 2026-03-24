# Browser Skill Health / Drift Radar v0

## Overview

Browser Skill Health / Drift Radar v0 is the first reliability-engineering layer for compiled browser skills in ForgeLLM Desktop.

It does not auto-patch skills and it does not introduce workflow twins or a fleet scheduler. Instead, it repeatedly rechecks ready compiled browser skills, classifies their health, persists drift evidence in the workspace, and uses that health to gate future compiled-skill selection.

This layer builds on:
- proof-carrying execution
- verifier-backed browser outcomes
- Browser TaskIR / ActionIR
- compiled browser skills with contracts
- workspace-local browser evidence and skill artifacts

## Health Statuses

Compiled browser skills now carry a persisted health summary:
- `unknown`
- `healthy`
- `flaky`
- `degraded`
- `broken`
- `disabled`

Meaning:
- `unknown`: no health report yet
- `healthy`: repeated checks passed
- `flaky`: mixed pass/fail behavior across repeated checks
- `degraded`: repeated checks show meaningful failure pressure and runtime should prefer fallback
- `broken`: repeated checks show deterministic failure and runtime should not auto-use the skill
- `disabled`: manual operator override; never auto-used until re-enabled

## Pass^k Checks

Health is based on repeated verifier-backed checks, not a single binary run.

For v0:
- health checks run `k` sequential trials
- default `k` is small (`3` in most cases)
- read-only skills must reach `verified_success`
- commit-managed browser skills do not auto-approve in manual mode; they pass when they reach the expected approval boundary with preconditions intact
- smoke-mode checks may continue through synthetic approval paths to exercise existing shopping verification coverage

Current aggregate classification:
- `healthy`: `passRate === 1`
- `flaky`: `0.5 <= passRate < 1`
- `degraded`: low but non-zero pass rate, or mixed hard failures
- `broken`: `passRate === 0` with repeated deterministic failure

## Drift / Failure Triage

When a health check fails, v0 classifies the dominant failure category:
- `selector_drift`
- `anchor_drift`
- `layout_or_dom_shift`
- `auth_or_session_variance`
- `anti_bot_or_rate_limit`
- `verifier_gap`
- `infrastructure_error`
- `policy_or_approval_block`
- `fallback_before_dispatch`
- `unknown`

Drift signals are stored as compact typed evidence, for example:
- selector missing
- auth flow variance
- verifier-contract mismatch
- anti-bot trigger
- domain redirect variance

This is diagnostic, not auto-healing.

## Persistence

Health reports are real workspace artifacts under:
- `.forge/browser-skill-health/<skill-id>/latest.json`
- `.forge/browser-skill-health/<skill-id>/history/<timestamp>.json`

Compiled skill metadata also stores a compact health summary so Build and Run can reconnect after restart:
- effective health status
- pass count / trial count / pass rate
- last checked time
- dominant failure category
- latest report path

## Runtime Gating

Compiled-skill selection now consults persisted skill health before first browser dispatch.

Current policy:
- `healthy`: auto-use allowed
- `unknown`: auto-use allowed, with “not yet checked” visibility
- `flaky`: auto-use allowed, with warning
- `degraded`: prefer normal-runtime fallback
- `broken`: auto-use blocked; fallback before dispatch
- `disabled`: auto-use blocked until re-enabled

Fallback remains explicit and is still recorded in the run proof/evidence path.

## UI Surfaces

Build page now shows:
- health badge
- last checked time
- pass count / trial count / pass rate
- dominant failure category
- latest report path
- `Run health check`
- `Disable auto-use` / `Re-enable auto-use`

Run page now shows:
- selected compiled skill health status
- flaky warnings
- latest report path
- health-gated fallback reasons when compiled-skill mode is skipped

## Validation

Current validation entrypoints:
- `node scripts/browser-task-run-smokes.mjs`
- `node scripts/browser-skill-ci.mjs`
- `node scripts/browser-skill-health-ci.mjs`
- `node scripts/check-browser-skill-health.mjs --workspace <workspace-root>`

The validator checks persisted latest/history health reports and their basic schema under the active workspace.

## What This Does Not Solve Yet

Browser Skill Health / Drift Radar v0 is intentionally limited.

It is not:
- full automatic patching
- workflow twin generation
- a full enterprise CI fleet
- a telemetry lake
- non-browser drift radar

It also does not yet provide:
- always-on scheduling
- selector repair
- model-driven patch synthesis
- broader device/network skill health

Human judgment and manual patch acceptance still matter in v0. This step makes compiled browser skills auditable and gateable as living assets instead of stale artifacts.
