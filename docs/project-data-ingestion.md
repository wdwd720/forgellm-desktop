# Project Data Ingestion

This is the first narrow ingestion seam for ForgeLLM Desktop.

## Raw Artifact vs Promoted Project Example

The browser runtime now produces two different layers of data:

- `assistant.runtime.artifacts`
  - raw runtime output captured from browser task runs
  - created automatically when a browser run completes `capture-structured-output`
  - useful for inspection and short-term runtime visibility
- `assistant.projectData.examples`
  - explicit user-kept project data
  - created only when the user promotes a saved browser artifact
  - intended as the first reusable project-data lane for later retrieval, feedback, curation, and specialization work

This separation is intentional. Not every runtime artifact should automatically become project data.

There is now a third, narrower curated layer:

- `assistant.projectData.datasets`
  - curated dataset records built from saved project examples
  - created only when the user explicitly adds a saved project example to a dataset
  - intended as future training/generation preparation, not training itself

There is now a fourth preparation layer:

- `assistant.projectData.datasetExports`
  - prepared dataset export metadata built from curated dataset items
  - created only when the user explicitly prepares the default dataset
  - intended to track compact training-ready records and the real workspace export file that contains them

There is now a fifth raw-ingestion layer:

- `assistant.projectData.sources`
  - raw uploaded project-source metadata built from user-supplied files
  - created only when the user explicitly uploads files into the current assistant project
  - intended as durable input for later parsing, curation, dataset building, training, and generation

There is now a sixth lightweight source-understanding layer:

- `assistant.projectData.sources[].parse`
  - compact parse/classification metadata built from uploaded project sources
  - created only when the user explicitly refreshes source summaries
  - intended as the first durable parsing seam for later curation, dataset building, training, and generation

There is now a seventh source-curation lane:

- `assistant.projectData.examples`
  - can also store `uploaded-source-example` records derived from parsed uploaded sources
  - created only when the user explicitly saves a parsed uploaded source as a project example
  - intended as the first curated bridge from raw uploaded files into reusable project data

There is now an eighth training-package preparation layer:

- `assistant.projectData.trainingDrafts`
  - compact training-draft metadata built from prepared dataset exports
  - created only when the user explicitly creates a training draft from a prepared dataset
  - intended to package the current prepared export into a manifest a future trainer can consume

## Current Promoted Record Shapes

Project examples now support two curated origins:

- `browser-captured-example`
- `uploaded-source-example`

Browser artifact promotion creates a compact `browser-captured-example` record with:

- `id`
- `sourceArtifactId`
- `sourceRunId`
- `assistantId`
- `workspaceId`
- `kind`
- `title`
- `summary`
- `sourceSite`
- `sourceUrl`
- `createdAt`
- `promotedAt`
- `status`
- `provenance`

The record is built from the saved browser artifact only. It does not re-scrape or re-read the page.

Parsed uploaded-source promotion creates a compact `uploaded-source-example` record with:

- `id`
- `sourceId`
- `workspaceSourceId`
- `sourcePath`
- `assistantId`
- `workspaceId`
- `kind`
- `title`
- `summary`
- `createdAt`
- `promotedAt`
- `status`
- source parse provenance including parser kind, content category, and relative path

This record is built only from the uploaded source metadata and its saved parse summary. It does not re-read the browser runtime, invent deep semantics, or parse unsupported binary files.

## Current Dataset Shape

Dataset curation now creates:

- a default assistant-scoped dataset: `Training examples`
- dataset items linked to `sourceExampleId`

Each dataset item is built from the saved project example only. It does not re-read the artifact, uploaded file, or browser page.

## Current Prepared Dataset Export Shape

Dataset preparation now creates:

- one assistant-scoped export metadata record per prepared dataset
- compact prepared records derived from curated dataset items only
- one real workspace export file under `.forge/datasets/`

The current export metadata tracks:

- `datasetId`
- `assistantId`
- `workspaceId`
- `name`
- `kind`
- `schemaVersion`
- `createdAt`
- `updatedAt`
- `recordCount`
- `sourceItemCount`
- `textReadyRecordCount`
- `exportedPath`

The export file stores compact `PreparedDatasetRecord[]` entries with:

