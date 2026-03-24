import type { StatusTone } from './domain';

export type BuilderStyle = 'operator' | 'evaluator' | 'platform';

export type BuildStep =
  | 'identity'
  | 'knowledge'
  | 'model'
  | 'capabilities'
  | 'validate'
  | 'activate';

export type RuntimeStatus = 'Idle' | 'Running' | 'Paused';

export type ValidationReadiness = 'Not run' | 'Needs attention' | 'Ready';

export type ValidationCheckStatus = 'pass' | 'warn' | 'pending';

export type CapabilityLevel = 'Off' | 'Ask first' | 'Review' | 'Enabled';

export type AssistantVersionState = 'Active' | 'Archived';

export interface WorkspaceConfig {
  id: string;
  name: string;
  path: string;
  summary: string;
  storageUsed: string;
  builderStyle: BuilderStyle;
}

export type PreparationStatus = 'Pending' | 'Prepared' | 'Unsupported' | 'Failed';

export interface AssistantKnowledgeSource {
  id: string;
  sourceId: string;
  name: string;
  type: string;
  summary: string;
  status: 'Ready' | 'Indexing' | 'Needs review';
  prepStatus?: PreparationStatus;
  sourceCount: number;
  updatedAt: string;
}

export interface WorkspaceSourceRecord {
  id: string;
  displayName: string;
  kind: 'file' | 'folder';
  category: string;
  originalPath: string;
  storedPath: string;
  importMode: 'Copied' | 'Preview reference';
  importedAt: string;
  modifiedAt: string | null;
  sizeBytes: number | null;
  itemCount: number;
  status: 'Ready' | 'Needs review' | 'Missing';
  prepStatus: PreparationStatus;
  chunkCount?: number;
  lastPreparedAt?: string;
  errorReason?: string;
}

export interface AssistantCapabilityChoice {
  id: string;
  name: string;
  group: string;
  summary: string;
  level: CapabilityLevel;
}

export type OperatingMode = 'guarded' | 'full-control';

export interface AssistantConfiguration {
  name: string;
  purpose: string;
  domain: string;
  mission: string;
  tone: string;
  summary: string;
  modelMode: string;
  advancedMode: string;
  knowledge: AssistantKnowledgeSource[];
  capabilities: AssistantCapabilityChoice[];
  operatingMode?: OperatingMode;
}

export interface ValidationCheck {
  id: string;
  label: string;
  detail: string;
  status: ValidationCheckStatus;
}

export interface AssistantDraftState {
  configuration: AssistantConfiguration;
  buildStep: BuildStep;
  validation: {
    readiness: ValidationReadiness;
    lastRunAt: string | null;
    checks: ValidationCheck[];
  };
  basedOnVersionId: string | null;
  updatedAt: string;
}

export interface AssistantVersion {
  id: string;
  label: string;
  createdAt: string;
  summary: string;
  state: AssistantVersionState;
  configuration: AssistantConfiguration;
}

export interface RunMessageSource {
  sourceId: string;
  sourceName: string;
  snippet: string;
  score: number;
}

export type ActionType =
  | 'open-file'
  | 'open-folder'
  | 'open-url'
  | 'run-command'
  | 'read-file'
  | 'write-file'
  | 'browser-reset'
  | 'connect-browser'
  | 'browser-navigate'
  | 'browser-read-page'
  | 'browser-refresh'
  | 'browser-back'
  | 'browser-click'
  | 'browser-type'
  | 'browser-press-key'
  | 'browser-wait-for-selector'
  | 'browser-wait-for-text'
  | 'browser-assert-selector'
  | 'browser-screenshot'
  | 'browser-list-tabs'
  | 'browser-switch-tab'
  | 'browser-close-tab'
  | 'browser-new-tab'
  | 'browser-go-to-url'
  | 'browser-clear-field'
  | 'browser-wait-for-url'
  | 'browser-get-element-text'
  | 'browser-run-sequence';

export type BrowserStepType =
  | 'browser-navigate'
  | 'browser-read-page'
  | 'browser-click'
  | 'browser-type'
  | 'browser-press-key'
  | 'browser-wait-for-selector'
  | 'browser-wait-for-text'
  | 'browser-assert-selector'
  | 'browser-screenshot'
  | 'browser-list-tabs'
  | 'browser-switch-tab'
  | 'browser-close-tab'
  | 'browser-new-tab'
  | 'browser-go-to-url'
  | 'browser-clear-field'
  | 'browser-wait-for-url'
  | 'browser-get-element-text';

export interface BrowserSequenceStep {
  raw: string;
  type: BrowserStepType;
  payloadTemplate: Record<string, any>;
}
export type ActionStatus = 'Requested' | 'Approved' | 'Denied' | 'Running' | 'Completed' | 'Failed';

export interface RunAction {
  id: string;
  type: ActionType;
  payload: any;
  status: ActionStatus;
  result?: string;
  error?: string;
  requestedAt: string;
  completedAt?: string;
}

export interface RunMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  requiresApproval?: boolean;
  sources?: RunMessageSource[];
  isLoading?: boolean;
  action?: RunAction;
}

export type RunArtifactStatus = 'Ready' | 'Pending';

export interface GenericRunArtifact {
  id: string;
  kind: 'generic';
  label: string;
  summary: string;
  status: RunArtifactStatus;
  createdAt: string;
}

export interface AssistantRuntimeState {
  status: RuntimeStatus;
  lastRunAt: string | null;
  conversation: RunMessage[];
  contextNotes: string[];
  artifacts: RunArtifact[];
  activeVersionId: string | null;
}

export type ProjectExampleStatus = 'Ready';

export type ProjectDatasetStatus = 'Ready';

export type ProjectDatasetItemStatus = 'Ready';

export type ProjectDatasetExportStatus = 'Ready';

export type ProjectTrainingDraftStatus = 'Ready';

export type ProjectAssistantPackageStatus = 'Installed';

export type ProjectSourceStatus = 'Ready';

export type ProjectSourceContentCategory = 'text' | 'structured' | 'image' | 'audio' | 'video' | '3d' | 'other';

export type ProjectSourceParseStatus = 'classified-only' | 'parsed' | 'failed';

export type ProjectSourceParserKind = 'none' | 'plain-text' | 'markdown' | 'json' | 'csv';

export type ProjectExampleKind = 'browser-captured-example' | 'uploaded-source-example';

export interface BrowserCapturedProjectExampleProvenance {
  sourceArtifactKind: 'browser-captured-result';
  captureStepKey: 'capture-structured-output';
}

export interface UploadedSourceProjectExampleProvenance {
  sourceKind: 'uploaded-project-source';
  sourceId: string;
  workspaceSourceId: string;
  parserKind: ProjectSourceParserKind;
  contentCategory: ProjectSourceContentCategory;
  relativePath: string;
}

