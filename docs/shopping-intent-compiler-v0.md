# Shopping Intent Compiler (v0)

## Overview
The Shopping Intent Compiler v0 transitions ForgeLLM Desktop browser tasks from string-based evaluation to a deterministic, proof-carrying execution model for e-commerce.

Previously, the runtime used heuristic regular expressions to catch shopping behavior and emit generic browser steps (`search-query`, `compare-options`, `open-result`). Now, the runtime preprocesses ambiguous natural language into a structured `ShoppingTaskIntent` and uses a typed `ShoppingScorer` to evaluate candidates against explicitly recognized constraints.

## Architecture

### 1. Intent Compilation (`src/lib/shopping-compiler.ts`)
Raw prompts are evaluated strictly to extract typed shopping parameters:
- **`domainTarget`**: Scopes actions to specific retailers (e.g. `amazon.com`).
- **`itemQuery`**: The normalized product query used for search.
- **`hardConstraints`**: Strict conditions (e.g., `< $40`, explicit model markers).
- **`softConstraints`**: Preferred conditions that influence ranking.
- **`intendedSideEffect`**: Resolves post-selection behaviors (`buy`, `add_to_cart`).
- **`clarificationNeeded`**: A boolean gate tripped if a task identifies a need for strict compatibility (e.g., "brakes for my ebike") but no explicit model ID exists in the prompt.

### 2. Constraint and Reranking (`src/lib/shopping-scorer.ts`)
Once results are extracted via the generic `extract-info` step, the list of visible candidates is pushed through the scorer:
- **Title Matches**: Token overlaps between the target query and the candidate string.
- **Category Penalties**: E.g., heavily penalizing "chain lube" when the category intent is strictly "bicycles".
- **Penalty Logic**: Any failure to satisfy a hard constraint yields a rejection reason and eliminates the candidate from side-effect workflows.

### 3. Execution Control Flow (`src/app/store/forge-store.ts`)
The compiler logic is integrated natively into the core task engine:
- If `clarificationNeeded` triggers, the engine forces the task into a `blocked` state directly on creation, explicitly requiring the user to refine the prompt before the browser ever launches.
- During evaluation (`compare-options`), the task calculates constraint fit. If no candidate passes the threshold, the runtime halts and requests intervention.
- The compiled intent and the candidate fit summary are burned into the generated proof bundles (`evidence.json`), providing an auditable trail of why a product was selected or rejected for purchase.

## Regression Support
- Validated via `npm run smoke:shopping-intent` isolated unit-style checks for edge cases in compilation.
- Validated via `npm run smoke:browser-task-runs` to ensure backward compatibility and smooth degradation when intent constraints fail.

## Next Steps
Future iterations will transition intent compilation from the local algorithmic heuristic to an LLM-powered extraction call without sacrificing the typed proof-carrying constraints.