- `sourceDatasetItemId`
- `sourceExampleId`
- `title`
- `summary`
- `sourceSite`
- `sourceUrl`
- `sourcePath`
- `contentAvailable`
- `contentKind`
- `contentText`
- `contentPreview`
- `contentSourceParserKind`
- `createdAt`
- `provenance`

Prepared dataset records are curated user-approved records derived from dataset items. They are not raw runtime captures.

For source-derived dataset items backed by parsed text-like uploads, the export file can now include compact normalized text content. This is lightweight preparation for future training or generation use, not deep parsing or training itself.

Browser-derived dataset items remain metadata-only in this export format unless a later step adds a small truthful text payload for them.

## Current Training Draft Shape

Training-draft packaging now creates:

- one assistant-scoped training draft metadata record per prepared dataset export
- one real workspace manifest file under `.forge/training-drafts/`

The current draft metadata tracks:

- `sourceDatasetId`
- `sourceDatasetExportId`
- `assistantId`
- `workspaceId`
- `name`
- `kind`
- `schemaVersion`
- `createdAt`
- `updatedAt`
- `recordCount`
- `textReadyRecordCount`
- `sourceExportPath`
- `manifestPath`
- `manifestExists`
- `manifestVerifiedAt`
- `modalitySummary`

The training draft manifest stays compact and truthful. It references the existing prepared dataset export file rather than copying all prepared records into the package directory.

`manifestPath` remains workspace-relative metadata. The Build UI now shows the selected workspace root plus a derived absolute manifest location so users do not have to guess where `.forge/training-drafts/...` is anchored.

## Current Installed Assistant Package Shape

Installed-package creation now creates:

- one assistant-scoped installed package metadata record per assistant
- one real workspace package folder under `.forge/assistant-packages/`
- one compact package manifest
- one compact assistant snapshot file

The current installed package metadata tracks:

- `assistantId`
- `workspaceId`
- `name`
- `kind`
- `schemaVersion`
- `createdAt`
- `updatedAt`
- `sourceTrainingDraftId`
- `sourceDatasetExportId`
- `sourceManifestPath`
- `packagePath`
- `manifestPath`
- `snapshotPath`
- `manifestExists`
- `manifestVerifiedAt`
- `summary`

Installed packages are local workspace artifacts, not trained models, provider exports, or deployments.

`manifestPath` stays workspace-relative metadata. Build > Knowledge now shows the selected workspace root, the relative package paths, and a derived absolute manifest location so users can inspect the package without guessing where `.forge/assistant-packages/...` is anchored.

## Current Uploaded Project Source Shape

Raw uploaded-source ingestion now creates assistant-scoped `uploaded-file` records with:

- `workspaceSourceId`
- `originalFilename`
- `storedFilename`
- `relativePath`
- `fileExtension`
- `mimeType`
- `byteSize`
- `importedAt`
- `contentCategory`
- `dedupeKey`
- `sourceOrigin`
- `provenance`

These records reference the existing durable workspace source copy. They do not create a second physical file.

## Current Parsed Source Summary Shape

Uploaded project sources can now also carry one inline compact parse record with:

- `status`
- `parserKind`
- `parsedAt`
- `contentCategory`
- `detectedFormat`
- `textPreview`
- `lineCount`
- `characterCount`
- `recordCount`
- `summary`
- `provenance`

This parse object is compact metadata only. It does not store large raw file blobs in assistant project data.

Current supported parser kinds are intentionally narrow:

- `plain-text`
- `markdown`
- `json`
- `csv`

Unsupported image/audio/video/3d/other uploads are handled honestly as classified-only sources. They are not fake-parsed.

Only parsed text-like uploaded sources can currently be promoted into project examples. Classified-only or failed sources remain raw source records until later parsing support exists.

## Persistence

Promoted project examples are persisted through the existing workspace snapshot seam:

- `WorkspacePersistence`
- `workspaceEnvironment.saveSnapshot(...)`
- Electron workspace snapshot save
- `.forge/assistants.json`

That makes promoted records:

- assistant-scoped
- workspace-backed
- durable across restart

Datasets and dataset items use that same assistant snapshot path, so curated dataset membership survives restart alongside saved project examples.

Prepared dataset export metadata also uses that same snapshot path, and the real export file is written under:

- `.forge/datasets/<dataset-id>.json`

Re-preparing the same dataset overwrites that same file and upserts the same export metadata record. This is preparation for future training or generation use, not training itself.

