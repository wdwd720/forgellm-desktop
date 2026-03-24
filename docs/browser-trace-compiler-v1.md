# Trace Compiler v1

## Overview

Trace Compiler v1 is the first procedure-learning layer for ForgeLLM Desktop's browser runtime.

Health and drift follow-up for compiled skills now lives in:
- `docs/browser-skill-health-v0.md`

It does not train a model and it does not introduce workflow twins. Instead, it takes a successful, verifier-backed browser run and promotes that run into a reusable browser skill artifact with a contract.

This layer sits on top of:
- proof-carrying execution
- verifier-backed browser outcomes
- Browser TaskIR / ActionIR
- effect typing
- two-phase commit for consequential actions

## What A Compiled Browser Skill Is

A compiled browser skill is a workspace artifact that captures a narrow, verified browser procedure:
- the reusable step template
- the small set of parameter slots
- the contract that must hold before and after execution
- the effect and approval expectations
- provenance back to the source run and evidence bundle

In v1, skills are:
- browser-only
- assistant-scoped
- workspace-backed
- single-site
- explicitly promoted by the user from Run

Skills are persisted under:
- `.forge/browser-skills/<skill-id>/manifest.json`
- `.forge/browser-skills/<skill-id>/template.json`
- `.forge/browser-skills/<skill-id>/contract.json`

## Eligibility

Only verifier-backed successful runs can be compiled.

A run is eligible when it is:
- completed
- `verified_success`
- backed by TaskIR
- backed by an evidence bundle
- not carrying active failure attribution

Blocked, failed, partial, uncertain, or otherwise unverified runs are not compiled into skills.

## Supported Skill Kinds In v1

Trace Compiler v1 intentionally compiles only a small set of browser workflows:
- `search_open_result`
- `structured_extraction`
- `shopping_open_verified_pdp`
- `shopping_add_to_cart`

These were chosen because they already exist as stable, verifier-backed browser flows in the current repo.

## Parameter Extraction

Parameter extraction is deterministic and intentionally narrow in v1.

Current parameter sources:
- task `query`
- task `selectionContext`
- search-step URL derived from the query
- shopping `priceCeilingUsd` when it was explicitly present in the verified run

Current placeholder fields:
- `task.query`
- `task.selectionContext`
- `search-query.params.query`
- `search-query.params.url`
- `compare-options.params.priceCeilingUsd`

This is not a generic JSON-path templating engine and it is not LLM-driven parameter synthesis.

## Skill Contract

Each compiled skill carries a contract with:
- required preconditions
- expected postconditions
- required effect types
- approval requirements
- evidence requirements
- verifier requirements
- drift sensitivity notes

Examples:
- source site / source goal must match
- supported domain must match
- shopping add-to-cart keeps approval requirements intact
- verifier-backed success remains mandatory

Skill execution never bypasses the normal approval, proof, verifier, or evidence path.

## Runtime Selection

At browser-run start, ForgeLLM Desktop:
1. compiles the prompt with the normal browser compiler
2. checks ready compiled browser skills for a narrow match
3. binds the required parameters
4. validates applicability before the first browser dispatch

If exactly one ready skill matches and applicability passes:
- the runtime executes in compiled-skill mode
- the skill materializes back into a normal browser task compilation
- the existing runtime, TaskIR, commit, approval, verifier, and evidence pipeline stays in control

If no skill matches, multiple skills match, or applicability fails:
- the runtime falls back to the normal browser path before the first browser dispatch
- the run records a fallback reason

There is no silent fallback after a compiled-skill run has already dispatched browser work. From that point forward, the run succeeds or fails honestly through the existing proof path.

## UI Surfaces

Run page:
- eligible successful latest browser run can be promoted with `Compile as browser skill`
- runs show when a compiled skill was used
- runs show bound parameters and contract/fallback status

Build page:
- shows the compiled browser skill inventory
- shows skill kind, source run linkage, effect summary, contract summary, and artifact paths

## Validation

The browser skill layer is validated through:
- `node scripts/browser-task-run-smokes.mjs`
- `node scripts/browser-skill-ci.mjs`

Current smoke coverage includes:
- verified run -> compiled skill artifact persisted
- manifest/template/contract existence
- snapshot metadata upsert
- compatible prompt selecting a compiled skill
- non-matching prompt falling back before dispatch
- compiled shopping skill keeping approval/proof/evidence intact

## What This Does Not Solve Yet

Trace Compiler v1 is intentionally limited.

It is not:
- model training
- a universal automation language
- workflow twin generation
- full-device automation
- a giant skill marketplace
- automatic background procedure harvesting

It also does not yet solve:
- multi-site generalization
- arbitrary parameter synthesis
- checkout automation
- full login automation
- drift patching loops
- broader device/network ActionIR

This is the first browser-first procedure-learning substrate, not the final automation platform.
