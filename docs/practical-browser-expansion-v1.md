# Practical Browser Expansion Pack v1

The Practical Browser Expansion Pack v1 builds on the baseline browser capability family model by deepening and making several high-value browser task classes materially dependable. It leverages the existing reliable substrate (PCE, TaskIR, effect typing, commit boundaries, and compiled skills) to support a set of practical primitives without reverting to full-device automation or universal, unsupported hacks.

## Supported Families

The v1 expansion materially supports:

1. **Search / Open-Result**: `search_open_result`
2. **Structured Extraction**: `structured_extraction`
3. **Form Fill / Submit**: `form_fill_submit`
4. **Download / Upload**: `download_upload`
5. **Shopping**: `shopping` (preserved and integrated)

## How Family Routing Works Now

Routing has been significantly improved to be precise. It parses explicit provider constraints, domain targets, and distinct intents for extracting facts, filling forms, and managing files, rejecting vague requests using a clarification loop. 

- **Priority Routing**: `upload_file`, `download_file`, `fill_form`, and `extract_info` goals are evaluated before shopping or generic web tasks, avoiding greedy misclassification.
- **Clarification Loop**: If a user asks to "extract the deadline" but provides a generic target like "a page", the router halts compilation with `clarificationNeeded: true`, requesting the specific entity or site rather than bluffing a guess.

## Family Behavior

### Search / Open-Result
Instead of just navigating to a provider home or stopping at search results, this family now:
- Resolves the provider (Google, YouTube).
- Initiates the search query.
- Extracts, ranks, and selects the strongest visible result.
- Explicitly opens the result page.
- Verifies post-condition cues (e.g. `youtube-watch-page` for videos, `opened-result` for generic searches) to guarantee task completeness.

### Structured Extraction
The extraction model supports retrieving targeted facts from known entities or domains without unconstrained crawling.
- Parses the target field and source entity (e.g. "application deadline from Stanford").
- Uses search and ranking as subroutines to find the target page if only an entity is provided.
- Includes a dedicated `extract-info` step with verification boundaries ensuring the final structured artifact actually contains the requested facts.

### Form Fill / Submit
This family turns the typed `form_fill_submit` into a practical workflow using the TaskIR effect substrate.
- Extracts form fields based on the user's prompt.
- Navigates to the domain or starts on the current page.
- Issues a `fill-form` action (typed as `SessionStateChange`).
- Readies a `prepare-submit` step that invokes `RemoteWrite`. If the user asks to "stop before submit", the runtime safely halts at this boundary. Otherwise, submission executes behind an approval gate, followed by a `verify-submit` check.

### Upload / Download
File operations are firmly backed by the effect substrate (`UploadFile` and `DownloadFile`).
- Parses file names and domain targets.
- For uploads, uses a `prepare-upload` step with `actionType: 'browser-type'`.
- For downloads, uses a `prepare-download` step with `actionType: 'browser-click'`.
- Operations that have consequences pause at the side-effect boundary for explicit approval.
- Concludes with a `verify-file-operation` step to confirm the transfer occurred.

## Integration with Compiled Skills / Health / Patch Workflows

Because these operations reuse the existing runtime and typed execution model, successful runs in these families organically benefit from the compiled skill framework.
- **Compiled Skills**: Task runs in these families yield typed `BrowserSkillPackage` structures carrying `familyKind`. 
- **Skill Health**: Verifiers built for each family (e.g., identity verifiers for correct opened URLs, artifact verifiers for extracted output) run asynchronously in the health radar.
- **Patch Workflow**: When a form structure changes or an extraction anchor drifts, first-failure attribution catches the mismatch, surfacing family-specific failures (like `extraction_anchor_missing` or `submit_control_untrusted`), enabling the identical accept/reject patch workflow used in the shopping path.

## What This Still Does NOT Solve

- This is not **full-device automation**; we remain browser-first.
- This is not **universal auth handling**; complex CAPTCHAs and 2FA are still unsupported or must be navigated manually.
- This is not a **giant multi-tab autonomy engine** or universal web crawler.
- This is not an unstructured RPA engine; operations are still bound by strict effect contracts and the explicit two-phase commit substrate.