export interface ProjectExampleRecord {
  id: string;
  sourceArtifactId: string | null;
  sourceRunId: string | null;
  assistantId: string;
  workspaceId: string | null;
  kind: ProjectExampleKind;
  title: string;
  summary: string;
  sourceSite: BrowserTaskSourceSite | null;
  sourceUrl: string | null;
  sourceId: string | null;
  workspaceSourceId: string | null;
  sourcePath: string | null;
  createdAt: string;
  promotedAt: string;
  status: ProjectExampleStatus;
  provenance: BrowserCapturedProjectExampleProvenance | UploadedSourceProjectExampleProvenance;
}

export interface ProjectDatasetItem {
  id: string;
  datasetId: string;
  sourceExampleId: string;
  sourceArtifactId: string | null;
  sourcePath: string | null;
  title: string;
  summary: string;
  sourceSite: BrowserTaskSourceSite | null;
  sourceUrl: string | null;
  createdAt: string;
  addedAt: string;
  status: ProjectDatasetItemStatus;
  provenance: {
    sourceExampleKind: ProjectExampleKind;
    sourceArtifactKind: 'browser-captured-result' | null;
  };
}

export interface ProjectDataset {
  id: string;
  assistantId: string;
  workspaceId: string | null;
  name: string;
  kind: 'training-example-dataset';
  createdAt: string;
  updatedAt: string;
  status: ProjectDatasetStatus;
  itemCount: number;
  items: ProjectDatasetItem[];
}

export interface PreparedDatasetRecord {
  id: string;
  datasetExportId: string;
  sourceDatasetItemId: string;
  sourceExampleId: string;
  title: string;
  summary: string;
  sourceSite: BrowserTaskSourceSite | null;
  sourceUrl: string | null;
  sourcePath: string | null;
  contentAvailable: boolean;
  contentKind: 'metadata-only' | 'normalized-text';
  contentText: string | null;
  contentPreview: string | null;
  contentSourceParserKind: ProjectSourceParserKind | null;
  createdAt: string;
  provenance: {
    sourceDatasetKind: 'training-example-dataset';
    sourceExampleKind: ProjectExampleKind;
    sourceArtifactKind: 'browser-captured-result' | null;
  };
}

export interface ProjectDatasetExport {
  id: string;
  datasetId: string;
  assistantId: string;
  workspaceId: string | null;
  name: string;
  kind: 'training-prepared-dataset-export';
  schemaVersion: 'v1';
  createdAt: string;
  updatedAt: string;
  status: ProjectDatasetExportStatus;
  recordCount: number;
  sourceItemCount: number;
  textReadyRecordCount: number;
  exportedPath: string;
}

export interface ProjectTrainingDraftModalitySummary {
  normalizedTextRecordCount: number;
  metadataOnlyRecordCount: number;
}

export interface ProjectTrainingDraft {
  id: string;
  assistantId: string;
  workspaceId: string | null;
  sourceDatasetId: string;
  sourceDatasetExportId: string;
  name: string;
  kind: 'prepared-dataset-training-draft';
  schemaVersion: 'v1';
  createdAt: string;
  updatedAt: string;
  status: ProjectTrainingDraftStatus;
  recordCount: number;
  textReadyRecordCount: number;
  sourceExportPath: string;
  manifestPath: string;
  manifestExists: boolean | null;
  manifestVerifiedAt: string | null;
  modalitySummary: ProjectTrainingDraftModalitySummary;
  provenance: {
    sourceExportKind: 'training-prepared-dataset-export';
  };
}

export interface ProjectAssistantPackageSummary {
  uploadedSourceCount: number;
  projectExampleCount: number;
  datasetCount: number;
  trainingDraftCount: number;
  hasDefaultTrainingDraft: boolean;
}

export interface ProjectAssistantPackage {
  id: string;
  assistantId: string;
  workspaceId: string | null;
  name: string;
  kind: 'local-assistant-package';
  schemaVersion: 'v1';
  createdAt: string;
  updatedAt: string;
  status: ProjectAssistantPackageStatus;
  sourceTrainingDraftId: string | null;
  sourceDatasetExportId: string | null;
  sourceManifestPath: string | null;
  packagePath: string;
  manifestPath: string;
  snapshotPath: string;
  manifestExists: boolean | null;
  manifestVerifiedAt: string | null;
  summary: ProjectAssistantPackageSummary;
  provenance: {
    packagingStrategy: 'assistant-install-v1';
  };
}

export interface ProjectSourceParse {
  sourceId: string;
  assistantId: string;
  workspaceId: string | null;
  status: ProjectSourceParseStatus;
  parserKind: ProjectSourceParserKind;
  parsedAt: string;
  contentCategory: ProjectSourceContentCategory;
  detectedFormat: string | null;
  textPreview: string | null;
  lineCount: number | null;
  characterCount: number | null;
  recordCount: number | null;
  summary: string;
  provenance: {
    strategy: 'extension-mime-v1';
    workspaceSourceId: string;
  };
}

export interface ProjectSourceRecord {
  id: string;
  assistantId: string;
  workspaceId: string | null;
  workspaceSourceId: string;
  kind: 'uploaded-file';
  originalFilename: string;
  storedFilename: string;
  relativePath: string;
  fileExtension: string;
  mimeType: string | null;
  byteSize: number | null;
  createdAt: string;
  importedAt: string;
  status: ProjectSourceStatus;
  sourceOrigin: 'user-upload';
  contentCategory: ProjectSourceContentCategory;
  dedupeKey: string;
  parse: ProjectSourceParse | null;
  provenance: {
    importMode: 'copied-to-workspace';
  };
}

export interface PreparedDatasetExportFilePayload {
  schemaVersion: 'v1';
  datasetId: string;
  datasetName: string;
  assistantId: string;
  workspaceId: string | null;
  exportedAt: string;
  sourceItemCount: number;
  recordCount: number;
  textReadyRecordCount: number;
  records: PreparedDatasetRecord[];
}

export interface DatasetExportWriteResult {
  exportedPath: string;
}

export interface BrowserRunEvidenceBundleWriteResult {
  evidencePath: string;
  summaryPath: string | null;
}

export interface ProjectTrainingDraftManifestPayload {
  schemaVersion: 'v1';
  trainingDraftId: string;
  name: string;
  kind: 'prepared-dataset-training-draft';
  assistantId: string;
  workspaceId: string | null;
  sourceDatasetId: string;
  sourceDatasetExportId: string;
  sourceExportPath: string;
  createdAt: string;
  updatedAt: string;
  recordCount: number;
  textReadyRecordCount: number;
  modalitySummary: ProjectTrainingDraftModalitySummary;
  notes: string[];
}

