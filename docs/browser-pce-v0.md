# Proof-Carrying Execution (PCE) + Browser TaskIR v0

## Overview

Proof-Carrying Execution (PCE) v0 is the foundation for reliable, auditable, and traceable browser automation in ForgeLLM Desktop. It ensures that every browser task executing side-effects or state changes leaves a durable, independently verifiable evidence bundle on the user's local disk.

Browser TaskIR v0 sits on top of that proof layer as the first typed execution substrate for browser runs. It does not replace the existing runtime or planner. It adds explicit action specs, effect typing, preconditions, postconditions, and commit-state tracking for consequential browser actions.

Trace Compiler v1 now builds on top of this substrate and promotes eligible verifier-backed successful browser runs into reusable browser skill artifacts with contracts. See [browser-trace-compiler-v1.md](./browser-trace-compiler-v1.md).

## Core Concepts

### 1. Evidence Bundle (`BrowserRunEvidenceBundle`)
Every terminal browser run (completed, blocked, or failed) generates an `evidence.json` file persisted in the workspace at `.forge/browser-runs/<run-id>/evidence.json`.
This bundle includes:
- Run context (assistant ID, workspace ID, prompt)
- First-failure attribution (what went wrong and when)
- Verifier results (the independent assertions about the run)
- Outcome summary (high level text synthesis of success/failure)
- Step-by-step trace with effect classifications
- TaskIR linkage for typed actions, commit transitions, and condition results

### 2. Browser TaskIR v0

Browser TaskIR v0 is a browser-only IR layer attached to browser task runs.

It models:
- the intended browser action as a typed action spec
- the effect category of that action
- what must be true before commit
- what should be true after commit
- whether the action is merely planned, awaiting approval, committed, verified, denied, or failed

This is intentionally small and additive:
- one IR step per runtime browser step
- read-only steps may have no action spec
- consequential steps record explicit action/effect/condition state
- no universal device or network TaskIR is introduced here

### 3. Effect Classification (`BrowserEffectType`)
Browser actions are classified by their real-world impact to ensure strict approval policies:
- **ReadOnly:** Navigation, searching, extracting info. (Auto-approved)
- **RemoteWrite:** Remote state changes such as saving settings or submitting a remote mutation.
- **CredentialUse:** Logging in, using passwords, or typing credentials.
- **FinancialOrPurchase:** Checkout flows, adding to carts. (Requires explicit approval)
- **ExternalComm:** Sending messages, triggering webhooks.
- **SessionStateChange:** General non-credential interaction that changes browser session state.
- **DownloadFile:** Triggering file downloads.
- **UploadFile:** Uploading local files through the browser.
- **Unknown:** Typed fallback when effect inference is still incomplete.

TaskIR v0 uses this vocabulary as a real runtime field, not just a reporting label.

Commit-managed effects in v0:
- `RemoteWrite`
- `CredentialUse`
- `FinancialOrPurchase`

Non-commit effects in v0:
- `ReadOnly` always bypasses commit
- other effect types are typed and visible, but keep current behavior unless an existing step already requires approval

### 4. Two-Phase Commit v0

Consequential browser actions now use a spec/commit split.

#### Spec phase
- compile a typed `BrowserActionSpec`
- classify the effect
- record preconditions and postconditions
- decide whether approval/policy is required
- stage the action without dispatching it

#### Commit phase
- only execute once approval/policy allows it
- dispatch exactly once
- verify postconditions
- record commit transitions and verifier-backed outcome

This is the first typed commit substrate step in the repo. It is not a full workflow engine or a general policy DSL.

### 5. Verifiers
When a run terminates, a suite of verifiers evaluates the execution based on the gathered evidence:
- **Domain/Page Identity Verifier:** Ensures the run reached and remained on the expected target domain(s).
- **Shopping Flow Verifier:** Ensures financial side effects (e.g., adding to cart) were executed if the task intent was shopping.
- **Artifact Verifier:** Ensures requested structured output artifacts (e.g. data tables) were formally captured.
- **Approval Enforcement Verifier:** Ensures no consequential side-effect was taken without explicit user approval.

### 6. Outcome Summary (`BrowserRunOutcomeSummary`)
Verifier outputs are synthesized into a definitive outcome status:
- `VERIFIED_SUCCESS`: Task completed and all relevant verifiers logically passed.
- `PARTIAL`: Task completed, but some verifiers failed or were unverified.
- `BLOCKED`: Task blocked by safety policy or lacking user approval.
- `FAILED`: Task encountered a runtime execution failure.
- `UNCERTAIN`: Task completed, but could not be definitively asserted as successful by verifiers.

## Preconditions and Postconditions

Typed consequential actions now carry compact machine-checkable conditions.

Current preconditions include:
- expected domain match
- page kind match
- trusted target existence
- selector existence and enabled state
- resolved variants/options
- policy approval
- credential context allowance

Current postconditions include:
- cart redirect or inline cart success
- cart state changed
- verification step passed
- confirmation surface visible

These are intentionally narrow and browser-specific. They are designed to support the actions the runtime already performs well today.