Training draft metadata uses that same assistant snapshot path, and the real manifest file is written under:

- `.forge/training-drafts/<draft-id>/manifest.json`

Re-creating the same training draft overwrites that same manifest path and upserts the same draft metadata record. This is training-package preparation only. It is not training, deployment, or provider submission.

Installed package metadata uses that same assistant snapshot path, and the real package files are written under:

- `.forge/assistant-packages/<package-id>/manifest.json`
- `.forge/assistant-packages/<package-id>/assistant-snapshot.json`

Re-creating the same installed package overwrites those same files and upserts the same package metadata record. This is local assistant packaging only. It is not training, provider export, or deployment.

Uploaded project-source metadata also uses that same assistant snapshot path. The physical file copy remains in the existing workspace source storage lane:

- `.forge/sources/`

Parsed source summaries use that same assistant snapshot path, while raw file reads happen from the existing workspace-owned source copy in `.forge/sources/`.

Source-derived project examples use that same assistant snapshot path:

- `assistant.projectData.examples`

They can also be added to the existing default dataset through the same curated dataset flow used by browser-derived examples.

This is raw user-upload ingestion plus lightweight source parsing/classification only. It is not OCR, multimodal generation, or training yet.

## Current UI Surface

Run shows the latest saved browser artifact and one narrow promotion control:

- `Save as project example`

If the artifact has already been promoted, Run shows a compact saved state instead of offering the action again.

When the latest saved artifact already maps to a saved project example, Run can also show:

- `Add to dataset`
- `Added to dataset`

Once the default dataset has curated items, Run can also show:

- `Prepare dataset`
- `Prepared dataset`
- prepared record count
- normalized text ready count
- last prepared time
- export filename/path

Build > Knowledge can now also show one compact training-draft card with:

- `Prepare dataset`
- `Create training draft`
- `Verify manifest`
- prepared record count
- normalized text ready count
- manifest filename/path
- workspace root
- derived absolute manifest path
- draft updated time
- manifest verification state

`Training draft ready` means draft metadata exists. `Manifest present` means file existence was explicitly verified. This is still package creation only. It does not mean training has happened.

Build > Knowledge can now also show one compact installed-package card with:

- `Create installed package`
- `Verify package manifest`
- workspace root
- package path
- manifest path
- derived absolute manifest path
- snapshot path
- package summary counts
- manifest verification state

`Installed package ready` means local installed-package metadata exists. `Manifest present` means file existence was explicitly verified. This is still local packaging only. It does not mean training, provider export, or deployment has happened.

Build / Knowledge now also shows a compact `Uploaded project sources` section for raw user-supplied files stored durably in the workspace.

That section can also show:

- `Parse sources`
- parse/classification status
- parser kind for supported text-like files
- one compact preview/summary line for parsed files
- `Save as project example` for parsed text-like uploads
- `Saved to project examples` when a source has already been curated
- `Add to dataset` / `Added to dataset` when the saved source-derived example is handed off into the default dataset

This is source curation only. It is not training, semantic understanding, or a general document editor.

## Deterministic Example Use

Promoted project examples now have one narrow deterministic usage path.

- New supported browser task runs retrieve up to a few relevant saved examples from `assistant.projectData.examples`
- Retrieval is assistant-scoped, dependency-light, and deterministic
- It uses simple overlap scoring on:
  - source site
  - example title
  - example summary
  - source URL fragments
- The retrieved example ids are linked onto the browser task run for visibility and resume durability

This is not training, fine-tuning, embeddings, or semantic memory. It is a small deterministic reuse seam for user-approved project examples.

Dataset curation is also not training. It is durable preparation for future training/generation flows using curated, user-approved records rather than raw runtime captures.

## Current Runtime Effect

The first runtime effect is intentionally narrow:

- during YouTube `rank-results`, a visible candidate can get a small score boost when it closely matches a retrieved saved example
- the boost is soft and capped
- if no meaningful example match exists, behavior stays close to baseline
- Google search runs may still retrieve and display relevant examples, but they do not change result selection behavior yet

## Non-goals for This Step

This step does not add:

- embeddings or vector search
- model training or provider-specific fine-tuning/export adapters
- training or fine-tuning
- parsing or OCR for all uploaded modalities
- a project-data browser or editor
- weighting, ranking, or curation workflows
- non-browser ingestion modalities