export interface ProjectAssistantPackageManifestPayload {
  schemaVersion: 'v1';
  packageId: string;
  name: string;
  kind: 'local-assistant-package';
  assistantId: string;
  workspaceId: string | null;
  createdAt: string;
  updatedAt: string;
  status: ProjectAssistantPackageStatus;
  sourceTrainingDraftId: string | null;
  sourceDatasetExportId: string | null;
  sourceTrainingDraftManifestPath: string | null;
  sourceDatasetExportPath: string | null;
  packagePath: string;
  manifestPath: string;
  snapshotPath: string;
  summary: ProjectAssistantPackageSummary;
}

export interface ProjectAssistantPackageSnapshotPayload {
  schemaVersion: 'v1';
  packageId: string;
  assistantId: string;
  workspaceId: string | null;
  packagedAt: string;
  assistant: {
    createdAt: string;
    activeVersionId: string | null;
    buildStep: BuildStep;
    validationReadiness: ValidationReadiness;
    configuration: AssistantConfiguration;
    activeVersion: {
      id: string;
      label: string;
      createdAt: string;
      summary: string;
    } | null;
  };
  projectDataSummary: ProjectAssistantPackageSummary;
  references: {
    sourceTrainingDraftId: string | null;
    sourceDatasetExportId: string | null;
    sourceTrainingDraftManifestPath: string | null;
    sourceDatasetExportPath: string | null;
  };
}

export interface AssistantPackageWritePayload {
  packageId: string;
  manifest: Omit<ProjectAssistantPackageManifestPayload, 'packagePath' | 'manifestPath' | 'snapshotPath'>;
  snapshot: ProjectAssistantPackageSnapshotPayload;
}

export interface TrainingDraftManifestWriteResult {
  manifestPath: string;
}

export interface TrainingDraftManifestVerifyResult {
  exists: boolean;
}

export interface AssistantPackageWriteResult {
  packagePath: string;
  manifestPath: string;
  snapshotPath: string;
}

export interface AssistantPackageManifestVerifyResult {
  exists: boolean;
}

export type BrowserSkillKind =
  | 'search_open_result'
  | 'structured_extraction'
  | 'shopping_open_verified_pdp'
  | 'shopping_add_to_cart';

export type BrowserFamilyKind =
  | 'shopping'
  | 'search_open_result'
  | 'structured_extraction'
  | 'form_fill_submit'
  | 'download_upload';

export type BrowserFamilyExecutionMode = 'normal' | 'compiled_skill';

export interface BrowserFamilyContractProfile {
  requiredPreconditions: string[];
  expectedPostconditions: string[];
  requiredEffectTypes: BrowserEffectType[];
  commonFailureCategories: string[];
}

export interface BrowserFamilyIntentSummary {
  familyKind: BrowserFamilyKind;
  normalizedGoal: string;
  familyConstraints: string[];
  effectExpectations: BrowserEffectType[];
  stopBoundaries: string[];
  clarificationNeeded: boolean;
  clarificationReason: string | null;
  shoppingIntent?: ShoppingTaskIntent;
}

export type BrowserSkillPackageStatus = 'draft' | 'ready' | 'deprecated' | 'failed_validation';

export type BrowserSkillParameterKind = 'string' | 'number' | 'domain';

export type BrowserSkillTemplateParameterBindingField =
  | 'task.query'
  | 'task.selectionContext'
  | 'search-query.params.query'
  | 'search-query.params.url'
  | 'compare-options.params.priceCeilingUsd';

export interface BrowserSkillParameter {
  name: string;
  kind: BrowserSkillParameterKind;
  required: boolean;
  description: string;
  sourceExtractionMethod: string;
  normalizationRule: string | null;
  exampleValue: string | number | null;
}

export interface BrowserSkillTemplateParameterBinding {
  field: BrowserSkillTemplateParameterBindingField;
  parameterName: string;
  placeholder: string;
}

export interface BrowserSkillTemplateStep {
  stepKey: string;
  kind: BrowserTaskStepKind;
  baseStep: BrowserTaskStepDefinition;
  fixedActionSpec: BrowserActionSpec | null;
  fixedVerification: BrowserTaskStepVerification | null;
  parameterBindings: BrowserSkillTemplateParameterBinding[];
  stableAnchors: string[];
}

export interface BrowserSkillTemplate {
  summary: string;
  normalizedGoal: string;
  query: string;
  selectionContext: string;
  sourceSite: BrowserTaskSourceSite | null;
  sourceGoal: BrowserTaskSourceGoal | null;
  targetDomain: string | null;
  constraints: string[];
  assumptions: string[];
  previewCommands: string[];
  shoppingIntent?: ShoppingTaskIntent;
  steps: BrowserSkillTemplateStep[];
}

export interface BrowserSkillContract {
  requiredPreconditions: string[];
  expectedPostconditions: string[];
  requiredEffectTypes: BrowserEffectType[];
  approvalRequirements: string[];
  evidenceRequirements: string[];
  verifierRequirements: string[];
  driftSensitivityNotes: string[];
  familyContractSummary?: BrowserFamilyContractProfile;
}

export interface BrowserSkillSourceRunLink {
  runId: string;
  evidenceBundlePath: string | null;
  outcomeStatus: BrowserRunOutcomeSummary['outcomeStatus'];
  verifierIds: string[];
}

export interface BrowserSkillArtifactPaths {
  manifestPath: string;
  templatePath: string;
  contractPath: string;
}

export interface BrowserSkillArtifactVerification {
  manifestExists: boolean | null;
  templateExists: boolean | null;
  contractExists: boolean | null;
  verifiedAt: string | null;
}

export type BrowserSkillHealthComputedStatus = 'unknown' | 'healthy' | 'flaky' | 'degraded' | 'broken';

export type BrowserSkillHealthStatus = BrowserSkillHealthComputedStatus | 'disabled';

export type BrowserSkillHealthCheckMode = 'manual' | 'ci' | 'nightly_like' | 'smoke';

export type BrowserSkillFailureTriageCategory =
  | 'selector_drift'
  | 'anchor_drift'
  | 'layout_or_dom_shift'
  | 'auth_or_session_variance'
  | 'anti_bot_or_rate_limit'
  | 'verifier_gap'
  | 'infrastructure_error'
  | 'policy_or_approval_block'
  | 'fallback_before_dispatch'
  | 'unknown';

export type BrowserSkillDriftSignalKind =
  | 'anchor_mismatch'
  | 'selector_missing'
  | 'selector_present_but_wrong_region'
  | 'layout_shift'
  | 'semantic_role_shift'
  | 'auth_flow_variance'
  | 'anti_bot_trigger'
  | 'verifier_contract_mismatch'
  | 'infrastructure_error'
  | 'action_target_resolution_change'
  | 'domain_redirect_variance'
  | 'runtime_fallback_used'
  | 'unknown';