## PDP Buy-Box Action Resolution

Shopping side effects now use a narrow PDP buy-box resolver before dispatching any purchase-adjacent click.

### Why Generic `text=Add to Cart` Is Unsafe

Generic page-wide text selectors are not trustworthy on real product pages. They can match:
- sticky bars
- related-item bundles
- recommendation carousels
- keyboard shortcut/help surfaces
- off-product modules that also contain `Add to Cart`

That means "correct PDP" and "correct PDP purchase control" are different problems.

### Trusted Product-Page Action Candidates

On a likely product-detail page, the browser runtime extracts a compact set of structured purchase controls from the live page:
- action kind: `add_to_cart`, `buy_now`, `go_to_cart`, `checkout`, `quantity_control`
- selector / href
- visible text
- control id / name
- buy-box region: `primary`, `sticky`, `modal`, `related_item`, `unknown`
- confidence
- disabled / blocked reason

The current resolver is intentionally narrow:
- it prefers primary buy-box `add_to_cart`
- it can use trusted sticky or fallback buy-box controls when they are still clearly product-local
- it rejects related-item, bundle, and untrusted carousel actions
- if no safe PDP-local control exists, it blocks honestly before execution

Trusted PDP purchase controls may be:
- `button`
- `input[type=submit]`
- `input[type=button]`
- button-like controls with product-local ids, names, or action metadata

Anchor semantics are not required for a purchase control to be trusted. The resolver now records compact trust/debug fields such as:
- control type
- source extraction pass (`strict-buybox` vs `fallback-buybox`)
- nearby buy-box signals like `in_stock`, `quantity`, `seller_amazon`, `shipping_amazon`, `refund_or_return`, and `price_visible`

### Pre-Execution Validation

Before an approved purchase-adjacent action is executed, the runtime validates that:
- the current page is still a likely PDP
- the resolved control still exists
- the control is not disabled
- the control belongs to a trusted PDP region or has enough direct buy-box evidence to be trusted without a precise region tag

If variant or option state obviously blocks the action, the run stops instead of clicking blindly.

## TaskIR + PCE Linkage

Evidence bundles now include compact TaskIR linkage:
- TaskIR summary
- commit transitions
- precondition results
- postcondition results

This makes it possible to reconstruct:
- what typed action was proposed
- which effect category it had
- whether approval was required
- what blocked or allowed commit
- what changed after execution

## Post-Click Purchase State Verification

After approval and execution, the verifier looks for a real purchase-state change instead of treating the click itself as success.

Supported success patterns remain narrow and grounded:
- redirect into cart / checkout
- inline add-to-cart confirmation on the PDP with meaningful new cart-state evidence

The verifier now uses compact before/after purchase-state cues such as:
- cart count
- subtotal token
- quantity token
- cart-success cue set
- post-click action-candidate shifts toward `go_to_cart` / `checkout`

This is still not a full diff engine or a universal e-commerce automation layer.

## Purchase Failure Categories

Purchase-adjacent failures now distinguish common bottlenecks more precisely:
- `action_target_not_found`
- `action_target_not_trusted`
- `no_purchase_control_candidates`
- `found_candidates_but_none_primary`
- `primary_control_missing_kind_mapping`
- `candidate_rejected_no_href_but_button_like`
- `only_related_item_controls_found`
- `purchase_control_found_but_not_visible`
- `purchase_control_found_but_disabled`
- `commit_dispatched_no_state_change`
- `variant_or_option_required`
- `live_content_context_failure`
- `post_click_verification_failed`
- `unknown_purchase_action_failure`

These categories are reflected into the browser run failure attribution and evidence bundle so manual review can distinguish:
- no safe buy-box target found
- untrusted target rejected
- click dispatched but page state did not change
- PDP was blocked by missing variant/configuration state
- read-page / live content context failed

TaskIR v0 also broadens generic commit/policy failures beyond shopping-only categories:
- `precondition_failed`
- `policy_blocked`
- `approval_denied`
- `commit_not_allowed`
- `commit_dispatched_no_state_change`
- `postcondition_failed`
- `credential_use_not_allowed`
- `remote_write_target_invalid`

## Testing & Validation

Two utility scripts are provided to help validate the PCE infrastructure:

- **Agent CI Harness:** 
  `node scripts/browser-agent-ci.mjs`  
  Runs a headless shopping task and forcefully asserts that verifiers execute correctly and evidence bundles are generated into `.forge/browser-runs/`.

- **Audit Toolkit:** 
  `node scripts/check-browser-run-evidence.mjs` 
  Scans all currently stored local `.forge/browser-runs/` directories and prints a human-readable summary of outcomes, verifiers, and effects for manual review.

## Current Limits

This layer still does not solve:
- full universal TaskIR for every domain
- OS/device/network ActionIR
- full variant-selection flows
- full login automation
- checkout completion
- a full policy DSL or enterprise policy product
- universal support for every marketplace layout
- deep DOM diffing for every post-click state change
- safe execution when no trusted PDP-local purchase control can be resolved

When trust is insufficient, the correct behavior is still to block honestly.
