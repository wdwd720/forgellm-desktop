# Browser Capability Family Expansion v0

This document outlines the v0 expansion of the ForgeLLM_Desktop browser runtime into distinct, typed **browser capability families**.

## What are Browser Capability Families?

Instead of relying on generic open-ended execution or random one-off workflows, a browser capability family represents:
- A recurring, recognized task shape.
- A stable, typed action/effect profile.
- Explicit runtime contracts (preconditions and postconditions).
- Family-aware compiled skill opportunities.
- Reusable runtime components across many websites and use cases.

The goal is to maintain the strong, existing reliability substrate (PCE, effects, patching) while applying it to a broader set of high-value tasks.

## Supported Families in v0

1. **`search_open_result`**
   - **Examples**: Search Google for a topic and open the best result; find a YouTube video and open it.
   - **Contracts**: Requires the domain/engine to be reachable and results to exist. Postconditions ensure the target page or domain is successfully opened.
   - **Failures**: `result_set_changed`, `domain_constraint_mismatch`, `result_selector_drift`.

2. **`structured_extraction`**
   - **Examples**: Extract a pricing table; find contact info on a page.
   - **Contracts**: Requires the page to be successfully opened and target information cues to be available. Postconditions verify that the extracted fields are non-empty and backed by evidence.
   - **Failures**: `extraction_anchor_missing`, `expected_field_missing`, `extraction_contract_gap`.

3. **`form_fill_submit`**
   - **Examples**: Fill out a contact form with provided fields; stop before submit; or submit after approval.
   - **Contracts**: Requires required fields to be known and resolvable. If the submit action is side-effecting, it must be properly gated and approved. Postconditions verify the fields were populated and success/confirmation cues appear if submitted.
   - **Failures**: `field_resolver_missing`, `field_binding_invalid`, `submit_control_untrusted`, `confirmation_cue_missing`.

4. **`download_upload`**
   - **Examples**: Download a PDF; upload an avatar.
   - **Contracts**: Requires the file source/target to exist and the upload input or download control to be resolvable. Side-effects must be typed and approved. Postconditions verify the file operation artifacts or confirmation cues.
   - **Failures**: `upload_control_missing`, `file_binding_invalid`, `download_not_materialized`, `file_op_confirmation_missing`.

5. **`shopping`**
   - **Examples**: Buy a mechanical keyboard under $50.
   - **Details**: The existing shopping workflow has been fully integrated into the family model as a first-class citizen, preserving its rigorous safety bounds and specialized constraints.

## Family-Aware Compilation

When a user provides a natural language prompt, the `BrowserOperatorTaskCompilation` pipeline categorizes the intent into one of the known families.
- `search_open_result` parses out the search engine and target topic.
- `structured_extraction` sets up constraints to verify the extracted fields.
- `form_fill_submit` generates explicit `RemoteWrite` or `SessionStateChange` typed effects and creates `prepare-submit` approval gates.
- `download_upload` introduces `UploadFile` or `DownloadFile` effects.
- `shopping` continues to parse complex constraints like price ceilings.

Each task then sets `familyKind` and `familyIntent`, ensuring downstream execution is strongly typed.

## Compiled Skills and Health

Compiled browser skills now carry `familyKind` metadata.
This metadata ensures that:
- **Runtime selection** respects the family constraints when auto-selecting a skill.
- **Drift / Health reports** use family-aware failure categories (e.g., `extraction_anchor_missing` vs. `result_selector_drift`).
- **Patch compatibility** is scoped safely.

## What This Still Does NOT Solve

- This is still **browser-first**. It is not full OS or device automation.
- It is not universal browser mastery. It targets specifically the curated family shapes above.
- It does not include universal login/auth handling everywhere.
- It does not build giant cross-app workflow twins or massive website ontologies.
- This represents a disciplined step towards breadth built exclusively on a verified substrate.