export type BrowserSkillDriftSignalSeverity = 'info' | 'warning' | 'critical';

export interface BrowserSkillDriftSignal {
  kind: BrowserSkillDriftSignalKind;
  severity: BrowserSkillDriftSignalSeverity;
  observedAt: string;
  stepKey: string | null;
  reason: string;
  evidenceRef: string | null;
  beforeValue: string | null;
  afterValue: string | null;
}

export interface BrowserSkillFailureTriage {
  category: BrowserSkillFailureTriageCategory;
  reason: string;
  firstFailedStepKey: string | null;
  evidenceRefs: string[];
  driftSignals: BrowserSkillDriftSignal[];
}

export interface BrowserSkillHealthCheckRun {
  trialIndex: number;
  runId: string | null;
  runStatus: BrowserTaskRunStatus | 'stopped_at_approval' | 'selection_failed';
  success: boolean;
  startedAt: string;
  completedAt: string;
  stoppedAtApproval: boolean;
  outcomeStatus: BrowserRunOutcomeSummary['outcomeStatus'] | null;
  failureCategory: BrowserSkillFailureTriageCategory | null;
  failureReason: string | null;
  firstFailedStepKey: string | null;
  evidenceBundlePath: string | null;
  outcomeSummaryPath: string | null;
  fallbackReason: string | null;
  verifierResults: Array<Pick<BrowserRunVerifierResult, 'id' | 'status' | 'reason'>>;
}

export interface BrowserSkillHealthReportPaths {
  latestPath: string;
  historyPath: string;
}

export interface BrowserSkillHealthSummary {
  computedStatus: BrowserSkillHealthComputedStatus;
  effectiveStatus: BrowserSkillHealthStatus;
  autoUseEnabled: boolean;
  trialCount: number;
  passCount: number;
  passRate: number | null;
  lastCheckedAt: string | null;
  lastHealthyAt: string | null;
  dominantFailureCategory: BrowserSkillFailureTriageCategory | null;
  recentFailureCategories: BrowserSkillFailureTriageCategory[];
  healthReasonSummary: string | null;
  latestHealthReportPath: string | null;
}

export interface BrowserSkillHealthReport {
  id: string;
  schemaVersion: 'v1';
  skillId: string;
  workspaceId: string | null;
  createdAt: string;
  updatedAt: string;
  status: BrowserSkillHealthStatus;
  checkMode: BrowserSkillHealthCheckMode;
  trialCount: number;
  passCount: number;
  passRate: number;
  lastHealthyAt: string | null;
  lastCheckedAt: string;
  dominantFailureCategory: BrowserSkillFailureTriageCategory | null;
  recentFailureCategories: BrowserSkillFailureTriageCategory[];
  driftSignals: BrowserSkillDriftSignal[];
  sourceRunIds: string[];
  sourceSkillVersion: 'v1' | null;
  healthReasonSummary: string;
  evidenceRefs: string[];
  reportPaths: BrowserSkillHealthReportPaths;
  checkRuns: BrowserSkillHealthCheckRun[];
  provenance: Record<string, unknown>;
}

export interface BrowserSkillHealthReportWritePayload {
  skillId: string;
  report: BrowserSkillHealthReport;
  historyKey?: string | null;
}

export interface BrowserSkillHealthReportWriteResult {
  latestPath: string;
  historyPath: string;
}

export interface BrowserSkillHealthReportVerifyResult {
  latestExists: boolean;
  historyExists: boolean;
}

export interface BrowserSkillHealthCheckContext {
  skillId: string;
  checkMode: BrowserSkillHealthCheckMode;
  reportId: string;
  trialIndex: number;
  stoppedAtApproval: boolean;
}

export type BrowserSkillPatchStatus = 'draft' | 'ready_for_review' | 'accepted' | 'rejected' | 'promoted' | 'superseded';

export type BrowserSkillPatchChangeKind =
  | 'selector_update'
  | 'anchor_update'
  | 'region_classification_update'
  | 'contract_precondition_update'
  | 'contract_postcondition_update'
  | 'verifier_cue_update'
  | 'parameter_binding_update'
  | 'step_guard_update'
  | 'health_threshold_adjustment'
  | 'metadata_only';

export interface BrowserSkillPatchChange {
  kind: BrowserSkillPatchChangeKind;
  path: string;
  beforeValue: any;
  afterValue: any;
  confidence: number;
  reason: string;
  evidenceRef: string | null;
  requiresHumanReview: boolean;
}

export interface BrowserSkillPatchProposal {
  id: string;
  schemaVersion: 'v1';
  skillId: string;
  sourceSkillVersion: string | null;
  proposedSkillVersion: string;
  workspaceId: string | null;
  createdAt: string;
  updatedAt: string;
  status: BrowserSkillPatchStatus;
  triggerType: 'drift_report' | 'manual' | 'health_check_failure';
  dominantFailureCategory: BrowserSkillFailureTriageCategory | null;
  summary: string;
  rationale: string;
  proposedChanges: BrowserSkillPatchChange[];
  sourceEvidenceRefs: string[];
  sourceHealthReportPath: string | null;
  sourceRunIds: string[];
  reviewNotes: string[];
  artifactPaths: {
    proposalPath: string;
    diffPath: string;
  };
  provenance: Record<string, unknown>;
}

export interface BrowserSkillPatchProposalWritePayload {
  skillId: string;
  patchId: string;
  proposal: BrowserSkillPatchProposal;
}

export interface BrowserSkillPatchProposalWriteResult {
  proposalPath: string;
  diffPath: string;
}

export interface BrowserSkillPatchProposalVerifyResult {
  proposalExists: boolean;
  diffExists: boolean;
}

export interface BrowserSkillPackage {
  id: string;
  schemaVersion: 'v1';
  assistantId: string;
  workspaceId: string | null;
  createdAt: string;
  updatedAt: string;
  status: BrowserSkillPackageStatus;
  sourceRunIds: string[];
  sourceEvidenceRefs: string[];
  sourceTaskKinds: string[];
  sourceSite: BrowserTaskSourceSite | null;
  sourceGoal: BrowserTaskSourceGoal | null;
  name: string;
  description: string;
  skillKind: BrowserSkillKind;
  familyKind?: BrowserFamilyKind;
  supportedDomains: string[];
  parameterSchema: BrowserSkillParameter[];
  template: BrowserSkillTemplate;
  contract: BrowserSkillContract;
  effectSummary: BrowserEffectType[];
  provenance: Record<string, unknown>;
  artifactPaths: BrowserSkillArtifactPaths;
  validation: BrowserSkillArtifactVerification;
  sourceRuns: BrowserSkillSourceRunLink[];
  health: BrowserSkillHealthSummary | null;
  activeVersionId?: string;
}

export type BrowserSkillExecutionMode = 'compiled_skill' | 'normal_runtime';

export interface BrowserSkillExecutionSummary {
  mode: BrowserSkillExecutionMode;
  skillId: string | null;
  skillName: string | null;
  sourceSkillVersion: 'v1' | null;
  parameterBindings: Record<string, string | number>;
  contractSatisfied: boolean | null;
  fallbackReason: string | null;
  sourceRunId: string | null;
  healthStatus: BrowserSkillHealthStatus | null;
  latestHealthReportPath: string | null;
  healthWarning: string | null;
}

export interface BrowserSkillPackageManifestPayload
  extends Omit<BrowserSkillPackage, 'template' | 'contract' | 'validation'> {}

export interface BrowserSkillPackageWritePayload {
  skillId: string;
  versionId?: string;
  manifest: BrowserSkillPackageManifestPayload;
  template: BrowserSkillTemplate;
  contract: BrowserSkillContract;
}

export interface BrowserSkillPackageWriteResult {
  manifestPath: string;
  templatePath: string;
  contractPath: string;
}

export interface BrowserSkillPackageVerifyResult {
  manifestExists: boolean;
  templateExists: boolean;
  contractExists: boolean;
}

export interface WorkspaceSourceTextReadResult {
  content: string;
}

export interface AssistantProjectDataState {
  examples: ProjectExampleRecord[];
  datasets: ProjectDataset[];
  datasetExports: ProjectDatasetExport[];
  sources: ProjectSourceRecord[];
  trainingDrafts: ProjectTrainingDraft[];
  installedPackages: ProjectAssistantPackage[];
  browserSkills: BrowserSkillPackage[];
  browserSkillPatches?: BrowserSkillPatchProposal[];
}

export interface RetrievedProjectExampleLink {
  exampleId: string;
  score: number;
  reason: string;
}

export interface AssistantRecord {
  id: string;
  createdAt: string;
  activeVersionId: string | null;
  draft: AssistantDraftState;
  versions: AssistantVersion[];
  runtime: AssistantRuntimeState;
  projectData: AssistantProjectDataState;
}

export interface ActivityEntry {
  id: string;
  assistantId: string | null;
  category:
    | 'Assistant'
    | 'Draft'
    | 'Knowledge'
    | 'Model'
    | 'Capabilities'
    | 'Validate'
    | 'Activate'
    | 'Run'
    | 'System';
  title: string;
  summary: string;
  level: 'Info' | 'Warning' | 'Error';
  timestamp: string;
  detail: string[];
}

export interface AppSettings {
  appearance: 'Graphite';
  updateChannel: 'Preview' | 'Stable';
  privacyMode: 'Local only' | 'Connected later';
  commandHints: boolean;
  launchToRun: boolean;
}

export interface AssistantStatusDescriptor {
  label: string;
  tone: StatusTone;
  detail: string;
}

export interface WorkspaceSnapshot {
  version: 1;
  updatedAt: string;
  workspace: WorkspaceConfig;
  builderStyle: BuilderStyle;
  assistants: AssistantRecord[];
  sources: WorkspaceSourceRecord[];
  selectedAssistantId: string | null;
  lastRoute: string;
  activity: ActivityEntry[];
  settings: AppSettings;
}

export interface BrowserSession {
  id: string;
  url: string;
  title: string;
  isLoading: boolean;
  lastNavigatedAt: string | null;
  history: string[];
  bridgeStatus: 'disconnected' | 'launching' | 'connected' | 'failed';
  bridgeKind: 'chrome' | 'edge';
  bridgeMode: 'attached-debug-browser' | 'real-profile-debug-browser' | 'managed-browser' | 'browser-extension';
  preferredBridgeMode: 'attached-debug-browser' | 'real-profile-debug-browser' | 'managed-browser' | 'browser-extension';
  isManagedSession: boolean;
  contextLabel: string;
  usedFallback: boolean;
  diagnostics: string[];
  profileName: string | null;
  profileDirectory: string | null;
  sessionId: string | null;
  targetId: string | null;
  lastReadAt: string | null;
  lastError: string | null;
}

export type BrowserTaskSourceSite = 'google' | 'youtube' | 'shopping' | 'web';

export type BrowserTaskSourceGoal =
  | 'search'
  | 'open_best_result'
  | 'play_video'
  | 'compare_options'
  | 'extract_info'
  | 'fill_form'
  | 'upload_file'
  | 'download_file';

export type BrowserOperatorExpectationKind =
  | 'google-home'
  | 'google-results'
  | 'youtube-home'
  | 'youtube-results'
  | 'youtube-watch-page'
  | 'shopping-results'
  | 'shopping-product-page'
  | 'target-domain-page'
  | 'opened-result'
  | 'side-effect-result';

export type BrowserTaskRunStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'blocked'
  | 'cancelled';

export type BrowserTaskRunStepStatus = BrowserTaskRunStatus;

export type BrowserTaskStepKind =
  | 'navigate'
  | 'search-query'
  | 'extract-results'
  | 'rank-results'
  | 'select-result'
  | 'open-result'
  | 'inspect-page'
  | 'extract-info'
  | 'compare-options'
  | 'prepare-side-effect'
  | 'verify-result'
  | 'verify-page'
  | 'capture-structured-output'
  | 'fill-form'
  | 'prepare-submit'
  | 'verify-submit'
  | 'prepare-upload'
  | 'verify-file-operation';

export type BrowserTaskResultCandidateKind = 'product' | 'navigation' | 'filter' | 'promo' | 'unknown';

export type BrowserTaskProductPageActionKind =
  | 'add_to_cart'
  | 'buy_now'
  | 'go_to_cart'
  | 'checkout'
  | 'quantity_control'
  | 'unknown';

export type BrowserTaskProductPageActionRegion = 'primary' | 'sticky' | 'modal' | 'related_item' | 'unknown';

export type BrowserTaskProductPageActionControlType =
  | 'button'
  | 'input_submit'
  | 'input_button'
  | 'anchor'
  | 'role_button'
  | 'unknown';

export type BrowserTaskProductPageActionSourcePass = 'strict-buybox' | 'fallback-buybox';

export type BrowserPurchaseFailureCategory =
  | 'action_target_not_found'
  | 'action_target_not_trusted'
  | 'no_purchase_control_candidates'
  | 'found_candidates_but_none_primary'
  | 'primary_control_missing_kind_mapping'
  | 'candidate_rejected_no_href_but_button_like'
  | 'only_related_item_controls_found'
  | 'purchase_control_found_but_not_visible'
  | 'purchase_control_found_but_disabled'
  | 'action_dispatched_no_state_change'
  | 'variant_or_option_required'
  | 'live_content_context_failure'
  | 'post_click_verification_failed'
  | 'unknown_purchase_action_failure';

export type BrowserCommitFailureCategory =
  | 'precondition_failed'
  | 'policy_blocked'
  | 'approval_denied'
  | 'commit_not_allowed'
  | 'commit_dispatched_no_state_change'
  | 'postcondition_failed'
  | 'credential_use_not_allowed'
  | 'remote_write_target_invalid';

export type BrowserSearchOpenFailureCategory =
  | 'result_set_changed'
  | 'domain_constraint_mismatch'
  | 'result_selector_drift';

export type BrowserExtractionFailureCategory =
  | 'extraction_anchor_missing'
  | 'expected_field_missing'
  | 'extraction_contract_gap';

export type BrowserFormFillFailureCategory =
  | 'field_resolver_missing'
  | 'field_binding_invalid'
  | 'submit_control_untrusted'
  | 'confirmation_cue_missing';

export type BrowserDownloadUploadFailureCategory =
  | 'upload_control_missing'
  | 'file_binding_invalid'
  | 'download_not_materialized'
  | 'file_op_confirmation_missing';

export type BrowserRunFailureSubcategory =
  | BrowserPurchaseFailureCategory
  | BrowserCommitFailureCategory
  | BrowserSearchOpenFailureCategory
  | BrowserExtractionFailureCategory
  | BrowserFormFillFailureCategory
  | BrowserDownloadUploadFailureCategory;

export interface BrowserTaskResultCandidate {
  text: string;
  href: string | null;
  selector: string | null;
  ordinal: number | null;
  candidateKind: BrowserTaskResultCandidateKind;
  priceText: string | null;
  contextText: string | null;
}

export interface BrowserTaskSelectedResultTarget {
  title: string;
  selector: string | null;
  href: string | null;
  ordinal: number | null;
  candidateKind: BrowserTaskResultCandidateKind;
  priceText: string | null;
  reason: string;
}

export interface BrowserTaskProductPageActionCandidate {
  kind: BrowserTaskProductPageActionKind;
  selector: string | null;
  href: string | null;
  visibleText: string;
  controlId: string | null;
  controlName: string | null;
  containerHint: string | null;
  confidence: number;
  disabled: boolean;
  blockedReason: string | null;
  buyBoxRegion: BrowserTaskProductPageActionRegion;
  controlType: BrowserTaskProductPageActionControlType;
  sourcePass: BrowserTaskProductPageActionSourcePass;
  buyBoxSignals: string[];
}

export interface BrowserTaskPurchaseStateSnapshot {
  cartCount: number | null;
  subtotalToken: string | null;
  quantityToken: string | null;
  cartSuccessCues: string[];
  actionKinds: BrowserTaskProductPageActionKind[];
  primaryActionKind: BrowserTaskProductPageActionKind | null;
}

export interface BrowserTaskPageObservation {
  title: string;
  url: string;
  text: string;
  capturedAt: string;
  readyState: string | null;
  resultCandidates: BrowserTaskResultCandidate[];
  productPageActionCandidates: BrowserTaskProductPageActionCandidate[];
}

export interface BrowserTaskPendingApprovalAction {
  messageId: string | null;
  actionId: string;
  actionType: ActionType;
  stepKey: string;
  selector: string | null;
  url: string | null;
  approvalReason: string | null;
  pendingActionSummary: string | null;
  effectType: BrowserEffectType | null;
  actionSpecSummary: string | null;
  resolvedProductAction: BrowserTaskProductPageActionCandidate | null;
  validationPassed: boolean | null;
  validationReason: string | null;
  validationCategory: BrowserPurchaseFailureCategory | null;
  purchaseStateBefore: BrowserTaskPurchaseStateSnapshot | null;
}

export type BrowserTaskStepVerification =
  | {
      kind: 'page-cues';
      expectation: BrowserOperatorExpectationKind;
      expectedDomain?: string | null;
      urlIncludes?: string[];
      urlExcludes?: string[];
      titleIncludes?: string[];
      textIncludes?: string[];
      requireUrlChange?: boolean;
    }
  | {
      kind: 'structured-output';
      outputType: 'ranked-selection' | 'extracted-info' | 'compared-options' | 'captured-artifact';
      minimumItems?: number | null;
    };

export interface BrowserTaskCapturedArtifact {
  id: string;
  kind: 'browser-captured-result';
  status: 'Ready';
  label: string;
  summary: string;
  createdAt: string;
  assistantId: string;
  workspaceId: string | null;
  runId: string;
  prompt: string;
  sourceSite: BrowserTaskSourceSite;
  capturedAt: string;
  selectedTitle: string;
  selectedUrl: string;
  pageTitle: string;
  selectionReason: string;
  provenance: {
    captureStepKey: 'capture-structured-output';
    artifactKind: 'selected-page-summary';
  };
}

export type RunArtifact = GenericRunArtifact | BrowserTaskCapturedArtifact;

type BrowserTaskStepBase<K extends BrowserTaskStepKind, P> = {
  key: string;
  kind: K;
  label: string;
  description: string;
  successCriteria: string;
  maxAttempts: number;
  fallbackStepKey: string | null;
  requiresApproval: boolean;
  approvalReason: string | null;
  pendingActionSummary: string | null;
  verification: BrowserTaskStepVerification | null;
  params: P;
  output?: Record<string, unknown> | BrowserTaskCapturedArtifact | null;
};

export type BrowserTaskStepDefinition =
  | BrowserTaskStepBase<
      'navigate',
      {
        url: string;
        retryLimit: number;
      }
    >
  | BrowserTaskStepBase<
      'search-query',
      {
        site: 'google' | 'youtube' | 'shopping';
        query: string;
        url: string;
        retryLimit: number;
      }
    >
  | BrowserTaskStepBase<
      'extract-results',
      {
        source: 'current-page';
        resultType: 'video-results' | 'shopping-results' | 'search-results';
      }
    >
  | BrowserTaskStepBase<
      'rank-results',
      {
        strategy: 'visible-best-match' | 'constraint-aware-shortlist';
        selectionContext: string;
        maxCandidates: number | null;
      }
    >
  | BrowserTaskStepBase<
      'select-result',
      {
        source: 'ranked-results';
      }
    >
  | BrowserTaskStepBase<
      'open-result',
      {
        site: 'youtube' | 'shopping' | 'web';
        target: 'selected-result';
      }
    >
  | BrowserTaskStepBase<
      'inspect-page',
      {
        source: 'current-page';
        purpose: 'review-results-page' | 'review-target-page' | 'review-product-page';
      }
    >
  | BrowserTaskStepBase<
      'extract-info',
      {
        source: 'current-page';
        extraction: 'targeted-info' | 'option-list';
        query: string;
        maxItems: number | null;
      }
    >
  | BrowserTaskStepBase<
      'compare-options',
      {
        source: 'extracted-options';
        strategy: 'constraint-aware-shortlist';
        priceCeilingUsd: number | null;
        requiredKeywords: string[];
        preferredKeywords: string[];
        maxOptions: number | null;
      }
    >
  | BrowserTaskStepBase<
      'prepare-side-effect',
      {
        actionType: 'browser-click';
        actionPayload: Record<string, unknown>;
      }
    >
  | BrowserTaskStepBase<
      'verify-result',
      {
        source: 'current-page';
      }
    >
  | BrowserTaskStepBase<
      'verify-page',
      {
        retryLimit: number;
      }
    >
  | BrowserTaskStepBase<
      'capture-structured-output',
      {
        artifactKind: 'selected-page-summary';
      }
    >
  | BrowserTaskStepBase<
      'fill-form',
      {
        source: 'current-page';
        fields: Record<string, string>;
      }
    >
  | BrowserTaskStepBase<
      'prepare-submit',
      {
        actionType: 'browser-click';
        actionPayload: Record<string, unknown>;
      }
    >
  | BrowserTaskStepBase<
      'verify-submit',
      {
        source: 'current-page';
      }
    >
  | BrowserTaskStepBase<
      'prepare-upload',
      {
        actionType: 'browser-type';
        actionPayload: Record<string, unknown>;
        fileTarget: string;
      }
    >
  | BrowserTaskStepBase<
      'verify-file-operation',
      {
        operationType: 'upload' | 'download';
      }
    >;

export interface ShoppingConstraint {
  kind: string;
  value: string;
  operator: 'equals' | 'contains' | 'less_than' | 'greater_than' | 'has_property';
  sourceText: string;
  importance: 'hard' | 'soft';
  normalizedValue?: string | number;
}

export interface ShoppingTaskIntent {
  id: string;
  schemaVersion: 'v1';
  sourcePrompt: string;
  normalizedGoal: string;
  domainTarget: string | null;
  itemQuery: string;
  itemCategoryHint: string | null;
  hardConstraints: ShoppingConstraint[];
  softConstraints: ShoppingConstraint[];
  compatibilityRequirements: string[];
  missingCriticalInputs: string[];
  compareMode: 'single_best' | 'compare_few' | 'open_one' | 'unknown';
  intendedSideEffect: 'none' | 'add_to_cart' | 'buy' | 'checkout_prep' | 'unknown';
  stopBoundary: 'before_add_to_cart' | 'before_checkout' | 'before_purchase' | 'none' | 'unknown';
  confidenceNotes: string[];
  ambiguityFlags: string[];
  compiledSearchQueries: string[];
  clarificationNeeded: boolean;
  clarificationReason: string | null;
}

export interface ShoppingCandidateScore {
  titleMatchScore: number;
  categoryMatchScore: number;
  compatibilityScore: number;
  priceConstraintScore: number;
  hardConstraintViolations: string[];
  softConstraintViolations: string[];
  confidenceNotes: string[];
  rejectionReason: string | null;
  finalScore: number;
  selected: boolean;
}

export type BrowserEffectType =
  | 'ReadOnly'
  | 'RemoteWrite'
  | 'CredentialUse'
  | 'ExternalComm'
  | 'FinancialOrPurchase'
  | 'SessionStateChange'
  | 'DownloadFile'
  | 'UploadFile'
  | 'Unknown';

export type BrowserCommitState =
  | 'not_required'
  | 'pending_commit'
  | 'awaiting_approval'
  | 'approved'
  | 'denied'
  | 'committed'
  | 'verified'
  | 'failed';

export type BrowserVerificationState = 'not_applicable' | 'pending' | 'passed' | 'failed';

export type BrowserActionConditionStatus = 'pending' | 'passed' | 'failed' | 'skipped';

export type BrowserActionPreconditionKind =
  | 'domain_matches_target'
  | 'page_kind_matches'
  | 'trusted_target_exists'
  | 'selector_exists'
  | 'selector_enabled'
  | 'variants_resolved'
  | 'policy_allows_commit'
  | 'credential_context_allowed';

export type BrowserActionPostconditionKind =
  | 'cart_redirect_or_inline_success'
  | 'cart_state_changed'
  | 'verification_step_passed'
  | 'confirmation_surface_visible';

export interface BrowserActionPrecondition {
  kind: BrowserActionPreconditionKind;
  label: string;
  status: BrowserActionConditionStatus;
  reason: string | null;
}

export interface BrowserActionPostcondition {
  kind: BrowserActionPostconditionKind;
  label: string;
  status: BrowserActionConditionStatus;
  reason: string | null;
}

export type BrowserActionSpecSource = 'compiled-step' | 'runtime-resolved' | 'trusted-pdp-resolver';

export interface BrowserActionSpec {
  actionType: ActionType;
  targetDomain: string | null;
  selector: string | null;
  url: string | null;
  fieldName: string | null;
  valueSummary: string | null;
  effectType: BrowserEffectType;
  confidence: number | null;
  source: BrowserActionSpecSource;
  safeToDryRun: boolean;
  policyTags: string[];
  intendedOutcome: string | null;
}

export interface BrowserTaskIRStep {
  id: string;
  stepKey: string;
  title: string;
  description: string;
  kind: BrowserTaskStepKind;
  effectType: BrowserEffectType;
  requiresApproval: boolean;
  actionSpec: BrowserActionSpec | null;
  preconditions: BrowserActionPrecondition[];
  postconditions: BrowserActionPostcondition[];
  commitState: BrowserCommitState;
  verificationState: BrowserVerificationState;
  failureCategory: BrowserRunFailureSubcategory | null;
  notes: string[];
}

export interface BrowserTaskIRCommitTransition {
  stepKey: string;
  from: BrowserCommitState;
  to: BrowserCommitState;
  at: string;
  reason: string | null;
}

export interface BrowserTaskIR {
  id: string;
  schemaVersion: 'v1';
  runId: string;
  assistantId: string;
  workspaceId: string | null;
  createdAt: string;
  updatedAt: string;
  goal: string;
  normalizedGoal: string;
  targetDomain: string | null;
  overallStatus: 'draft' | 'ready' | 'awaiting_commit' | 'running' | 'blocked' | 'failed' | 'completed';
  steps: BrowserTaskIRStep[];
  commitTransitions: BrowserTaskIRCommitTransition[];
  provenance: Record<string, unknown>;
}

export interface BrowserTaskIRSummaryStep {
  stepKey: string;
  actionType: ActionType | null;
  effectType: BrowserEffectType;
  commitState: BrowserCommitState;
  verificationState: BrowserVerificationState;
  requiresApproval: boolean;
  intendedOutcome: string | null;
}

export interface BrowserTaskIRSummary {
  schemaVersion: 'v1';
  overallStatus: BrowserTaskIR['overallStatus'];
  steps: BrowserTaskIRSummaryStep[];
}

export interface BrowserTaskIRConditionResult {
  stepKey: string;
  kind: BrowserActionPreconditionKind | BrowserActionPostconditionKind;
  status: BrowserActionConditionStatus;
  reason: string | null;
}

export interface BrowserRunVerifierResult {
  id: string;
  kind: string;
  status: 'passed' | 'failed' | 'unknown' | 'skipped';
  reason: string;
  evidenceUsed: string[];
  verifierVersion: string;
  timestamp: string;
}

export interface BrowserRunFailureAttribution {
  firstFailedStepKey: string;
  category:
    | 'navigation'
    | 'extraction'
    | 'verification'
    | 'approval'
    | 'context'
    | 'execution'
    | 'policy'
    | 'unknown';
  subcategory: BrowserRunFailureSubcategory | null;
  reason: string;
  evidenceRefs: string[];
}

export interface BrowserRunOutcomeSummary {
  outcomeLabel: string;
  outcomeStatus: 'verified_success' | 'partial' | 'blocked' | 'failed' | 'uncertain';
  verifiedFacts: string[];
  uncertainFacts: string[];
  sideEffectsPerformed: string[];
  approvalsUsed: string[];
  keyArtifactRefs: string[];
  summaryText: string;
}

export interface BrowserTaskRunStepEvidence {
  stepKey: string;
  status: string;
  error: string | null;
  effect?: BrowserEffectType;
  commitState?: BrowserCommitState | null;
  verificationState?: BrowserVerificationState | null;
}

export interface BrowserRunEvidenceBundle {
  id: string;
  runId: string;
  assistantId: string;
  workspaceId: string | null;
  schemaVersion: 'v1';
  createdAt: string;
  updatedAt: string;
  goal: string;
  normalizedGoal: string;
  sourcePrompt: string;
  runStatus: string;
  completionStatus: string;
  firstFailureStepKey: string | null;
  firstFailureReason: string | null;
  outcomeSummary: BrowserRunOutcomeSummary | null;
  shoppingIntent?: ShoppingTaskIntent;
  selectedResultReason?: string | null;
  verifierResults: BrowserRunVerifierResult[];
  executedSteps: BrowserTaskRunStepEvidence[];
  sideEffectSummary: string[];
  evidenceRefs: Record<string, string>;
  effectSummary: BrowserEffectType[];
  taskIRSummary: BrowserTaskIRSummary | null;
  commitTransitions: BrowserTaskIRCommitTransition[];
  preconditionResults: BrowserTaskIRConditionResult[];
  postconditionResults: BrowserTaskIRConditionResult[];
  skillExecutionSummary: BrowserSkillExecutionSummary | null;
  skillId: string | null;
  sourceSkillVersion: 'v1' | null;
  contractSatisfied: boolean | null;
  fallbackReason: string | null;
  skillHealthCheckContext: BrowserSkillHealthCheckContext | null;
  familyKind?: BrowserFamilyKind;
  familyIntent?: BrowserFamilyIntentSummary;
  provenance: Record<string, unknown>;
}

export type BrowserTaskRunStep = BrowserTaskStepDefinition & {
  status: BrowserTaskRunStepStatus;
  attempts: number;
  startedAt: string | null;
  completedAt: string | null;
  verifiedAt: string | null;
  verificationNote: string | null;
  updatedAt: string;
  error: string | null;
  effectType?: BrowserEffectType;
  verifierResult?: BrowserRunVerifierResult;
};

export interface BrowserTaskRun {
  id: string;
  assistantId: string;
  prompt: string;
  summary: string;
  normalizedGoal: string;
  sourceSite: BrowserTaskSourceSite | null;
  sourceGoal: BrowserTaskSourceGoal | null;
  targetDomain: string | null;
  query: string;
  selectionContext: string;
  constraints: string[];
  assumptions: string[];
  createdAt: string;
  updatedAt: string;
  status: BrowserTaskRunStatus;
  retrievedProjectExamples: RetrievedProjectExampleLink[];
  retrievedProjectExamplesAt: string | null;
  currentStepKey: string | null;
  lastCompletedStepKey: string | null;
  lastCheckpointAt: string | null;
  currentSubgoal: string | null;
  approvalReason: string | null;
  pendingActionSummary: string | null;
  pendingApprovalAction: BrowserTaskPendingApprovalAction | null;
  taskIR: BrowserTaskIR | null;
  lastRecoveryNote: string | null;
  finalSummary: string | null;
  previewCommands: string[];
  steps: BrowserTaskRunStep[];
  lastError: string | null;
  lastObservation: BrowserTaskPageObservation | null;
  selectedResultText: string | null;
  selectedResultReason: string | null;
  selectedResultTarget: BrowserTaskSelectedResultTarget | null;
  capturedArtifact: BrowserTaskCapturedArtifact | null;
  fallbackCounts: Record<string, number>;
  evidenceBundlePath: string | null;
  outcomeSummaryPath: string | null;
  failureAttribution: BrowserRunFailureAttribution | null;
  outcomeSummary: BrowserRunOutcomeSummary | null;
  verifierResults: BrowserRunVerifierResult[];
  skillExecution: BrowserSkillExecutionSummary | null;
  skillHealthCheckContext: BrowserSkillHealthCheckContext | null;
  shoppingIntent?: ShoppingTaskIntent;
  familyKind?: BrowserFamilyKind;
  familyIntent?: BrowserFamilyIntentSummary;
}

export type BrowserIntentNormalizerProvider = 'openai';

export type BrowserIntentNormalizationReason =
  | 'not-configured'
  | 'privacy-mode'
  | 'timeout'
  | 'provider-error'
  | 'backend-unavailable'
  | 'backend-timeout'
  | 'invalid-response'
  | 'invalid-json'
  | 'invalid-schema'
  | 'low-confidence'
  | 'not-browser'
  | 'unsupported-task'
  | 'needs-clarification';

export interface NormalizedBrowserIntentTask {
  kind: 'browser_task';
  shouldUseBrowser: true;
  site: 'youtube' | 'google';
  goal: 'search' | 'open_best_result';
  query: string;
  audience: 'beginner' | 'general' | null;
  intentTags: string[];
  needsClarification: boolean;
  clarificationReason: string | null;
  confidence: number;
}

export interface BrowserIntentNormalizationOutcome {
  status: 'accepted' | 'rejected' | 'disabled' | 'error';
  provider: BrowserIntentNormalizerProvider | null;
  model: string | null;
  reason: BrowserIntentNormalizationReason | null;
  task?: NormalizedBrowserIntentTask;
}
