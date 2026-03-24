import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { workspaceEnvironment } from '@/app/environment/workspace';
import { capabilities, personaChoices, projects, workspaceSummary } from '@/data/mock-data';
import {
  compileBrowserIntent,
  buildBrowserTaskCompilation,
  compileBrowserOperatorTask,
  compileNormalizedBrowserOperatorTask,
  isLikelyHighLevelBrowserTaskPrompt,
} from '@/lib/browser-intent';
import {
  classifyBrowserStepEffect,
  runBrowserVerifiers,
  generateOutcomeSummary,
} from '@/lib/browser-proof';
import { retrieveChunks, synthesizeResponse } from '@/lib/retrieval';
import { rankShoppingCandidates } from '@/lib/shopping-scorer';
import type { SourceChunks } from '@/lib/retrieval';
import type { BrowserOperatorTaskCompilation } from '@/lib/browser-intent';
import type {
  ActivityEntry,
  AppSettings,
  AssistantCapabilityChoice,
  AssistantConfiguration,
  AssistantDraftState,
  AssistantKnowledgeSource,
  AssistantProjectDataState,
  AssistantRecord,
  AssistantVersion,
  BrowserSkillContract,
  BrowserSkillExecutionSummary,
  BrowserSkillDriftSignal,
  BrowserSkillFailureTriage,
  BrowserSkillFailureTriageCategory,
  BrowserSkillHealthCheckContext,
  BrowserSkillHealthCheckRun,
  BrowserSkillHealthCheckMode,
  BrowserSkillHealthComputedStatus,
  BrowserSkillHealthReport,
  BrowserSkillHealthStatus,
  BrowserSkillHealthSummary,
  BrowserSkillKind,
  BrowserSkillPackage,
  BrowserSkillPackageManifestPayload,
  BrowserSkillParameter,
  BrowserSkillSourceRunLink,
  BrowserSkillTemplate,
  BrowserSkillTemplateParameterBinding,
  BrowserSkillTemplateParameterBindingField,
  BrowserSkillTemplateStep,
  BrowserIntentNormalizationOutcome,
  BrowserActionPostcondition,
  BrowserActionPostconditionKind,
  BrowserActionPrecondition,
  BrowserActionPreconditionKind,
  BrowserActionSpec,
  BrowserCommitFailureCategory,
  BrowserCommitState,
  BrowserEffectType,
  BrowserOperatorExpectationKind,
  BrowserSession,
  BrowserTaskIR,
  BrowserTaskIRCommitTransition,
  BrowserTaskIRConditionResult,
  BrowserTaskIRStep,
  BrowserTaskIRSummary,
  BrowserTaskCapturedArtifact,
  BrowserTaskPageObservation,
  BrowserTaskPendingApprovalAction,
  BrowserTaskProductPageActionCandidate,
  BrowserTaskProductPageActionControlType,
  BrowserTaskProductPageActionKind,
  BrowserTaskProductPageActionRegion,
  BrowserTaskProductPageActionSourcePass,
  BrowserTaskPurchaseStateSnapshot,
  BrowserTaskResultCandidate,
  BrowserTaskResultCandidateKind,
  BrowserTaskRun,
  BrowserTaskRunStatus,
  BrowserTaskRunStep,
  BrowserTaskRunStepStatus,
  BrowserTaskSelectedResultTarget,
  BrowserTaskSourceGoal,
  BrowserTaskSourceSite,
  BrowserTaskStepDefinition,
  BrowserTaskStepKind,
  BrowserRunEvidenceBundle,
  BrowserRunFailureAttribution,
  BrowserRunFailureSubcategory,
  BrowserPurchaseFailureCategory,
  BrowserVerificationState,
  BuildStep,
  BuilderStyle,
  PreparedDatasetExportFilePayload,
  PreparedDatasetRecord,
  NormalizedBrowserIntentTask,
  RunMessage,
  ActionType,
  RunAction,
  CapabilityLevel,
  OperatingMode,
  ProjectDatasetExport,
  ProjectExampleRecord,
  ProjectDataset,
  ProjectDatasetItem,
  ProjectAssistantPackage,
  ProjectAssistantPackageStatus,
  ProjectAssistantPackageSummary,
  ProjectTrainingDraft,
  ProjectTrainingDraftManifestPayload,
  ProjectTrainingDraftModalitySummary,
  ProjectSourceContentCategory,
  ProjectSourceParse,
  ProjectSourceParserKind,
  ProjectSourceRecord,
  RetrievedProjectExampleLink,
  RunArtifact,
  ValidationCheck,
  ValidationReadiness,
  WorkspaceConfig,
  WorkspaceSnapshot,
  WorkspaceSourceRecord,
  WorkspaceSourceTextReadResult,
  AssistantPackageWritePayload,
  ShoppingTaskIntent,
  BrowserSkillPatchProposal,
  BrowserSkillPatchChange,
} from '@/types/mvp';
import { synthesizeBrowserSkillPatchProposal } from '@/lib/browser-patch';

type BrowserBridgeMeta = {
  status: BrowserSession['bridgeStatus'];
  kind: BrowserSession['bridgeKind'];
  mode: BrowserSession['bridgeMode'];
  sessionId: string | null;
  targetId: string | null;
  pageTitle: string;
  pageUrl: string;
  lastReadAt: string | null;
  lastError: string | null;
  connectedAt: string | null;
  contextLabel: string;
  usedFallback: boolean;
  diagnostics: string[];
  profileName: string | null;
  profileDirectory: string | null;
  isManagedSession: boolean;
};

type BrowserOperatorObservation = BrowserTaskPageObservation;

type BrowserOperatorTaskState = {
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
  retrievedProjectExamples: RetrievedProjectExampleLink[];
  retrievedProjectExamplesAt: string | null;
  steps: BrowserTaskStepDefinition[];
  previewCommands: string[];
  currentSubgoal: string | null;
  approvalReason: string | null;
  pendingActionSummary: string | null;
  pendingApprovalAction: BrowserTaskPendingApprovalAction | null;
  taskIR: BrowserTaskIR | null;
  lastRecoveryNote: string | null;
  finalSummary: string | null;
  lastObservation: BrowserOperatorObservation | null;
  selectedResultText: string | null;
  selectedResultReason: string | null;
  selectedResultTarget: BrowserTaskSelectedResultTarget | null;
  capturedArtifact: BrowserTaskCapturedArtifact | null;
  fallbackCounts: Record<string, number>;
  skillExecution: BrowserSkillExecutionSummary | null;
  skillHealthCheckContext: BrowserSkillHealthCheckContext | null;
  shoppingIntent?: ShoppingTaskIntent;
};

type BrowserOperatorActionPlan = {
  stepKey: string;
  type: ActionType;
  payload: Record<string, any>;
  progressLabel: string;
  completedLabel: string;
  failureLabel: string;
  effectType: BrowserEffectType;
  actionSpec: BrowserActionSpec | null;
  preconditions: BrowserActionPrecondition[];
  postconditions: BrowserActionPostcondition[];
  requiresApproval?: boolean;
  approvalReason?: string | null;
  pendingActionSummary?: string | null;
  suppressReadFollowUp?: boolean;
};

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const nowIso = () => new Date().toISOString();
const browserOperatorStopwords = new Set([
  'a',
  'an',
  'and',
  'for',
  'from',
  'how',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'up',
  'video',
  'videos',
  'with',
]);
const browserOperatorNavigationLines = new Set([
  'home',
  'shorts',
  'subscriptions',
  'you',
  'history',
  'playlists',
  'community',
  'store',
  'search',
  'filters',
  'explore',
  'live',
  'gaming',
  'music',
  'news',
  'sports',
  'courses',
  'podcasts',
]);

const browserTaskRunStatuses: BrowserTaskRunStatus[] = [
  'pending',
  'running',
  'awaiting_approval',
  'completed',
  'failed',
  'blocked',
  'cancelled',
];
const browserTaskRunStepStatuses: BrowserTaskRunStepStatus[] = browserTaskRunStatuses;

const isBrowserTaskRunStatus = (value: unknown): value is BrowserTaskRunStatus =>
  typeof value === 'string' && browserTaskRunStatuses.includes(value as BrowserTaskRunStatus);

const isBrowserTaskRunStepStatus = (value: unknown): value is BrowserTaskRunStepStatus =>
  typeof value === 'string' && browserTaskRunStepStatuses.includes(value as BrowserTaskRunStepStatus);

const browserTaskStepKinds: BrowserTaskStepKind[] = [
  'navigate',
  'search-query',
  'extract-results',
  'rank-results',
  'select-result',
  'open-result',
  'inspect-page',
  'extract-info',
  'compare-options',
  'prepare-side-effect',
  'verify-result',
  'verify-page',
  'capture-structured-output',
];

const browserCommitStates: BrowserCommitState[] = [
  'not_required',
  'pending_commit',
  'awaiting_approval',
  'approved',
  'denied',
  'committed',
  'verified',
  'failed',
];

const browserVerificationStates: BrowserVerificationState[] = ['not_applicable', 'pending', 'passed', 'failed'];

const browserActionConditionStatuses = ['pending', 'passed', 'failed', 'skipped'] as const;

const browserActionPreconditionKinds: BrowserActionPreconditionKind[] = [
  'domain_matches_target',
  'page_kind_matches',
  'trusted_target_exists',
  'selector_exists',
  'selector_enabled',
  'variants_resolved',
  'policy_allows_commit',
  'credential_context_allowed',
];

const browserActionPostconditionKinds: BrowserActionPostconditionKind[] = [
  'cart_redirect_or_inline_success',
  'cart_state_changed',
  'verification_step_passed',
  'confirmation_surface_visible',
];

const isBrowserTaskSourceSite = (value: unknown): value is BrowserTaskSourceSite =>
  value === 'google' || value === 'youtube' || value === 'shopping' || value === 'web';

const isBrowserTaskSourceGoal = (value: unknown): value is BrowserTaskSourceGoal =>
  value === 'search' ||
  value === 'open_best_result' ||
  value === 'play_video' ||
  value === 'compare_options' ||
  value === 'extract_info';

const isBrowserEffectType = (value: unknown): value is BrowserEffectType =>
  value === 'ReadOnly' ||
  value === 'RemoteWrite' ||
  value === 'CredentialUse' ||
  value === 'ExternalComm' ||
  value === 'FinancialOrPurchase' ||
  value === 'SessionStateChange' ||
  value === 'DownloadFile' ||
  value === 'UploadFile' ||
  value === 'Unknown';

const isBrowserOperatorExpectationKind = (value: unknown): value is BrowserOperatorExpectationKind =>
  value === 'google-home' ||
  value === 'google-results' ||
  value === 'youtube-home' ||
  value === 'youtube-results' ||
  value === 'youtube-watch-page' ||
  value === 'shopping-results' ||
  value === 'shopping-product-page' ||
  value === 'target-domain-page' ||
  value === 'opened-result' ||
  value === 'side-effect-result';

const normalizeBrowserTaskStepVerification = (
  candidate: unknown,
): BrowserTaskStepDefinition['verification'] => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const verification = candidate as {
    kind?: unknown;
    expectation?: unknown;
    expectedDomain?: unknown;
    urlIncludes?: unknown;
    urlExcludes?: unknown;
    titleIncludes?: unknown;
    textIncludes?: unknown;
    requireUrlChange?: unknown;
    outputType?: unknown;
    minimumItems?: unknown;
  };

  if (verification.kind === 'page-cues' && isBrowserOperatorExpectationKind(verification.expectation)) {
    return {
      kind: 'page-cues',
      expectation: verification.expectation,
      expectedDomain:
        typeof verification.expectedDomain === 'string' && verification.expectedDomain.trim().length > 0
          ? verification.expectedDomain
          : null,
      urlIncludes: Array.isArray(verification.urlIncludes)
        ? verification.urlIncludes.map((item) => String(item)).filter(Boolean)
        : [],
      urlExcludes: Array.isArray(verification.urlExcludes)
        ? verification.urlExcludes.map((item) => String(item)).filter(Boolean)
        : [],
      titleIncludes: Array.isArray(verification.titleIncludes)
        ? verification.titleIncludes.map((item) => String(item)).filter(Boolean)
        : [],
      textIncludes: Array.isArray(verification.textIncludes)
        ? verification.textIncludes.map((item) => String(item)).filter(Boolean)
        : [],
      requireUrlChange: Boolean(verification.requireUrlChange),
    };
  }

  if (verification.kind === 'structured-output') {
    return {
      kind: 'structured-output',
      outputType:
        verification.outputType === 'ranked-selection' ||
        verification.outputType === 'extracted-info' ||
        verification.outputType === 'compared-options' ||
        verification.outputType === 'captured-artifact'
          ? verification.outputType
          : 'captured-artifact',
      minimumItems:
        typeof verification.minimumItems === 'number' && Number.isFinite(verification.minimumItems)
          ? verification.minimumItems
          : null,
    };
  }

  return null;
};

const normalizeBrowserTaskStepDefinition = (candidate: unknown): BrowserTaskStepDefinition | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const step = candidate as Partial<BrowserTaskStepDefinition>;
  if (
    typeof step.key !== 'string' ||
    !isBrowserTaskStepKind(step.kind) ||
    typeof step.label !== 'string' ||
    typeof step.description !== 'string' ||
    typeof step.successCriteria !== 'string' ||
    typeof step.maxAttempts !== 'number' ||
    typeof step.params !== 'object' ||
    !step.params
  ) {
    return null;
  }

  return {
    ...step,
    kind: step.kind,
    key: step.key,
    label: step.label,
    description: step.description,
    successCriteria: step.successCriteria,
    maxAttempts: step.maxAttempts,
    fallbackStepKey: typeof step.fallbackStepKey === 'string' ? step.fallbackStepKey : null,
    requiresApproval: Boolean(step.requiresApproval),
    approvalReason: typeof step.approvalReason === 'string' ? step.approvalReason : null,
    pendingActionSummary: typeof step.pendingActionSummary === 'string' ? step.pendingActionSummary : null,
    verification: normalizeBrowserTaskStepVerification(step.verification),
    params: JSON.parse(JSON.stringify(step.params)),
    output: step.output ?? null,
  } as BrowserTaskStepDefinition;
};

const normalizeShoppingTaskIntent = (candidate: unknown): ShoppingTaskIntent | undefined => {
  if (!candidate || typeof candidate !== 'object') {
    return undefined;
  }

  const intent = candidate as Partial<ShoppingTaskIntent>;
  if (
    typeof intent.id !== 'string' ||
    typeof intent.sourcePrompt !== 'string' ||
    typeof intent.normalizedGoal !== 'string' ||
    typeof intent.itemQuery !== 'string'
  ) {
    return undefined;
  }

  return {
    id: intent.id,
    schemaVersion: 'v1',
    sourcePrompt: intent.sourcePrompt,
    normalizedGoal: intent.normalizedGoal,
    domainTarget: typeof intent.domainTarget === 'string' ? intent.domainTarget : null,
    itemQuery: intent.itemQuery,
    itemCategoryHint: typeof intent.itemCategoryHint === 'string' ? intent.itemCategoryHint : null,
    hardConstraints: Array.isArray(intent.hardConstraints) ? intent.hardConstraints : [],
    softConstraints: Array.isArray(intent.softConstraints) ? intent.softConstraints : [],
    compatibilityRequirements: Array.isArray(intent.compatibilityRequirements)
      ? intent.compatibilityRequirements.map((item) => String(item)).filter(Boolean)
      : [],
    missingCriticalInputs: Array.isArray(intent.missingCriticalInputs)
      ? intent.missingCriticalInputs.map((item) => String(item)).filter(Boolean)
      : [],
    compareMode:
      intent.compareMode === 'single_best' ||
      intent.compareMode === 'compare_few' ||
      intent.compareMode === 'open_one' ||
      intent.compareMode === 'unknown'
        ? intent.compareMode
        : 'unknown',
    intendedSideEffect:
      intent.intendedSideEffect === 'none' ||
      intent.intendedSideEffect === 'add_to_cart' ||
      intent.intendedSideEffect === 'buy' ||
      intent.intendedSideEffect === 'checkout_prep' ||
      intent.intendedSideEffect === 'unknown'
        ? intent.intendedSideEffect
        : 'unknown',
    stopBoundary:
      intent.stopBoundary === 'before_add_to_cart' ||
      intent.stopBoundary === 'before_checkout' ||
      intent.stopBoundary === 'before_purchase' ||
      intent.stopBoundary === 'none' ||
      intent.stopBoundary === 'unknown'
        ? intent.stopBoundary
        : 'unknown',
    confidenceNotes: Array.isArray(intent.confidenceNotes)
      ? intent.confidenceNotes.map((item) => String(item)).filter(Boolean)
      : [],
    ambiguityFlags: Array.isArray(intent.ambiguityFlags)
      ? intent.ambiguityFlags.map((item) => String(item)).filter(Boolean)
      : [],
    compiledSearchQueries: Array.isArray(intent.compiledSearchQueries)
      ? intent.compiledSearchQueries.map((item) => String(item)).filter(Boolean)
      : [],
    clarificationNeeded: Boolean(intent.clarificationNeeded),
    clarificationReason: typeof intent.clarificationReason === 'string' ? intent.clarificationReason : null,
  };
};

const isBrowserTaskStepKind = (value: unknown): value is BrowserTaskStepKind =>
  typeof value === 'string' && browserTaskStepKinds.includes(value as BrowserTaskStepKind);

type LegacyBrowserTaskKind = 'google-search' | 'youtube-search' | 'youtube-open-best';

const isLegacyBrowserTaskKind = (value: unknown): value is LegacyBrowserTaskKind =>
  value === 'google-search' || value === 'youtube-search' || value === 'youtube-open-best';

const getLegacyBrowserTaskSource = (
  kind: LegacyBrowserTaskKind,
): { sourceSite: BrowserTaskSourceSite; sourceGoal: BrowserTaskSourceGoal } => {
  if (kind === 'google-search') {
    return { sourceSite: 'google', sourceGoal: 'search' };
  }

  if (kind === 'youtube-search') {
    return { sourceSite: 'youtube', sourceGoal: 'search' };
  }

  return { sourceSite: 'youtube', sourceGoal: 'open_best_result' };
};

const normalizeLegacyBrowserTaskStepKey = (stepKey: string) => {
  switch (stepKey) {
    case 'google-search':
      return 'search-query';
    case 'youtube-open-home':
      return 'navigate';
    case 'youtube-search':
      return 'search-query';
    case 'youtube-review-results':
      return 'extract-results';
    case 'youtube-open-best':
      return 'open-result';
    case 'youtube-open-best-check':
      return 'verify-page';
    default:
      return stepKey;
  }
};

const buildPersistedBrowserTaskCompilation = (
  sourceSite: BrowserTaskSourceSite,
  sourceGoal: BrowserTaskSourceGoal,
  query: string,
  selectionContext: string,
  targetDomain: string | null = null,
): BrowserOperatorTaskCompilation | null =>
  buildBrowserTaskCompilation(sourceSite, sourceGoal, query, selectionContext, {
    targetDomain,
  });

const buildBrowserTaskRunSummary = (
  task: Pick<BrowserOperatorTaskState, 'summary' | 'sourceSite' | 'sourceGoal' | 'query'>,
) => {
  if (typeof task.summary === 'string' && task.summary.trim().length > 0) {
    return task.summary;
  }

  if (task.sourceSite === 'google' && task.sourceGoal === 'search') {
    return `Search Google for ${quoteBrowserOperatorLabel(task.query)}`;
  }

  if (task.sourceSite === 'youtube' && task.sourceGoal === 'search') {
    return `Search YouTube for ${quoteBrowserOperatorLabel(task.query)}`;
  }

  if (task.sourceSite === 'youtube' && task.sourceGoal === 'open_best_result') {
    return `Open the best YouTube result for ${quoteBrowserOperatorLabel(task.query)}`;
  }

  if (task.sourceSite === 'youtube' && task.sourceGoal === 'play_video') {
    return `Find and open a YouTube video for ${quoteBrowserOperatorLabel(task.query)}`;
  }

  if (task.sourceSite === 'shopping' && task.sourceGoal === 'compare_options') {
    return `Compare shopping options for ${quoteBrowserOperatorLabel(task.query)}`;
  }

  if (task.sourceSite === 'web' && task.sourceGoal === 'extract_info') {
    return `Extract information for ${quoteBrowserOperatorLabel(task.query)}`;
  }

  return `Browser task for ${quoteBrowserOperatorLabel(task.query)}`;
};

const toBrowserTaskStepDefinition = (step: BrowserTaskRunStep): BrowserTaskStepDefinition => {
  const shared = {
    key: step.key,
    label: step.label,
    description: step.description,
    successCriteria: step.successCriteria,
    maxAttempts: step.maxAttempts,
    fallbackStepKey: step.fallbackStepKey,
    requiresApproval: step.requiresApproval,
    approvalReason: step.approvalReason,
    pendingActionSummary: step.pendingActionSummary,
    verification: step.verification,
  };

  switch (step.kind) {
    case 'navigate':
      return {
        ...shared,
        kind: 'navigate',
        params: step.params,
      };
    case 'search-query':
      return {
        ...shared,
        kind: 'search-query',
        params: step.params,
      };
    case 'extract-results':
      return {
        ...shared,
        kind: 'extract-results',
        params: step.params,
      };
    case 'rank-results':
      return {
        ...shared,
        kind: 'rank-results',
        params: step.params,
      };
    case 'select-result':
      return {
        ...shared,
        kind: 'select-result',
        params: step.params,
      };
    case 'open-result':
      return {
        ...shared,
        kind: 'open-result',
        params: step.params,
      };
    case 'inspect-page':
      return {
        ...shared,
        kind: 'inspect-page',
        params: step.params,
      };
    case 'extract-info':
      return {
        ...shared,
        kind: 'extract-info',
        params: step.params,
      };
    case 'compare-options':
      return {
        ...shared,
        kind: 'compare-options',
        params: step.params,
      };
    case 'prepare-side-effect':
      return {
        ...shared,
        kind: 'prepare-side-effect',
        params: step.params,
      };
    case 'verify-result':
      return {
        ...shared,
        kind: 'verify-result',
        params: step.params,
      };
    case 'verify-page':
      return {
        ...shared,
        kind: 'verify-page',
        params: step.params,
      };
    case 'capture-structured-output':
      return {
        ...shared,
        kind: 'capture-structured-output',
        params: step.params,
      };
    default:
      throw new Error(`Unsupported browser task step kind: ${(step as { kind?: unknown }).kind}`);
  }
};

const runArtifactStatuses: RunArtifact['status'][] = ['Ready', 'Pending'];

const isRunArtifactStatus = (value: unknown): value is RunArtifact['status'] =>
  typeof value === 'string' && runArtifactStatuses.includes(value as RunArtifact['status']);

const buildBrowserTaskCapturedArtifactRecord = (artifact: {
  id: string;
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
}): BrowserTaskCapturedArtifact => ({
  id: artifact.id,
  kind: 'browser-captured-result',
  status: 'Ready',
  label: artifact.selectedTitle,
  summary: `Captured from ${artifact.sourceSite} for ${quoteBrowserOperatorLabel(artifact.prompt, 56)}.`,
  createdAt: artifact.capturedAt,
  assistantId: artifact.assistantId,
  workspaceId: artifact.workspaceId,
  runId: artifact.runId,
  prompt: artifact.prompt,
  sourceSite: artifact.sourceSite,
  capturedAt: artifact.capturedAt,
  selectedTitle: artifact.selectedTitle,
  selectedUrl: artifact.selectedUrl,
  pageTitle: artifact.pageTitle,
  selectionReason: artifact.selectionReason,
  provenance: {
    captureStepKey: 'capture-structured-output',
    artifactKind: 'selected-page-summary',
  },
});

const normalizeGenericRunArtifact = (candidate: unknown): RunArtifact | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const artifact = candidate as Partial<RunArtifact>;
  return typeof artifact.id === 'string' &&
    typeof artifact.label === 'string' &&
    typeof artifact.summary === 'string'
    ? {
        id: artifact.id,
        kind: 'generic',
        label: artifact.label,
        summary: artifact.summary,
        status: isRunArtifactStatus(artifact.status) ? artifact.status : 'Ready',
        createdAt: typeof artifact.createdAt === 'string' ? artifact.createdAt : nowIso(),
      }
    : null;
};

const normalizeBrowserTaskCapturedArtifact = (
  candidate: unknown,
  fallback: Partial<{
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
  }> = {},
): BrowserTaskCapturedArtifact | null => {
  const artifact =
    candidate && typeof candidate === 'object'
      ? (candidate as Partial<BrowserTaskCapturedArtifact> & { kind?: unknown; provenance?: unknown })
      : {};

  const kind = artifact.kind;
  if (kind !== 'browser-captured-result' && kind !== 'selected-page-summary') {
    return null;
  }

  const runId = typeof artifact.runId === 'string' ? artifact.runId : fallback.runId;
  const prompt = typeof artifact.prompt === 'string' ? artifact.prompt : fallback.prompt;
  const sourceSite = isBrowserTaskSourceSite(artifact.sourceSite) ? artifact.sourceSite : fallback.sourceSite;
  const capturedAt = typeof artifact.capturedAt === 'string' ? artifact.capturedAt : fallback.capturedAt;
  const selectedTitle =
    typeof artifact.selectedTitle === 'string' ? artifact.selectedTitle : fallback.selectedTitle;
  const selectedUrl = typeof artifact.selectedUrl === 'string' ? artifact.selectedUrl : fallback.selectedUrl;
  const pageTitle = typeof artifact.pageTitle === 'string' ? artifact.pageTitle : fallback.pageTitle ?? '';
  const selectionReason =
    typeof artifact.selectionReason === 'string' ? artifact.selectionReason : fallback.selectionReason;
  const assistantId = typeof artifact.assistantId === 'string' ? artifact.assistantId : fallback.assistantId;
  const workspaceId =
    typeof artifact.workspaceId === 'string'
      ? artifact.workspaceId
      : fallback.workspaceId ?? null;

  if (
    typeof runId !== 'string' ||
    typeof prompt !== 'string' ||
    !sourceSite ||
    typeof capturedAt !== 'string' ||
    typeof selectedTitle !== 'string' ||
    typeof selectedUrl !== 'string' ||
    selectedUrl.trim().length === 0 ||
    typeof selectionReason !== 'string' ||
    typeof assistantId !== 'string'
  ) {
    return null;
  }

  return buildBrowserTaskCapturedArtifactRecord({
    id:
      typeof artifact.id === 'string' && artifact.id.trim().length > 0
        ? artifact.id
        : `artifact-${runId}`,
    assistantId,
    workspaceId,
    runId,
    prompt,
    sourceSite,
    capturedAt,
    selectedTitle,
    selectedUrl,
    pageTitle,
    selectionReason,
  });
};

const normalizeRunArtifact = (
  candidate: unknown,
  fallback: Partial<Pick<BrowserTaskCapturedArtifact, 'assistantId' | 'workspaceId'>> = {},
): RunArtifact | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const kind = (candidate as { kind?: unknown }).kind;
  if (kind === 'browser-captured-result' || kind === 'selected-page-summary') {
    return normalizeBrowserTaskCapturedArtifact(candidate, fallback);
  }

  return normalizeGenericRunArtifact(candidate);
};

const normalizeRunArtifacts = (
  candidate: unknown,
  fallback: Partial<Pick<BrowserTaskCapturedArtifact, 'assistantId' | 'workspaceId'>> = {},
): RunArtifact[] =>
  Array.isArray(candidate)
    ? candidate
        .map((artifact) => normalizeRunArtifact(artifact, fallback))
        .filter((artifact): artifact is RunArtifact => Boolean(artifact))
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    : [];

const upsertAssistantRunArtifact = (artifacts: RunArtifact[], artifact: RunArtifact): RunArtifact[] => {
  const nextArtifacts = artifacts.filter((existing) => {
    if (existing.id === artifact.id) {
      return false;
    }

    return !(
      existing.kind === 'browser-captured-result' &&
      artifact.kind === 'browser-captured-result' &&
      existing.runId === artifact.runId
    );
  });

  return [artifact, ...nextArtifacts].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
};

const projectExampleStatuses: ProjectExampleRecord['status'][] = ['Ready'];
const projectDatasetStatuses: ProjectDataset['status'][] = ['Ready'];
const projectDatasetItemStatuses: ProjectDatasetItem['status'][] = ['Ready'];
const projectDatasetExportStatuses: ProjectDatasetExport['status'][] = ['Ready'];
const projectTrainingDraftStatuses: ProjectTrainingDraft['status'][] = ['Ready'];
const projectAssistantPackageStatuses: ProjectAssistantPackageStatus[] = ['Installed'];
const projectSourceStatuses: ProjectSourceRecord['status'][] = ['Ready'];
const projectSourceParseStatuses: ProjectSourceParse['status'][] = ['classified-only', 'parsed', 'failed'];
const projectSourceParserKinds: ProjectSourceParserKind[] = ['none', 'plain-text', 'markdown', 'json', 'csv'];
const projectSourceContentCategories: ProjectSourceContentCategory[] = ['text', 'structured', 'image', 'audio', 'video', '3d', 'other'];
const DEFAULT_PROJECT_DATASET_NAME = 'Training examples';
const DEFAULT_PROJECT_DATASET_KIND: ProjectDataset['kind'] = 'training-example-dataset';
const DEFAULT_PROJECT_DATASET_EXPORT_KIND: ProjectDatasetExport['kind'] = 'training-prepared-dataset-export';
const DEFAULT_PROJECT_DATASET_EXPORT_SCHEMA_VERSION: ProjectDatasetExport['schemaVersion'] = 'v1';
const DEFAULT_PROJECT_TRAINING_DRAFT_KIND: ProjectTrainingDraft['kind'] = 'prepared-dataset-training-draft';
const DEFAULT_PROJECT_TRAINING_DRAFT_SCHEMA_VERSION: ProjectTrainingDraft['schemaVersion'] = 'v1';
const DEFAULT_PROJECT_ASSISTANT_PACKAGE_KIND: ProjectAssistantPackage['kind'] = 'local-assistant-package';
const DEFAULT_PROJECT_ASSISTANT_PACKAGE_SCHEMA_VERSION: ProjectAssistantPackage['schemaVersion'] = 'v1';

const isProjectExampleStatus = (value: unknown): value is ProjectExampleRecord['status'] =>
  typeof value === 'string' && projectExampleStatuses.includes(value as ProjectExampleRecord['status']);

const isProjectDatasetStatus = (value: unknown): value is ProjectDataset['status'] =>
  typeof value === 'string' && projectDatasetStatuses.includes(value as ProjectDataset['status']);

const isProjectDatasetItemStatus = (value: unknown): value is ProjectDatasetItem['status'] =>
  typeof value === 'string' && projectDatasetItemStatuses.includes(value as ProjectDatasetItem['status']);

const isProjectDatasetExportStatus = (value: unknown): value is ProjectDatasetExport['status'] =>
  typeof value === 'string' && projectDatasetExportStatuses.includes(value as ProjectDatasetExport['status']);

const isProjectTrainingDraftStatus = (value: unknown): value is ProjectTrainingDraft['status'] =>
  typeof value === 'string' && projectTrainingDraftStatuses.includes(value as ProjectTrainingDraft['status']);

const isProjectAssistantPackageStatus = (value: unknown): value is ProjectAssistantPackage['status'] =>
  typeof value === 'string' && projectAssistantPackageStatuses.includes(value as ProjectAssistantPackage['status']);

const isProjectSourceStatus = (value: unknown): value is ProjectSourceRecord['status'] =>
  typeof value === 'string' && projectSourceStatuses.includes(value as ProjectSourceRecord['status']);

const isProjectSourceParseStatus = (value: unknown): value is ProjectSourceParse['status'] =>
  typeof value === 'string' && projectSourceParseStatuses.includes(value as ProjectSourceParse['status']);

const isProjectSourceParserKind = (value: unknown): value is ProjectSourceParserKind =>
  typeof value === 'string' && projectSourceParserKinds.includes(value as ProjectSourceParserKind);

const isProjectSourceContentCategory = (value: unknown): value is ProjectSourceContentCategory =>
  typeof value === 'string' && projectSourceContentCategories.includes(value as ProjectSourceContentCategory);

const isBrowserCapturedProjectExample = (
  example: ProjectExampleRecord | null | undefined,
): example is ProjectExampleRecord & {
  kind: 'browser-captured-example';
  sourceArtifactId: string;
  sourceRunId: string;
  sourceSite: BrowserTaskSourceSite;
  sourceUrl: string;
  sourceId: null;
  workspaceSourceId: null;
  sourcePath: null;
} =>
  Boolean(
    example &&
      example.kind === 'browser-captured-example' &&
      typeof example.sourceArtifactId === 'string' &&
      typeof example.sourceRunId === 'string' &&
      isBrowserTaskSourceSite(example.sourceSite) &&
      typeof example.sourceUrl === 'string' &&
      example.sourceUrl.trim().length > 0,
  );

const isUploadedSourceProjectExample = (
  example: ProjectExampleRecord | null | undefined,
): example is ProjectExampleRecord & {
  kind: 'uploaded-source-example';
  sourceArtifactId: null;
  sourceRunId: null;
  sourceSite: null;
  sourceUrl: null;
  sourceId: string;
  workspaceSourceId: string;
  sourcePath: string;
} =>
  Boolean(
    example &&
      example.kind === 'uploaded-source-example' &&
      typeof example.sourceId === 'string' &&
      typeof example.workspaceSourceId === 'string' &&
      typeof example.sourcePath === 'string' &&
      example.sourcePath.trim().length > 0,
  );

const buildDefaultProjectDatasetId = (assistantId: string) => `dataset-default-${assistantId}`;
const buildProjectDatasetExportId = (datasetId: string) => `dataset-export-${datasetId}`;
const buildProjectTrainingDraftId = (datasetExportId: string) => `training-draft-${datasetExportId}`;
const buildProjectAssistantPackageId = (assistantId: string) => `assistant-package-${assistantId}`;
const buildProjectBrowserSkillId = (runId: string, skillKind: BrowserSkillKind) => `browser-skill-${skillKind}-${runId}`;

const upsertAssistantProjectBrowserSkillPatch = (
  patches: BrowserSkillPatchProposal[],
  patch: BrowserSkillPatchProposal,
): BrowserSkillPatchProposal[] => {
  const existing = patches.findIndex((p) => p.id === patch.id);
  if (existing >= 0) {
    const updated = [...patches];
    updated[existing] = patch;
    return updated.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return [patch, ...patches].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

const createAssistantProjectDataState = (
  examples: ProjectExampleRecord[] = [],
  datasets: ProjectDataset[] = [],
  datasetExports: ProjectDatasetExport[] = [],
  sources: ProjectSourceRecord[] = [],
  trainingDrafts: ProjectTrainingDraft[] = [],
  installedPackages: ProjectAssistantPackage[] = [],
  browserSkills: BrowserSkillPackage[] = [],
  browserSkillPatches: BrowserSkillPatchProposal[] = [],
): AssistantProjectDataState => ({
  examples,
  datasets,
  datasetExports,
  sources,
  trainingDrafts,
  installedPackages,
  browserSkills,
  browserSkillPatches,
});

const getProjectSourceExtension = (fileName: string) => {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return extension ? `.${extension}` : '';
};

const inferProjectSourceMimeType = (fileName: string): string | null => {
  const extension = getProjectSourceExtension(fileName).slice(1);

  if (!extension) {
    return null;
  }

  if (['txt', 'md', 'rtf'].includes(extension)) {
    return 'text/plain';
  }

  if (['csv', 'tsv'].includes(extension)) {
    return 'text/csv';
  }

  if (extension === 'json') {
    return 'application/json';
  }

  if (['yaml', 'yml'].includes(extension)) {
    return 'application/yaml';
  }

  if (extension === 'xml') {
    return 'application/xml';
  }

  if (extension === 'pdf') {
    return 'application/pdf';
  }

  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)) {
    return extension === 'svg' ? 'image/svg+xml' : `image/${extension === 'jpg' ? 'jpeg' : extension}`;
  }

  if (['mp3', 'wav', 'm4a', 'aac', 'flac'].includes(extension)) {
    return `audio/${extension === 'mp3' ? 'mpeg' : extension}`;
  }

  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(extension)) {
    return `video/${extension}`;
  }

  if (['obj', 'fbx', 'glb', 'gltf', 'stl'].includes(extension)) {
    return 'model/octet-stream';
  }

  return null;
};

const inferProjectSourceContentCategory = (fileName: string): ProjectSourceContentCategory => {
  const extension = getProjectSourceExtension(fileName).slice(1);

  if (['txt', 'md', 'rtf', 'pdf', 'doc', 'docx'].includes(extension)) {
    return 'text';
  }

  if (['csv', 'tsv', 'json', 'yaml', 'yml', 'xml', 'xls', 'xlsx'].includes(extension)) {
    return 'structured';
  }

  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)) {
    return 'image';
  }

  if (['mp3', 'wav', 'm4a', 'aac', 'flac'].includes(extension)) {
    return 'audio';
  }

  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(extension)) {
    return 'video';
  }

  if (['obj', 'fbx', 'glb', 'gltf', 'stl'].includes(extension)) {
    return '3d';
  }

  return 'other';
};

const inferProjectSourceParserKind = (
  fileName: string,
  mimeType: string | null,
): ProjectSourceParserKind => {
  const extension = getProjectSourceExtension(fileName);

  if (extension === '.md') {
    return 'markdown';
  }

  if (extension === '.json' || mimeType === 'application/json') {
    return 'json';
  }

  if (extension === '.csv' || mimeType === 'text/csv') {
    return 'csv';
  }

  if (extension === '.txt' || mimeType === 'text/plain') {
    return 'plain-text';
  }

  return 'none';
};

const inferProjectSourceDetectedFormat = (fileName: string, parserKind: ProjectSourceParserKind): string | null => {
  const extension = getProjectSourceExtension(fileName);
  if (extension) {
    return extension.slice(1);
  }

  if (parserKind === 'plain-text') {
    return 'txt';
  }

  return parserKind === 'none' ? null : parserKind;
};

const toCompactProjectSourceText = (text: string, maxLength = 280) => {
  const compact = text.replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLength) {
    return compact || null;
  }

  return `${compact.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
};

const countProjectSourceLines = (text: string) => {
  if (!text.length) {
    return 0;
  }

  return text.split(/\r\n|\r|\n/).length;
};

const stripMarkdownForPreview = (text: string) =>
  text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .trim();

const buildProjectSourceSummary = (text: string, fallback: string) => {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return lines[0] || fallback;
};

const buildMarkdownProjectSourceSummary = (text: string) => {
  const headingMatch = text.match(/^\s*#{1,6}\s+(.+)$/m);
  if (headingMatch?.[1]) {
    return headingMatch[1].trim();
  }

  return buildProjectSourceSummary(stripMarkdownForPreview(text), 'Markdown source');
};

const toProjectSourceParseSummary = (summary: string, fallback: string) => {
  const compact = summary.replace(/\s+/g, ' ').trim();
  return compact || fallback;
};

const buildProjectSourceExampleTitle = (fileName: string) => {
  const stem = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return cleanBrowserOperatorText(stem) || fileName;
};

const buildProjectSourceExampleSummary = (source: ProjectSourceRecord) => {
  const title = buildProjectSourceExampleTitle(source.originalFilename);
  const baseSummary = toProjectSourceParseSummary(source.parse?.summary ?? '', title);
  const preview = toCompactProjectSourceText(source.parse?.textPreview ?? '', 160);

  if (!preview) {
    return baseSummary;
  }

  const normalizedBase = baseSummary.toLowerCase();
  const normalizedPreview = preview.toLowerCase();
  if (normalizedBase.includes(normalizedPreview) || normalizedPreview.includes(normalizedBase)) {
    return baseSummary;
  }

  return `${baseSummary} Preview: ${preview}`;
};

const isNormalizedTextExportParserKind = (
  parserKind: ProjectSourceParserKind,
): parserKind is Extract<ProjectSourceParserKind, 'plain-text' | 'markdown' | 'json' | 'csv'> =>
  parserKind === 'plain-text' || parserKind === 'markdown' || parserKind === 'json' || parserKind === 'csv';

type PreparedDatasetRecordContent = Pick<
  PreparedDatasetRecord,
  'contentAvailable' | 'contentKind' | 'contentText' | 'contentPreview' | 'contentSourceParserKind'
>;

const buildMetadataOnlyPreparedDatasetRecordContent = (): PreparedDatasetRecordContent => ({
  contentAvailable: false,
  contentKind: 'metadata-only',
  contentText: null,
  contentPreview: null,
  contentSourceParserKind: null,
});

const buildNormalizedPreparedDatasetRecordContent = (
  text: string,
  parserKind: Extract<ProjectSourceParserKind, 'plain-text' | 'markdown' | 'json' | 'csv'>,
): PreparedDatasetRecordContent => {
  const contentText = toCompactProjectSourceText(text, 1200);
  if (!contentText) {
    return buildMetadataOnlyPreparedDatasetRecordContent();
  }

  return {
    contentAvailable: true,
    contentKind: 'normalized-text',
    contentText,
    contentPreview: toCompactProjectSourceText(contentText, 220),
    contentSourceParserKind: parserKind,
  };
};

const buildPreparedDatasetFallbackContentText = (parse: ProjectSourceParse) => {
  const parts = [parse.summary, parse.textPreview]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .filter((value, index, values) => values.findIndex((candidate) => candidate.toLowerCase() === value.toLowerCase()) === index);

  return parts.length ? toCompactProjectSourceText(parts.join(' '), 600) : null;
};

const normalizeJsonPreparedDatasetText = (rawContent: string) => {
  try {
    return toCompactProjectSourceText(JSON.stringify(JSON.parse(rawContent)), 1200);
  } catch {
    return toCompactProjectSourceText(rawContent, 1200);
  }
};

const normalizeCsvPreparedDatasetText = (rawContent: string) => {
  const rows = rawContent
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((line) =>
      line
        .split(',')
        .map((value) => value.trim())
        .join(' | '),
    )
    .filter(Boolean);

  return rows.length ? toCompactProjectSourceText(rows.join(' || '), 1200) : null;
};

const normalizePreparedDatasetText = (
  parserKind: Extract<ProjectSourceParserKind, 'plain-text' | 'markdown' | 'json' | 'csv'>,
  rawContent: string,
) => {
  if (parserKind === 'plain-text') {
    return toCompactProjectSourceText(rawContent, 1200);
  }

  if (parserKind === 'markdown') {
    return toCompactProjectSourceText(stripMarkdownForPreview(rawContent), 1200);
  }

  if (parserKind === 'json') {
    return normalizeJsonPreparedDatasetText(rawContent);
  }

  return normalizeCsvPreparedDatasetText(rawContent);
};

const describeProjectSourceParserKind = (parserKind: ProjectSourceParserKind) => {
  switch (parserKind) {
    case 'plain-text':
      return 'plain-text';
    case 'markdown':
      return 'markdown';
    case 'json':
      return 'JSON';
    case 'csv':
      return 'CSV';
    default:
      return 'source';
  }
};

const buildClassifiedOnlyProjectSourceParse = (
  source: ProjectSourceRecord,
  contentCategory: ProjectSourceContentCategory,
  parserKind: ProjectSourceParserKind,
  parsedAt = nowIso(),
): ProjectSourceParse => ({
  sourceId: source.id,
  assistantId: source.assistantId,
  workspaceId: source.workspaceId,
  status: 'classified-only',
  parserKind,
  parsedAt,
  contentCategory,
  detectedFormat: inferProjectSourceDetectedFormat(source.originalFilename, parserKind),
  textPreview: null,
  lineCount: null,
  characterCount: null,
  recordCount: null,
  summary: `Classified as ${contentCategory}; content parsing is not supported yet.`,
  provenance: {
    strategy: 'extension-mime-v1',
    workspaceSourceId: source.workspaceSourceId,
  },
});

const buildFailedProjectSourceParse = (
  source: ProjectSourceRecord,
  parserKind: ProjectSourceParserKind,
  contentCategory: ProjectSourceContentCategory,
  summary: string,
  parsedAt = nowIso(),
  partial: Partial<Pick<ProjectSourceParse, 'textPreview' | 'lineCount' | 'characterCount' | 'recordCount'>> = {},
): ProjectSourceParse => ({
  sourceId: source.id,
  assistantId: source.assistantId,
  workspaceId: source.workspaceId,
  status: 'failed',
  parserKind,
  parsedAt,
  contentCategory,
  detectedFormat: inferProjectSourceDetectedFormat(source.originalFilename, parserKind),
  textPreview: partial.textPreview ?? null,
  lineCount: partial.lineCount ?? null,
  characterCount: partial.characterCount ?? null,
  recordCount: partial.recordCount ?? null,
  summary: toProjectSourceParseSummary(summary, 'Could not parse source.'),
  provenance: {
    strategy: 'extension-mime-v1',
    workspaceSourceId: source.workspaceSourceId,
  },
});

const buildParsedProjectSourceParse = (
  source: ProjectSourceRecord,
  parserKind: ProjectSourceParserKind,
  contentCategory: ProjectSourceContentCategory,
  rawContent: string,
  parsedAt = nowIso(),
): ProjectSourceParse => {
  const characterCount = rawContent.length;
  const lineCount = countProjectSourceLines(rawContent);
  const detectedFormat = inferProjectSourceDetectedFormat(source.originalFilename, parserKind);

  if (parserKind === 'plain-text') {
    return {
      sourceId: source.id,
      assistantId: source.assistantId,
      workspaceId: source.workspaceId,
      status: 'parsed',
      parserKind,
      parsedAt,
      contentCategory,
      detectedFormat,
      textPreview: toCompactProjectSourceText(rawContent),
      lineCount,
      characterCount,
      recordCount: null,
      summary: toProjectSourceParseSummary(buildProjectSourceSummary(rawContent, 'Text source'), 'Text source'),
      provenance: {
        strategy: 'extension-mime-v1',
        workspaceSourceId: source.workspaceSourceId,
      },
    };
  }

  if (parserKind === 'markdown') {
    const cleanedMarkdown = stripMarkdownForPreview(rawContent);
    return {
      sourceId: source.id,
      assistantId: source.assistantId,
      workspaceId: source.workspaceId,
      status: 'parsed',
      parserKind,
      parsedAt,
      contentCategory,
      detectedFormat,
      textPreview: toCompactProjectSourceText(cleanedMarkdown),
      lineCount,
      characterCount,
      recordCount: null,
      summary: toProjectSourceParseSummary(buildMarkdownProjectSourceSummary(rawContent), 'Markdown source'),
      provenance: {
        strategy: 'extension-mime-v1',
        workspaceSourceId: source.workspaceSourceId,
      },
    };
  }

  if (parserKind === 'json') {
    const parsed = JSON.parse(rawContent) as unknown;
    const isArray = Array.isArray(parsed);
    const isObject = !isArray && Boolean(parsed) && typeof parsed === 'object';
    const recordCount = isArray ? parsed.length : isObject ? Object.keys(parsed as Record<string, unknown>).length : null;
    const summary = isArray
      ? `JSON array with ${parsed.length} item${parsed.length === 1 ? '' : 's'}`
      : isObject
        ? `JSON object with ${recordCount} top-level key${recordCount === 1 ? '' : 's'}`
        : `JSON ${typeof parsed} value`;

    return {
      sourceId: source.id,
      assistantId: source.assistantId,
      workspaceId: source.workspaceId,
      status: 'parsed',
      parserKind,
      parsedAt,
      contentCategory,
      detectedFormat,
      textPreview: toCompactProjectSourceText(rawContent),
      lineCount,
      characterCount,
      recordCount,
      summary,
      provenance: {
        strategy: 'extension-mime-v1',
        workspaceSourceId: source.workspaceSourceId,
      },
    };
  }

  if (parserKind === 'csv') {
    const lines = rawContent.replace(/\r\n?/g, '\n').split('\n');
    const nonEmptyLines = lines.map((line) => line.trim()).filter(Boolean);
    const header = nonEmptyLines[0] ?? '';
    const firstRow = nonEmptyLines[1] ?? '';
    const headerColumns = header ? header.split(',').map((value) => value.trim()).filter(Boolean) : [];
    const recordCount = nonEmptyLines.length > 1 ? nonEmptyLines.length - 1 : 0;
    const summary = headerColumns.length
      ? `CSV file with ${recordCount} row${recordCount === 1 ? '' : 's'} across ${headerColumns.length} column${headerColumns.length === 1 ? '' : 's'}`
      : `CSV file with ${recordCount} row${recordCount === 1 ? '' : 's'}`;

    return {
      sourceId: source.id,
      assistantId: source.assistantId,
      workspaceId: source.workspaceId,
      status: 'parsed',
      parserKind,
      parsedAt,
      contentCategory,
      detectedFormat,
      textPreview: toCompactProjectSourceText([header, firstRow].filter(Boolean).join(' | ')),
      lineCount,
      characterCount,
      recordCount,
      summary,
      provenance: {
        strategy: 'extension-mime-v1',
        workspaceSourceId: source.workspaceSourceId,
      },
    };
  }

  return buildClassifiedOnlyProjectSourceParse(source, contentCategory, parserKind, parsedAt);
};

const getWorkspaceRelativeSourcePath = (workspacePath: string, storedPath: string) => {
  const normalizedWorkspacePath = workspacePath.replace(/\\/g, '/').replace(/\/+$/, '');
  const normalizedStoredPath = storedPath.replace(/\\/g, '/');
  if (normalizedStoredPath.startsWith(`${normalizedWorkspacePath}/`)) {
    return normalizedStoredPath.slice(normalizedWorkspacePath.length + 1);
  }
  return normalizedStoredPath;
};

const buildProjectSourceDedupeKey = (source: WorkspaceSourceRecord) =>
  [
    source.originalPath.trim().toLowerCase(),
    source.sizeBytes ?? '',
    source.modifiedAt ?? '',
  ].join('::');

const buildProjectSourceRecord = (
  assistantId: string,
  workspaceId: string | null,
  workspacePath: string,
  source: WorkspaceSourceRecord,
): ProjectSourceRecord => {
  const storedSegments = source.storedPath.replace(/\\/g, '/').split('/');
  const storedFilename = storedSegments[storedSegments.length - 1] ?? source.displayName;
  const extension = source.displayName.includes('.')
    ? `.${source.displayName.split('.').pop()?.toLowerCase() ?? ''}`
    : '';

  return {
    id: `project-source-${source.id}`,
    assistantId,
    workspaceId,
    workspaceSourceId: source.id,
    kind: 'uploaded-file',
    originalFilename: source.displayName,
    storedFilename,
    relativePath: getWorkspaceRelativeSourcePath(workspacePath, source.storedPath),
    fileExtension: extension,
    mimeType: inferProjectSourceMimeType(source.displayName),
    byteSize: source.sizeBytes ?? null,
    createdAt: source.importedAt,
    importedAt: source.importedAt,
    status: 'Ready',
    sourceOrigin: 'user-upload',
    contentCategory: inferProjectSourceContentCategory(source.displayName),
    dedupeKey: buildProjectSourceDedupeKey(source),
    parse: null,
    provenance: {
      importMode: 'copied-to-workspace',
    },
  };
};

const buildProjectExampleRecord = (
  artifact: BrowserTaskCapturedArtifact,
  promotedAt = nowIso(),
): ProjectExampleRecord => ({
  id: `example-${artifact.id}`,
  sourceArtifactId: artifact.id,
  sourceRunId: artifact.runId,
  assistantId: artifact.assistantId,
  workspaceId: artifact.workspaceId,
  kind: 'browser-captured-example',
  title: artifact.selectedTitle,
  summary: cleanBrowserOperatorText(artifact.selectionReason || artifact.summary),
  sourceSite: artifact.sourceSite,
  sourceUrl: artifact.selectedUrl,
  sourceId: null,
  workspaceSourceId: null,
  sourcePath: null,
  createdAt: artifact.createdAt,
  promotedAt,
  status: 'Ready',
  provenance: {
    sourceArtifactKind: 'browser-captured-result',
    captureStepKey: 'capture-structured-output',
  },
});

const buildProjectExampleRecordFromSource = (
  source: ProjectSourceRecord & { parse: ProjectSourceParse & { status: 'parsed' } },
  promotedAt = nowIso(),
): ProjectExampleRecord => ({
  id: `example-source-${source.id}`,
  sourceArtifactId: null,
  sourceRunId: null,
  assistantId: source.assistantId,
  workspaceId: source.workspaceId,
  kind: 'uploaded-source-example',
  title: buildProjectSourceExampleTitle(source.originalFilename),
  summary: buildProjectSourceExampleSummary(source),
  sourceSite: null,
  sourceUrl: null,
  sourceId: source.id,
  workspaceSourceId: source.workspaceSourceId,
  sourcePath: source.relativePath,
  createdAt: source.createdAt,
  promotedAt,
  status: 'Ready',
  provenance: {
    sourceKind: 'uploaded-project-source',
    sourceId: source.id,
    workspaceSourceId: source.workspaceSourceId,
    parserKind: source.parse.parserKind,
    contentCategory: source.contentCategory,
    relativePath: source.relativePath,
  },
});

const normalizeProjectExampleRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectExampleRecord, 'assistantId' | 'workspaceId'>> = {},
): ProjectExampleRecord | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const record = candidate as Partial<ProjectExampleRecord>;
  const assistantId = typeof record.assistantId === 'string' ? record.assistantId : fallback.assistantId;
  const workspaceId =
    typeof record.workspaceId === 'string' ? record.workspaceId : fallback.workspaceId ?? null;

  if (
    typeof record.id !== 'string' ||
    typeof assistantId !== 'string' ||
    typeof record.title !== 'string' ||
    typeof record.summary !== 'string' ||
    typeof record.createdAt !== 'string' ||
    typeof record.promotedAt !== 'string'
  ) {
    return null;
  }

  if (
    record.kind === 'browser-captured-example' &&
    typeof record.sourceArtifactId === 'string' &&
    typeof record.sourceRunId === 'string' &&
    isBrowserTaskSourceSite(record.sourceSite) &&
    typeof record.sourceUrl === 'string' &&
    record.sourceUrl.trim().length > 0
  ) {
    return {
      id: record.id,
      sourceArtifactId: record.sourceArtifactId,
      sourceRunId: record.sourceRunId,
      assistantId,
      workspaceId,
      kind: 'browser-captured-example',
      title: record.title,
      summary: record.summary,
      sourceSite: record.sourceSite,
      sourceUrl: record.sourceUrl,
      sourceId: null,
      workspaceSourceId: null,
      sourcePath: null,
      createdAt: record.createdAt,
      promotedAt: record.promotedAt,
      status: isProjectExampleStatus(record.status) ? record.status : 'Ready',
      provenance: {
        sourceArtifactKind: 'browser-captured-result',
        captureStepKey: 'capture-structured-output',
      },
    };
  }

  const sourceId =
    typeof record.sourceId === 'string'
      ? record.sourceId
      : typeof record.provenance === 'object' &&
          record.provenance &&
          typeof (record.provenance as { sourceId?: unknown }).sourceId === 'string'
        ? (record.provenance as { sourceId: string }).sourceId
        : null;
  const workspaceSourceId =
    typeof record.workspaceSourceId === 'string'
      ? record.workspaceSourceId
      : typeof record.provenance === 'object' &&
          record.provenance &&
          typeof (record.provenance as { workspaceSourceId?: unknown }).workspaceSourceId === 'string'
        ? (record.provenance as { workspaceSourceId: string }).workspaceSourceId
        : null;
  const sourcePath =
    typeof record.sourcePath === 'string'
      ? record.sourcePath
      : typeof record.provenance === 'object' &&
          record.provenance &&
          typeof (record.provenance as { relativePath?: unknown }).relativePath === 'string'
        ? (record.provenance as { relativePath: string }).relativePath
        : null;
  const provenanceParserKind =
    typeof record.provenance === 'object' &&
    record.provenance &&
    isProjectSourceParserKind((record.provenance as { parserKind?: unknown }).parserKind)
      ? (record.provenance as { parserKind: ProjectSourceParserKind }).parserKind
      : 'none';
  const provenanceContentCategory =
    typeof record.provenance === 'object' &&
    record.provenance &&
    isProjectSourceContentCategory((record.provenance as { contentCategory?: unknown }).contentCategory)
      ? (record.provenance as { contentCategory: ProjectSourceContentCategory }).contentCategory
      : null;

  if (
    record.kind === 'uploaded-source-example' &&
    sourceId &&
    workspaceSourceId &&
    sourcePath &&
    typeof provenanceContentCategory === 'string'
  ) {
    return {
      id: record.id,
      sourceArtifactId: null,
      sourceRunId: null,
      assistantId,
      workspaceId,
      kind: 'uploaded-source-example',
      title: record.title,
      summary: record.summary,
      sourceSite: null,
      sourceUrl: null,
      sourceId,
      workspaceSourceId,
      sourcePath,
      createdAt: record.createdAt,
      promotedAt: record.promotedAt,
      status: isProjectExampleStatus(record.status) ? record.status : 'Ready',
      provenance: {
        sourceKind: 'uploaded-project-source',
        sourceId,
        workspaceSourceId,
        parserKind: provenanceParserKind,
        contentCategory: provenanceContentCategory,
        relativePath: sourcePath,
      },
    };
  }

  return null;
};

const normalizeProjectExamples = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectExampleRecord, 'assistantId' | 'workspaceId'>> = {},
): ProjectExampleRecord[] => {
  const examples = Array.isArray(candidate)
    ? candidate
    : candidate && typeof candidate === 'object' && Array.isArray((candidate as { examples?: unknown[] }).examples)
      ? (candidate as { examples: unknown[] }).examples
      : [];

  return examples
    .map((example) => normalizeProjectExampleRecord(example, fallback))
    .filter((example): example is ProjectExampleRecord => Boolean(example))
    .sort((left, right) => right.promotedAt.localeCompare(left.promotedAt));
};

const buildProjectDatasetItemRecord = (
  dataset: Pick<ProjectDataset, 'id'>,
  example: ProjectExampleRecord,
  addedAt = nowIso(),
): ProjectDatasetItem => ({
  id: `dataset-item-${dataset.id}-${example.id}`,
  datasetId: dataset.id,
  sourceExampleId: example.id,
  sourceArtifactId: example.sourceArtifactId ?? null,
  sourcePath: example.sourcePath ?? null,
  title: example.title,
  summary: example.summary,
  sourceSite: example.sourceSite ?? null,
  sourceUrl: example.sourceUrl ?? null,
  createdAt: example.createdAt,
  addedAt,
  status: 'Ready',
  provenance: {
    sourceExampleKind: example.kind,
    sourceArtifactKind: example.sourceArtifactId ? 'browser-captured-result' : null,
  },
});

const buildDefaultProjectDataset = (
  assistantId: string,
  workspaceId: string | null,
  createdAt = nowIso(),
  items: ProjectDatasetItem[] = [],
): ProjectDataset => ({
  id: buildDefaultProjectDatasetId(assistantId),
  assistantId,
  workspaceId,
  name: DEFAULT_PROJECT_DATASET_NAME,
  kind: DEFAULT_PROJECT_DATASET_KIND,
  createdAt,
  updatedAt: createdAt,
  status: 'Ready',
  itemCount: items.length,
  items,
});

const buildPreparedDatasetRecord = (
  workspace: WorkspaceConfig,
  datasetExport: Pick<ProjectDatasetExport, 'id'>,
  item: ProjectDatasetItem,
  context: {
    examplesById: Map<string, ProjectExampleRecord>;
    projectSourcesById: Map<string, ProjectSourceRecord>;
    workspaceSourcesById: Map<string, WorkspaceSourceRecord>;
  },
): Promise<PreparedDatasetRecord> => {
  const buildBaseRecord = (content: PreparedDatasetRecordContent): PreparedDatasetRecord => ({
    id: `prepared-dataset-record-${datasetExport.id}-${item.id}`,
    datasetExportId: datasetExport.id,
    sourceDatasetItemId: item.id,
    sourceExampleId: item.sourceExampleId,
    title: item.title,
    summary: item.summary,
    sourceSite: item.sourceSite,
    sourceUrl: item.sourceUrl,
    sourcePath: item.sourcePath,
    createdAt: item.createdAt,
    ...content,
    provenance: {
      sourceDatasetKind: 'training-example-dataset',
      sourceExampleKind: item.provenance.sourceExampleKind,
      sourceArtifactKind: item.sourceArtifactId ? 'browser-captured-result' : null,
    },
  });

  if (item.provenance.sourceExampleKind !== 'uploaded-source-example') {
    return Promise.resolve(buildBaseRecord(buildMetadataOnlyPreparedDatasetRecordContent()));
  }

  const example = context.examplesById.get(item.sourceExampleId);
  if (!isUploadedSourceProjectExample(example)) {
    return Promise.resolve(buildBaseRecord(buildMetadataOnlyPreparedDatasetRecordContent()));
  }

  const source = context.projectSourcesById.get(example.sourceId);
  if (!source || source.parse?.status !== 'parsed' || !isNormalizedTextExportParserKind(source.parse.parserKind)) {
    return Promise.resolve(buildBaseRecord(buildMetadataOnlyPreparedDatasetRecordContent()));
  }
  const parsedSource = source as ProjectSourceRecord & {
    parse: ProjectSourceParse & { status: 'parsed'; parserKind: Extract<ProjectSourceParserKind, 'plain-text' | 'markdown' | 'json' | 'csv'> };
  };

  const workspaceSource = context.workspaceSourcesById.get(parsedSource.workspaceSourceId) ?? null;
  const resolveContent = async (): Promise<PreparedDatasetRecordContent> => {
    let normalizedText: string | null = null;

    if (workspaceSource) {
      try {
        const readResult = await workspaceEnvironment.readSourceText(workspace, workspaceSource);
        if (typeof readResult?.content === 'string' && readResult.content.trim().length > 0) {
          normalizedText = normalizePreparedDatasetText(parsedSource.parse.parserKind, readResult.content);
        }
      } catch {
        normalizedText = null;
      }
    }

    const contentText = normalizedText ?? buildPreparedDatasetFallbackContentText(parsedSource.parse);
    return contentText
      ? buildNormalizedPreparedDatasetRecordContent(contentText, parsedSource.parse.parserKind)
      : buildMetadataOnlyPreparedDatasetRecordContent();
  };

  return resolveContent().then((content) => buildBaseRecord(content));
};

const buildPreparedDatasetExportPayload = async (
  workspace: WorkspaceConfig,
  dataset: ProjectDataset,
  datasetExportId: string,
  exportedAt: string,
  examples: ProjectExampleRecord[],
  projectSources: ProjectSourceRecord[],
  workspaceSources: WorkspaceSourceRecord[],
): Promise<PreparedDatasetExportFilePayload> => {
  const uniqueItems = [...new Map(dataset.items.map((item) => [item.id, item])).values()];
  const examplesById = new Map(examples.map((example) => [example.id, example]));
  const projectSourcesById = new Map(projectSources.map((source) => [source.id, source]));
  const workspaceSourcesById = new Map(workspaceSources.map((source) => [source.id, source]));
  const records = await Promise.all(
    uniqueItems.map((item) =>
      buildPreparedDatasetRecord(workspace, { id: datasetExportId }, item, {
        examplesById,
        projectSourcesById,
        workspaceSourcesById,
      }),
    ),
  );
  const textReadyRecordCount = records.filter((record) => record.contentAvailable).length;

  return {
    schemaVersion: DEFAULT_PROJECT_DATASET_EXPORT_SCHEMA_VERSION,
    datasetId: dataset.id,
    datasetName: dataset.name,
    assistantId: dataset.assistantId,
    workspaceId: dataset.workspaceId,
    exportedAt,
    sourceItemCount: dataset.items.length,
    recordCount: records.length,
    textReadyRecordCount,
    records,
  };
};

const buildProjectDatasetExportRecord = (
  dataset: ProjectDataset,
  exportedPath: string,
  counts: Pick<PreparedDatasetExportFilePayload, 'recordCount' | 'sourceItemCount' | 'textReadyRecordCount'>,
  exportedAt = nowIso(),
  existingExport?: ProjectDatasetExport | null,
): ProjectDatasetExport => ({
  id: existingExport?.id ?? buildProjectDatasetExportId(dataset.id),
  datasetId: dataset.id,
  assistantId: dataset.assistantId,
  workspaceId: dataset.workspaceId,
  name: dataset.name,
  kind: DEFAULT_PROJECT_DATASET_EXPORT_KIND,
  schemaVersion: DEFAULT_PROJECT_DATASET_EXPORT_SCHEMA_VERSION,
  createdAt: existingExport?.createdAt ?? exportedAt,
  updatedAt: exportedAt,
  status: 'Ready',
  recordCount: counts.recordCount,
  sourceItemCount: counts.sourceItemCount,
  textReadyRecordCount: counts.textReadyRecordCount,
  exportedPath,
});

const buildProjectTrainingDraftModalitySummary = (
  recordCount: number,
  textReadyRecordCount: number,
): ProjectTrainingDraftModalitySummary => ({
  normalizedTextRecordCount: Math.max(0, Math.min(recordCount, textReadyRecordCount)),
  metadataOnlyRecordCount: Math.max(0, recordCount - Math.max(0, Math.min(recordCount, textReadyRecordCount))),
});

const buildProjectTrainingDraftManifestNotes = (
  modalitySummary: ProjectTrainingDraftModalitySummary,
): string[] =>
  modalitySummary.metadataOnlyRecordCount > 0
    ? [
        `${modalitySummary.metadataOnlyRecordCount} prepared record${
          modalitySummary.metadataOnlyRecordCount === 1 ? ' is' : 's are'
        } still metadata-only and may need richer text preparation before future training use.`,
      ]
    : [];

const buildProjectTrainingDraftName = (datasetName: string) => `${datasetName} training draft`;

const buildProjectTrainingDraftManifestPayload = (
  dataset: ProjectDataset,
  datasetExport: ProjectDatasetExport,
  trainingDraftId: string,
  createdAt: string,
  updatedAt: string,
): ProjectTrainingDraftManifestPayload => {
  const modalitySummary = buildProjectTrainingDraftModalitySummary(
    datasetExport.recordCount,
    datasetExport.textReadyRecordCount,
  );

  return {
    schemaVersion: DEFAULT_PROJECT_TRAINING_DRAFT_SCHEMA_VERSION,
    trainingDraftId,
    name: buildProjectTrainingDraftName(dataset.name),
    kind: DEFAULT_PROJECT_TRAINING_DRAFT_KIND,
    assistantId: dataset.assistantId,
    workspaceId: dataset.workspaceId,
    sourceDatasetId: dataset.id,
    sourceDatasetExportId: datasetExport.id,
    sourceExportPath: datasetExport.exportedPath,
    createdAt,
    updatedAt,
    recordCount: datasetExport.recordCount,
    textReadyRecordCount: datasetExport.textReadyRecordCount,
    modalitySummary,
    notes: buildProjectTrainingDraftManifestNotes(modalitySummary),
  };
};

const buildProjectTrainingDraftRecord = (
  dataset: ProjectDataset,
  datasetExport: ProjectDatasetExport,
  manifestPath: string,
  createdAt: string,
  updatedAt: string,
  existingDraft?: ProjectTrainingDraft | null,
  verification?: Pick<ProjectTrainingDraft, 'manifestExists' | 'manifestVerifiedAt'>,
): ProjectTrainingDraft => {
  const modalitySummary = buildProjectTrainingDraftModalitySummary(
    datasetExport.recordCount,
    datasetExport.textReadyRecordCount,
  );

  return {
    id: existingDraft?.id ?? buildProjectTrainingDraftId(datasetExport.id),
    assistantId: dataset.assistantId,
    workspaceId: dataset.workspaceId,
    sourceDatasetId: dataset.id,
    sourceDatasetExportId: datasetExport.id,
    name: buildProjectTrainingDraftName(dataset.name),
    kind: DEFAULT_PROJECT_TRAINING_DRAFT_KIND,
    schemaVersion: DEFAULT_PROJECT_TRAINING_DRAFT_SCHEMA_VERSION,
    createdAt: existingDraft?.createdAt ?? createdAt,
    updatedAt,
    status: 'Ready',
    recordCount: datasetExport.recordCount,
    textReadyRecordCount: datasetExport.textReadyRecordCount,
    sourceExportPath: datasetExport.exportedPath,
    manifestPath,
    manifestExists: verification?.manifestExists ?? existingDraft?.manifestExists ?? null,
    manifestVerifiedAt: verification?.manifestVerifiedAt ?? existingDraft?.manifestVerifiedAt ?? null,
    modalitySummary,
    provenance: {
      sourceExportKind: 'training-prepared-dataset-export',
    },
  };
};

const buildProjectAssistantPackageSummary = (
  assistant: AssistantRecord,
  hasDefaultTrainingDraft: boolean,
): ProjectAssistantPackageSummary => ({
  uploadedSourceCount: assistant.projectData.sources.length,
  projectExampleCount: assistant.projectData.examples.length,
  datasetCount: assistant.projectData.datasets.length,
  trainingDraftCount: assistant.projectData.trainingDrafts.length,
  hasDefaultTrainingDraft,
});

const buildProjectAssistantPackageName = (assistant: AssistantRecord) =>
  `${assistant.draft.configuration.name.trim() || 'Assistant'} installed package`;

const buildProjectAssistantPackageWritePayload = (
  assistant: AssistantRecord,
  workspaceId: string | null,
  summary: ProjectAssistantPackageSummary,
  packageId: string,
  createdAt: string,
  updatedAt: string,
  sourceDatasetExport: ProjectDatasetExport | null,
  sourceTrainingDraft: ProjectTrainingDraft | null,
): AssistantPackageWritePayload => {
  const activeVersion =
    assistant.versions.find((version) => version.id === assistant.activeVersionId) ??
    assistant.versions.find((version) => version.id === assistant.draft.basedOnVersionId) ??
    null;

  return {
    packageId,
    manifest: {
      schemaVersion: DEFAULT_PROJECT_ASSISTANT_PACKAGE_SCHEMA_VERSION,
      packageId,
      name: buildProjectAssistantPackageName(assistant),
      kind: DEFAULT_PROJECT_ASSISTANT_PACKAGE_KIND,
      assistantId: assistant.id,
      workspaceId,
      createdAt,
      updatedAt,
      status: 'Installed',
      sourceTrainingDraftId: sourceTrainingDraft?.id ?? null,
      sourceDatasetExportId: sourceDatasetExport?.id ?? null,
      sourceTrainingDraftManifestPath: sourceTrainingDraft?.manifestPath ?? null,
      sourceDatasetExportPath: sourceDatasetExport?.exportedPath ?? null,
      summary,
    },
    snapshot: {
      schemaVersion: DEFAULT_PROJECT_ASSISTANT_PACKAGE_SCHEMA_VERSION,
      packageId,
      assistantId: assistant.id,
      workspaceId,
      packagedAt: updatedAt,
      assistant: {
        createdAt: assistant.createdAt,
        activeVersionId: assistant.activeVersionId,
        buildStep: assistant.draft.buildStep,
        validationReadiness: assistant.draft.validation.readiness,
        configuration: assistant.draft.configuration,
        activeVersion: activeVersion
          ? {
              id: activeVersion.id,
              label: activeVersion.label,
              createdAt: activeVersion.createdAt,
              summary: activeVersion.summary,
            }
          : null,
      },
      projectDataSummary: summary,
      references: {
        sourceTrainingDraftId: sourceTrainingDraft?.id ?? null,
        sourceDatasetExportId: sourceDatasetExport?.id ?? null,
        sourceTrainingDraftManifestPath: sourceTrainingDraft?.manifestPath ?? null,
        sourceDatasetExportPath: sourceDatasetExport?.exportedPath ?? null,
      },
    },
  };
};

const buildProjectAssistantPackageRecord = (
  assistant: AssistantRecord,
  workspaceId: string | null,
  writeResult: {
    packagePath: string;
    manifestPath: string;
    snapshotPath: string;
  },
  createdAt: string,
  updatedAt: string,
  summary: ProjectAssistantPackageSummary,
  sourceDatasetExport: ProjectDatasetExport | null,
  sourceTrainingDraft: ProjectTrainingDraft | null,
  existingPackage?: ProjectAssistantPackage | null,
  verification?: Pick<ProjectAssistantPackage, 'manifestExists' | 'manifestVerifiedAt'>,
): ProjectAssistantPackage => ({
  id: existingPackage?.id ?? buildProjectAssistantPackageId(assistant.id),
  assistantId: assistant.id,
  workspaceId,
  name: buildProjectAssistantPackageName(assistant),
  kind: DEFAULT_PROJECT_ASSISTANT_PACKAGE_KIND,
  schemaVersion: DEFAULT_PROJECT_ASSISTANT_PACKAGE_SCHEMA_VERSION,
  createdAt: existingPackage?.createdAt ?? createdAt,
  updatedAt,
  status: 'Installed',
  sourceTrainingDraftId: sourceTrainingDraft?.id ?? null,
  sourceDatasetExportId: sourceDatasetExport?.id ?? null,
  sourceManifestPath: sourceTrainingDraft?.manifestPath ?? null,
  packagePath: writeResult.packagePath,
  manifestPath: writeResult.manifestPath,
  snapshotPath: writeResult.snapshotPath,
  manifestExists: verification?.manifestExists ?? existingPackage?.manifestExists ?? null,
  manifestVerifiedAt: verification?.manifestVerifiedAt ?? existingPackage?.manifestVerifiedAt ?? null,
  summary,
  provenance: {
    packagingStrategy: 'assistant-install-v1',
  },
});

const normalizeProjectDatasetItemRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectDatasetItem, 'datasetId' | 'sourceArtifactId' | 'sourcePath'>> = {},
): ProjectDatasetItem | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const item = candidate as Partial<ProjectDatasetItem>;
  const datasetId = typeof item.datasetId === 'string' ? item.datasetId : fallback.datasetId;
  const sourceArtifactId =
    typeof item.sourceArtifactId === 'string'
      ? item.sourceArtifactId
      : fallback.sourceArtifactId ?? null;
  const sourcePath =
    typeof item.sourcePath === 'string'
      ? item.sourcePath
      : fallback.sourcePath ?? null;
  const sourceSite = isBrowserTaskSourceSite(item.sourceSite) ? item.sourceSite : null;
  const sourceUrl =
    typeof item.sourceUrl === 'string' && item.sourceUrl.trim().length > 0 ? item.sourceUrl : null;
  const sourceExampleKind =
    typeof item.provenance === 'object' &&
    item.provenance &&
    ((item.provenance as { sourceExampleKind?: unknown }).sourceExampleKind === 'browser-captured-example' ||
      (item.provenance as { sourceExampleKind?: unknown }).sourceExampleKind === 'uploaded-source-example')
      ? ((item.provenance as { sourceExampleKind: ProjectExampleRecord['kind'] }).sourceExampleKind)
      : sourceArtifactId
        ? 'browser-captured-example'
        : 'uploaded-source-example';

  if (
    typeof item.id !== 'string' ||
    typeof datasetId !== 'string' ||
    typeof item.sourceExampleId !== 'string' ||
    typeof item.title !== 'string' ||
    typeof item.summary !== 'string' ||
    typeof item.createdAt !== 'string' ||
    typeof item.addedAt !== 'string' ||
    (!sourceSite && !sourcePath)
  ) {
    return null;
  }

  return {
    id: item.id,
    datasetId,
    sourceExampleId: item.sourceExampleId,
    sourceArtifactId,
    sourcePath,
    title: item.title,
    summary: item.summary,
    sourceSite,
    sourceUrl,
    createdAt: item.createdAt,
    addedAt: item.addedAt,
    status: isProjectDatasetItemStatus(item.status) ? item.status : 'Ready',
    provenance: {
      sourceExampleKind,
      sourceArtifactKind: sourceArtifactId ? 'browser-captured-result' : null,
    },
  };
};

const normalizeProjectDatasetItems = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectDatasetItem, 'datasetId' | 'sourceArtifactId' | 'sourcePath'>> = {},
): ProjectDatasetItem[] =>
  Array.isArray(candidate)
    ? candidate
        .map((item) => normalizeProjectDatasetItemRecord(item, fallback))
        .filter((item): item is ProjectDatasetItem => Boolean(item))
        .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
    : [];

const normalizeProjectDatasetRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectDataset, 'assistantId' | 'workspaceId'>> = {},
): ProjectDataset | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const dataset = candidate as Partial<ProjectDataset>;
  const assistantId = typeof dataset.assistantId === 'string' ? dataset.assistantId : fallback.assistantId;
  const workspaceId =
    typeof dataset.workspaceId === 'string' ? dataset.workspaceId : fallback.workspaceId ?? null;

  if (
    typeof dataset.id !== 'string' ||
    typeof assistantId !== 'string' ||
    typeof dataset.name !== 'string' ||
    dataset.kind !== DEFAULT_PROJECT_DATASET_KIND ||
    typeof dataset.createdAt !== 'string' ||
    typeof dataset.updatedAt !== 'string'
  ) {
    return null;
  }

  const items = normalizeProjectDatasetItems(dataset.items, {
    datasetId: dataset.id,
    sourceArtifactId: null,
    sourcePath: null,
  });

  return {
    id: dataset.id,
    assistantId,
    workspaceId,
    name: dataset.name,
    kind: DEFAULT_PROJECT_DATASET_KIND,
    createdAt: dataset.createdAt,
    updatedAt: dataset.updatedAt,
    status: isProjectDatasetStatus(dataset.status) ? dataset.status : 'Ready',
    itemCount: items.length,
    items,
  };
};

const normalizeProjectDatasets = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectDataset, 'assistantId' | 'workspaceId'>> = {},
): ProjectDataset[] => {
  const datasets = Array.isArray(candidate)
    ? candidate
    : candidate && typeof candidate === 'object' && Array.isArray((candidate as { datasets?: unknown[] }).datasets)
      ? (candidate as { datasets: unknown[] }).datasets
      : [];

  return datasets
    .map((dataset) => normalizeProjectDatasetRecord(dataset, fallback))
    .filter((dataset): dataset is ProjectDataset => Boolean(dataset))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const normalizeProjectDatasetExportRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectDatasetExport, 'assistantId' | 'workspaceId'>> = {},
): ProjectDatasetExport | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const datasetExport = candidate as Partial<ProjectDatasetExport>;
  const assistantId =
    typeof datasetExport.assistantId === 'string' ? datasetExport.assistantId : fallback.assistantId;
  const workspaceId =
    typeof datasetExport.workspaceId === 'string' ? datasetExport.workspaceId : fallback.workspaceId ?? null;

  if (
    typeof datasetExport.id !== 'string' ||
    typeof datasetExport.datasetId !== 'string' ||
    typeof assistantId !== 'string' ||
    typeof datasetExport.name !== 'string' ||
    datasetExport.kind !== DEFAULT_PROJECT_DATASET_EXPORT_KIND ||
    datasetExport.schemaVersion !== DEFAULT_PROJECT_DATASET_EXPORT_SCHEMA_VERSION ||
    typeof datasetExport.createdAt !== 'string' ||
    typeof datasetExport.updatedAt !== 'string' ||
    typeof datasetExport.recordCount !== 'number' ||
    !Number.isFinite(datasetExport.recordCount) ||
    datasetExport.recordCount < 0 ||
    typeof datasetExport.sourceItemCount !== 'number' ||
    !Number.isFinite(datasetExport.sourceItemCount) ||
    datasetExport.sourceItemCount < 0 ||
    typeof datasetExport.exportedPath !== 'string' ||
    datasetExport.exportedPath.trim().length === 0
  ) {
    return null;
  }

  const textReadyRecordCount =
    typeof datasetExport.textReadyRecordCount === 'number' && Number.isFinite(datasetExport.textReadyRecordCount)
      ? Math.max(0, Math.floor(datasetExport.textReadyRecordCount))
      : 0;

  return {
    id: datasetExport.id,
    datasetId: datasetExport.datasetId,
    assistantId,
    workspaceId,
    name: datasetExport.name,
    kind: DEFAULT_PROJECT_DATASET_EXPORT_KIND,
    schemaVersion: DEFAULT_PROJECT_DATASET_EXPORT_SCHEMA_VERSION,
    createdAt: datasetExport.createdAt,
    updatedAt: datasetExport.updatedAt,
    status: isProjectDatasetExportStatus(datasetExport.status) ? datasetExport.status : 'Ready',
    recordCount: Math.max(0, Math.floor(datasetExport.recordCount)),
    sourceItemCount: Math.max(0, Math.floor(datasetExport.sourceItemCount)),
    textReadyRecordCount: Math.min(Math.max(0, Math.floor(datasetExport.recordCount)), textReadyRecordCount),
    exportedPath: datasetExport.exportedPath,
  };
};

const normalizeProjectDatasetExports = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectDatasetExport, 'assistantId' | 'workspaceId'>> = {},
): ProjectDatasetExport[] => {
  const datasetExports = Array.isArray(candidate)
    ? candidate
    : candidate && typeof candidate === 'object' && Array.isArray((candidate as { datasetExports?: unknown[] }).datasetExports)
      ? (candidate as { datasetExports: unknown[] }).datasetExports
      : [];

  return datasetExports
    .map((datasetExport) => normalizeProjectDatasetExportRecord(datasetExport, fallback))
    .filter((datasetExport): datasetExport is ProjectDatasetExport => Boolean(datasetExport))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const normalizeProjectTrainingDraftRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectTrainingDraft, 'assistantId' | 'workspaceId'>> = {},
): ProjectTrainingDraft | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const trainingDraft = candidate as Partial<ProjectTrainingDraft>;
  const assistantId =
    typeof trainingDraft.assistantId === 'string' ? trainingDraft.assistantId : fallback.assistantId;
  const workspaceId =
    typeof trainingDraft.workspaceId === 'string' ? trainingDraft.workspaceId : fallback.workspaceId ?? null;

  if (
    typeof trainingDraft.id !== 'string' ||
    typeof assistantId !== 'string' ||
    typeof trainingDraft.sourceDatasetId !== 'string' ||
    typeof trainingDraft.sourceDatasetExportId !== 'string' ||
    typeof trainingDraft.name !== 'string' ||
    trainingDraft.kind !== DEFAULT_PROJECT_TRAINING_DRAFT_KIND ||
    trainingDraft.schemaVersion !== DEFAULT_PROJECT_TRAINING_DRAFT_SCHEMA_VERSION ||
    typeof trainingDraft.createdAt !== 'string' ||
    typeof trainingDraft.updatedAt !== 'string' ||
    typeof trainingDraft.recordCount !== 'number' ||
    !Number.isFinite(trainingDraft.recordCount) ||
    trainingDraft.recordCount < 0 ||
    typeof trainingDraft.textReadyRecordCount !== 'number' ||
    !Number.isFinite(trainingDraft.textReadyRecordCount) ||
    trainingDraft.textReadyRecordCount < 0 ||
    typeof trainingDraft.sourceExportPath !== 'string' ||
    trainingDraft.sourceExportPath.trim().length === 0 ||
    typeof trainingDraft.manifestPath !== 'string' ||
    trainingDraft.manifestPath.trim().length === 0
  ) {
    return null;
  }

  const normalizedRecordCount = Math.max(0, Math.floor(trainingDraft.recordCount));
  const normalizedTextReadyRecordCount = Math.min(
    normalizedRecordCount,
    Math.max(0, Math.floor(trainingDraft.textReadyRecordCount)),
  );
  const modalitySummary = buildProjectTrainingDraftModalitySummary(
    normalizedRecordCount,
    normalizedTextReadyRecordCount,
  );

  return {
    id: trainingDraft.id,
    assistantId,
    workspaceId,
    sourceDatasetId: trainingDraft.sourceDatasetId,
    sourceDatasetExportId: trainingDraft.sourceDatasetExportId,
    name: trainingDraft.name,
    kind: DEFAULT_PROJECT_TRAINING_DRAFT_KIND,
    schemaVersion: DEFAULT_PROJECT_TRAINING_DRAFT_SCHEMA_VERSION,
    createdAt: trainingDraft.createdAt,
    updatedAt: trainingDraft.updatedAt,
    status: isProjectTrainingDraftStatus(trainingDraft.status) ? trainingDraft.status : 'Ready',
    recordCount: normalizedRecordCount,
    textReadyRecordCount: normalizedTextReadyRecordCount,
    sourceExportPath: trainingDraft.sourceExportPath,
    manifestPath: trainingDraft.manifestPath,
    manifestExists: typeof trainingDraft.manifestExists === 'boolean' ? trainingDraft.manifestExists : null,
    manifestVerifiedAt:
      typeof trainingDraft.manifestVerifiedAt === 'string' && trainingDraft.manifestVerifiedAt.trim().length > 0
        ? trainingDraft.manifestVerifiedAt
        : null,
    modalitySummary,
    provenance: {
      sourceExportKind: 'training-prepared-dataset-export',
    },
  };
};

const normalizeProjectTrainingDrafts = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectTrainingDraft, 'assistantId' | 'workspaceId'>> = {},
): ProjectTrainingDraft[] => {
  const trainingDrafts = Array.isArray(candidate)
    ? candidate
    : candidate &&
        typeof candidate === 'object' &&
        Array.isArray((candidate as { trainingDrafts?: unknown[] }).trainingDrafts)
      ? (candidate as { trainingDrafts: unknown[] }).trainingDrafts
      : [];

  return trainingDrafts
    .map((trainingDraft) => normalizeProjectTrainingDraftRecord(trainingDraft, fallback))
    .filter((trainingDraft): trainingDraft is ProjectTrainingDraft => Boolean(trainingDraft))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const normalizeProjectAssistantPackageSummary = (candidate: unknown): ProjectAssistantPackageSummary => {
  const summary = candidate && typeof candidate === 'object' ? (candidate as Partial<ProjectAssistantPackageSummary>) : {};

  return {
    uploadedSourceCount:
      typeof summary.uploadedSourceCount === 'number' && Number.isFinite(summary.uploadedSourceCount)
        ? Math.max(0, Math.floor(summary.uploadedSourceCount))
        : 0,
    projectExampleCount:
      typeof summary.projectExampleCount === 'number' && Number.isFinite(summary.projectExampleCount)
        ? Math.max(0, Math.floor(summary.projectExampleCount))
        : 0,
    datasetCount:
      typeof summary.datasetCount === 'number' && Number.isFinite(summary.datasetCount)
        ? Math.max(0, Math.floor(summary.datasetCount))
        : 0,
    trainingDraftCount:
      typeof summary.trainingDraftCount === 'number' && Number.isFinite(summary.trainingDraftCount)
        ? Math.max(0, Math.floor(summary.trainingDraftCount))
        : 0,
    hasDefaultTrainingDraft: Boolean(summary.hasDefaultTrainingDraft),
  };
};

const normalizeProjectAssistantPackageRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectAssistantPackage, 'assistantId' | 'workspaceId'>> = {},
): ProjectAssistantPackage | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const installedPackage = candidate as Partial<ProjectAssistantPackage>;
  const assistantId =
    typeof installedPackage.assistantId === 'string' ? installedPackage.assistantId : fallback.assistantId;
  const workspaceId =
    typeof installedPackage.workspaceId === 'string' ? installedPackage.workspaceId : fallback.workspaceId ?? null;

  if (
    typeof installedPackage.id !== 'string' ||
    typeof assistantId !== 'string' ||
    typeof installedPackage.name !== 'string' ||
    installedPackage.kind !== DEFAULT_PROJECT_ASSISTANT_PACKAGE_KIND ||
    installedPackage.schemaVersion !== DEFAULT_PROJECT_ASSISTANT_PACKAGE_SCHEMA_VERSION ||
    typeof installedPackage.createdAt !== 'string' ||
    typeof installedPackage.updatedAt !== 'string' ||
    typeof installedPackage.packagePath !== 'string' ||
    installedPackage.packagePath.trim().length === 0 ||
    typeof installedPackage.manifestPath !== 'string' ||
    installedPackage.manifestPath.trim().length === 0 ||
    typeof installedPackage.snapshotPath !== 'string' ||
    installedPackage.snapshotPath.trim().length === 0
  ) {
    return null;
  }

  return {
    id: installedPackage.id,
    assistantId,
    workspaceId,
    name: installedPackage.name,
    kind: DEFAULT_PROJECT_ASSISTANT_PACKAGE_KIND,
    schemaVersion: DEFAULT_PROJECT_ASSISTANT_PACKAGE_SCHEMA_VERSION,
    createdAt: installedPackage.createdAt,
    updatedAt: installedPackage.updatedAt,
    status: isProjectAssistantPackageStatus(installedPackage.status) ? installedPackage.status : 'Installed',
    sourceTrainingDraftId: typeof installedPackage.sourceTrainingDraftId === 'string' ? installedPackage.sourceTrainingDraftId : null,
    sourceDatasetExportId:
      typeof installedPackage.sourceDatasetExportId === 'string' ? installedPackage.sourceDatasetExportId : null,
    sourceManifestPath: typeof installedPackage.sourceManifestPath === 'string' ? installedPackage.sourceManifestPath : null,
    packagePath: installedPackage.packagePath,
    manifestPath: installedPackage.manifestPath,
    snapshotPath: installedPackage.snapshotPath,
    manifestExists: typeof installedPackage.manifestExists === 'boolean' ? installedPackage.manifestExists : null,
    manifestVerifiedAt:
      typeof installedPackage.manifestVerifiedAt === 'string' && installedPackage.manifestVerifiedAt.trim().length > 0
        ? installedPackage.manifestVerifiedAt
        : null,
    summary: normalizeProjectAssistantPackageSummary(installedPackage.summary),
    provenance: {
      packagingStrategy: 'assistant-install-v1',
    },
  };
};

const normalizeProjectAssistantPackages = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectAssistantPackage, 'assistantId' | 'workspaceId'>> = {},
): ProjectAssistantPackage[] => {
  const installedPackages = Array.isArray(candidate)
    ? candidate
    : candidate &&
        typeof candidate === 'object' &&
        Array.isArray((candidate as { installedPackages?: unknown[] }).installedPackages)
      ? (candidate as { installedPackages: unknown[] }).installedPackages
      : [];

  return installedPackages
    .map((installedPackage) => normalizeProjectAssistantPackageRecord(installedPackage, fallback))
    .filter((installedPackage): installedPackage is ProjectAssistantPackage => Boolean(installedPackage))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const normalizeProjectSourceParse = (
  candidate: unknown,
  source: Pick<ProjectSourceRecord, 'id' | 'assistantId' | 'workspaceId' | 'workspaceSourceId' | 'originalFilename' | 'contentCategory'>,
): ProjectSourceParse | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const parse = candidate as Partial<ProjectSourceParse>;
  const parserKind = isProjectSourceParserKind(parse.parserKind)
    ? parse.parserKind
    : inferProjectSourceParserKind(source.originalFilename, null);
  const detectedFormat =
    typeof parse.detectedFormat === 'string' && parse.detectedFormat.trim().length > 0
      ? parse.detectedFormat
      : inferProjectSourceDetectedFormat(source.originalFilename, parserKind);

  if (
    typeof parse.sourceId !== 'string' ||
    parse.sourceId !== source.id ||
    typeof parse.assistantId !== 'string' ||
    parse.assistantId !== source.assistantId ||
    !isProjectSourceParseStatus(parse.status) ||
    typeof parse.parsedAt !== 'string' ||
    typeof parse.summary !== 'string'
  ) {
    return null;
  }

  return {
    sourceId: source.id,
    assistantId: source.assistantId,
    workspaceId:
      typeof parse.workspaceId === 'string'
        ? parse.workspaceId
        : source.workspaceId,
    status: parse.status,
    parserKind,
    parsedAt: parse.parsedAt,
    contentCategory: source.contentCategory,
    detectedFormat,
    textPreview: typeof parse.textPreview === 'string' ? parse.textPreview : null,
    lineCount: typeof parse.lineCount === 'number' && Number.isFinite(parse.lineCount) ? Math.max(0, Math.floor(parse.lineCount)) : null,
    characterCount:
      typeof parse.characterCount === 'number' && Number.isFinite(parse.characterCount)
        ? Math.max(0, Math.floor(parse.characterCount))
        : null,
    recordCount:
      typeof parse.recordCount === 'number' && Number.isFinite(parse.recordCount)
        ? Math.max(0, Math.floor(parse.recordCount))
        : null,
    summary: toProjectSourceParseSummary(parse.summary, 'Source parse summary unavailable.'),
    provenance: {
      strategy: 'extension-mime-v1',
      workspaceSourceId:
        typeof parse.provenance === 'object' &&
        parse.provenance &&
        typeof (parse.provenance as { workspaceSourceId?: unknown }).workspaceSourceId === 'string'
          ? (parse.provenance as { workspaceSourceId: string }).workspaceSourceId
          : source.workspaceSourceId,
    },
  };
};

const normalizeProjectSourceRecord = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectSourceRecord, 'assistantId' | 'workspaceId'>> = {},
): ProjectSourceRecord | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const source = candidate as Partial<ProjectSourceRecord>;
  const assistantId = typeof source.assistantId === 'string' ? source.assistantId : fallback.assistantId;
  const workspaceId =
    typeof source.workspaceId === 'string' ? source.workspaceId : fallback.workspaceId ?? null;

  if (
    typeof source.id !== 'string' ||
    typeof assistantId !== 'string' ||
    typeof source.workspaceSourceId !== 'string' ||
    source.kind !== 'uploaded-file' ||
    typeof source.originalFilename !== 'string' ||
    typeof source.storedFilename !== 'string' ||
    typeof source.relativePath !== 'string' ||
    typeof source.fileExtension !== 'string' ||
    typeof source.importedAt !== 'string' ||
    typeof source.createdAt !== 'string' ||
    source.sourceOrigin !== 'user-upload' ||
    typeof source.dedupeKey !== 'string' ||
    typeof source.contentCategory !== 'string'
  ) {
    return null;
  }

  const contentCategory = inferProjectSourceContentCategory(source.originalFilename);
  const normalizedSource = {
    id: source.id,
    assistantId,
    workspaceId,
    workspaceSourceId: source.workspaceSourceId,
    kind: 'uploaded-file' as const,
    originalFilename: source.originalFilename,
    storedFilename: source.storedFilename,
    relativePath: source.relativePath,
    fileExtension: source.fileExtension,
    mimeType: typeof source.mimeType === 'string' ? source.mimeType : inferProjectSourceMimeType(source.originalFilename),
    byteSize: typeof source.byteSize === 'number' && Number.isFinite(source.byteSize) ? source.byteSize : null,
    createdAt: source.createdAt,
    importedAt: source.importedAt,
    status: isProjectSourceStatus(source.status) ? source.status : 'Ready',
    sourceOrigin: 'user-upload' as const,
    contentCategory,
    dedupeKey: source.dedupeKey,
  };

  return {
    ...normalizedSource,
    parse: normalizeProjectSourceParse(source.parse, normalizedSource),
    provenance: {
      importMode: 'copied-to-workspace',
    },
  };
};

const normalizeProjectSources = (
  candidate: unknown,
  fallback: Partial<Pick<ProjectSourceRecord, 'assistantId' | 'workspaceId'>> = {},
): ProjectSourceRecord[] => {
  const sources = Array.isArray(candidate)
    ? candidate
    : candidate && typeof candidate === 'object' && Array.isArray((candidate as { sources?: unknown[] }).sources)
      ? (candidate as { sources: unknown[] }).sources
      : [];

  return sources
    .map((source) => normalizeProjectSourceRecord(source, fallback))
    .filter((source): source is ProjectSourceRecord => Boolean(source))
    .sort((left, right) => right.importedAt.localeCompare(left.importedAt));
};

const browserSkillKinds: BrowserSkillKind[] = [
  'search_open_result',
  'structured_extraction',
  'shopping_open_verified_pdp',
  'shopping_add_to_cart',
];

const browserSkillBindingFields: BrowserSkillTemplateParameterBindingField[] = [
  'task.query',
  'task.selectionContext',
  'search-query.params.query',
  'search-query.params.url',
  'compare-options.params.priceCeilingUsd',
];

const isBrowserSkillKind = (value: unknown): value is BrowserSkillKind =>
  typeof value === 'string' && browserSkillKinds.includes(value as BrowserSkillKind);

const isBrowserSkillBindingField = (value: unknown): value is BrowserSkillTemplateParameterBindingField =>
  typeof value === 'string' && browserSkillBindingFields.includes(value as BrowserSkillTemplateParameterBindingField);

const normalizeBrowserSkillTemplateParameterBinding = (
  candidate: unknown,
): BrowserSkillTemplateParameterBinding | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const binding = candidate as Partial<BrowserSkillTemplateParameterBinding>;
  if (
    !isBrowserSkillBindingField(binding.field) ||
    typeof binding.parameterName !== 'string' ||
    binding.parameterName.trim().length === 0 ||
    typeof binding.placeholder !== 'string' ||
    binding.placeholder.trim().length === 0
  ) {
    return null;
  }

  return {
    field: binding.field,
    parameterName: binding.parameterName,
    placeholder: binding.placeholder,
  };
};

const normalizeBrowserSkillTemplateStep = (candidate: unknown): BrowserSkillTemplateStep | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const step = candidate as Partial<BrowserSkillTemplateStep>;
  const baseStep = normalizeBrowserTaskStepDefinition(step.baseStep);
  if (
    typeof step.stepKey !== 'string' ||
    step.stepKey.trim().length === 0 ||
    !isBrowserTaskStepKind(step.kind) ||
    !baseStep
  ) {
    return null;
  }

  return {
    stepKey: step.stepKey,
    kind: step.kind,
    baseStep,
    fixedActionSpec: normalizeBrowserActionSpec(step.fixedActionSpec),
    fixedVerification: normalizeBrowserTaskStepVerification(step.fixedVerification),
    parameterBindings: Array.isArray(step.parameterBindings)
      ? step.parameterBindings
          .map((binding) => normalizeBrowserSkillTemplateParameterBinding(binding))
          .filter((binding): binding is BrowserSkillTemplateParameterBinding => Boolean(binding))
      : [],
    stableAnchors: Array.isArray(step.stableAnchors) ? step.stableAnchors.map((item) => String(item)).filter(Boolean) : [],
  };
};

const normalizeBrowserSkillTemplate = (candidate: unknown): BrowserSkillTemplate | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const template = candidate as Partial<BrowserSkillTemplate>;
  if (
    typeof template.summary !== 'string' ||
    typeof template.normalizedGoal !== 'string' ||
    typeof template.query !== 'string' ||
    typeof template.selectionContext !== 'string'
  ) {
    return null;
  }

  return {
    summary: template.summary,
    normalizedGoal: template.normalizedGoal,
    query: template.query,
    selectionContext: template.selectionContext,
    sourceSite: isBrowserTaskSourceSite(template.sourceSite) ? template.sourceSite : null,
    sourceGoal: isBrowserTaskSourceGoal(template.sourceGoal) ? template.sourceGoal : null,
    targetDomain: typeof template.targetDomain === 'string' && template.targetDomain.trim().length > 0 ? template.targetDomain : null,
    constraints: Array.isArray(template.constraints) ? template.constraints.map((item) => String(item)).filter(Boolean) : [],
    assumptions: Array.isArray(template.assumptions) ? template.assumptions.map((item) => String(item)).filter(Boolean) : [],
    previewCommands: Array.isArray(template.previewCommands)
      ? template.previewCommands.map((item) => String(item)).filter(Boolean)
      : [],
    shoppingIntent: normalizeShoppingTaskIntent((template as { shoppingIntent?: unknown }).shoppingIntent),
    steps: Array.isArray(template.steps)
      ? template.steps
          .map((step) => normalizeBrowserSkillTemplateStep(step))
          .filter((step): step is BrowserSkillTemplateStep => Boolean(step))
      : [],
  };
};

const normalizeBrowserSkillContract = (candidate: unknown): BrowserSkillContract => {
  const contract = candidate && typeof candidate === 'object' ? (candidate as Partial<BrowserSkillContract>) : {};
  return {
    requiredPreconditions: Array.isArray(contract.requiredPreconditions)
      ? contract.requiredPreconditions.map((item) => String(item)).filter(Boolean)
      : [],
    expectedPostconditions: Array.isArray(contract.expectedPostconditions)
      ? contract.expectedPostconditions.map((item) => String(item)).filter(Boolean)
      : [],
    requiredEffectTypes: Array.isArray(contract.requiredEffectTypes)
      ? contract.requiredEffectTypes.filter((item): item is BrowserEffectType => isBrowserEffectType(item))
      : [],
    approvalRequirements: Array.isArray(contract.approvalRequirements)
      ? contract.approvalRequirements.map((item) => String(item)).filter(Boolean)
      : [],
    evidenceRequirements: Array.isArray(contract.evidenceRequirements)
      ? contract.evidenceRequirements.map((item) => String(item)).filter(Boolean)
      : [],
    verifierRequirements: Array.isArray(contract.verifierRequirements)
      ? contract.verifierRequirements.map((item) => String(item)).filter(Boolean)
      : [],
    driftSensitivityNotes: Array.isArray(contract.driftSensitivityNotes)
      ? contract.driftSensitivityNotes.map((item) => String(item)).filter(Boolean)
      : [],
  };
};

const createDefaultBrowserSkillHealthSummary = (
  overrides: Partial<BrowserSkillHealthSummary> = {},
): BrowserSkillHealthSummary => {
  const autoUseEnabled = overrides.autoUseEnabled ?? true;
  const computedStatus = isBrowserSkillHealthComputedStatus(overrides.computedStatus)
    ? overrides.computedStatus
    : 'unknown';
  const effectiveStatus = autoUseEnabled
    ? isBrowserSkillHealthStatus(overrides.effectiveStatus)
      ? overrides.effectiveStatus
      : computedStatus
    : 'disabled';

  return {
    computedStatus,
    effectiveStatus,
    autoUseEnabled,
    trialCount:
      typeof overrides.trialCount === 'number' && Number.isFinite(overrides.trialCount)
        ? Math.max(0, Math.floor(overrides.trialCount))
        : 0,
    passCount:
      typeof overrides.passCount === 'number' && Number.isFinite(overrides.passCount)
        ? Math.max(0, Math.floor(overrides.passCount))
        : 0,
    passRate:
      typeof overrides.passRate === 'number' && Number.isFinite(overrides.passRate)
        ? Math.max(0, Math.min(1, overrides.passRate))
        : null,
    lastCheckedAt: typeof overrides.lastCheckedAt === 'string' ? overrides.lastCheckedAt : null,
    lastHealthyAt: typeof overrides.lastHealthyAt === 'string' ? overrides.lastHealthyAt : null,
    dominantFailureCategory: isBrowserSkillFailureTriageCategory(overrides.dominantFailureCategory)
      ? overrides.dominantFailureCategory
      : null,
    recentFailureCategories: Array.isArray(overrides.recentFailureCategories)
      ? overrides.recentFailureCategories.filter(isBrowserSkillFailureTriageCategory)
      : [],
    healthReasonSummary:
      typeof overrides.healthReasonSummary === 'string' && overrides.healthReasonSummary.trim().length > 0
        ? overrides.healthReasonSummary.trim()
        : null,
    latestHealthReportPath:
      typeof overrides.latestHealthReportPath === 'string' && overrides.latestHealthReportPath.trim().length > 0
        ? overrides.latestHealthReportPath.trim()
        : null,
  };
};

const normalizeBrowserSkillHealthSummary = (candidate: unknown): BrowserSkillHealthSummary | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const summary = candidate as Partial<BrowserSkillHealthSummary>;
  return createDefaultBrowserSkillHealthSummary(summary);
};

const normalizeBrowserSkillHealthCheckContext = (candidate: unknown): BrowserSkillHealthCheckContext | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const context = candidate as Partial<BrowserSkillHealthCheckContext>;
  if (
    typeof context.skillId !== 'string' ||
    context.skillId.trim().length === 0 ||
    !isBrowserSkillHealthCheckMode(context.checkMode) ||
    typeof context.reportId !== 'string' ||
    context.reportId.trim().length === 0 ||
    typeof context.trialIndex !== 'number' ||
    !Number.isFinite(context.trialIndex)
  ) {
    return null;
  }

  return {
    skillId: context.skillId,
    checkMode: context.checkMode,
    reportId: context.reportId,
    trialIndex: Math.max(1, Math.floor(context.trialIndex)),
    stoppedAtApproval: Boolean(context.stoppedAtApproval),
  };
};

const normalizeBrowserSkillPackage = (
  candidate: unknown,
  fallback: Partial<Pick<BrowserSkillPackage, 'assistantId' | 'workspaceId'>> = {},
): BrowserSkillPackage | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const skill = candidate as Partial<BrowserSkillPackage>;
  const assistantId = typeof skill.assistantId === 'string' ? skill.assistantId : fallback.assistantId;
  const workspaceId = typeof skill.workspaceId === 'string' ? skill.workspaceId : fallback.workspaceId ?? null;
  const template = normalizeBrowserSkillTemplate(skill.template);
  if (
    typeof skill.id !== 'string' ||
    skill.id.trim().length === 0 ||
    typeof assistantId !== 'string' ||
    typeof skill.createdAt !== 'string' ||
    typeof skill.updatedAt !== 'string' ||
    !isBrowserSkillKind(skill.skillKind) ||
    !template
  ) {
    return null;
  }

  const parameterSchema = Array.isArray(skill.parameterSchema)
    ? skill.parameterSchema
        .map((parameter) => {
          if (!parameter || typeof parameter !== 'object') {
            return null;
          }
          const candidateParameter = parameter as Partial<BrowserSkillParameter>;
          if (
            typeof candidateParameter.name !== 'string' ||
            candidateParameter.name.trim().length === 0 ||
            !['string', 'number', 'domain'].includes(String(candidateParameter.kind || ''))
          ) {
            return null;
          }

          return {
            name: candidateParameter.name,
            kind: candidateParameter.kind as BrowserSkillParameter['kind'],
            required: Boolean(candidateParameter.required),
            description:
              typeof candidateParameter.description === 'string' ? candidateParameter.description : candidateParameter.name,
            sourceExtractionMethod:
              typeof candidateParameter.sourceExtractionMethod === 'string'
                ? candidateParameter.sourceExtractionMethod
                : 'runtime-field',
            normalizationRule:
              typeof candidateParameter.normalizationRule === 'string' ? candidateParameter.normalizationRule : null,
            exampleValue:
              typeof candidateParameter.exampleValue === 'string' || typeof candidateParameter.exampleValue === 'number'
                ? candidateParameter.exampleValue
                : null,
          } satisfies BrowserSkillParameter;
        })
        .filter((parameter): parameter is BrowserSkillParameter => Boolean(parameter))
    : [];

  const sourceRuns = Array.isArray(skill.sourceRuns)
    ? skill.sourceRuns
        .map((sourceRun) => {
          if (!sourceRun || typeof sourceRun !== 'object') {
            return null;
          }
          const candidateSourceRun = sourceRun as Partial<BrowserSkillSourceRunLink>;
          if (
            typeof candidateSourceRun.runId !== 'string' ||
            candidateSourceRun.runId.trim().length === 0 ||
            !candidateSourceRun.outcomeStatus
          ) {
            return null;
          }

          return {
            runId: candidateSourceRun.runId,
            evidenceBundlePath:
              typeof candidateSourceRun.evidenceBundlePath === 'string' ? candidateSourceRun.evidenceBundlePath : null,
            outcomeStatus: candidateSourceRun.outcomeStatus,
            verifierIds: Array.isArray(candidateSourceRun.verifierIds)
              ? candidateSourceRun.verifierIds.map((item) => String(item)).filter(Boolean)
              : [],
          } satisfies BrowserSkillSourceRunLink;
        })
        .filter((sourceRun): sourceRun is BrowserSkillSourceRunLink => Boolean(sourceRun))
    : [];

  return {
    id: skill.id,
    schemaVersion: 'v1',
    assistantId,
    workspaceId,
    createdAt: skill.createdAt,
    updatedAt: skill.updatedAt,
    status:
      skill.status === 'draft' || skill.status === 'ready' || skill.status === 'deprecated' || skill.status === 'failed_validation'
        ? skill.status
        : 'draft',
    sourceRunIds: Array.isArray(skill.sourceRunIds) ? skill.sourceRunIds.map((item) => String(item)).filter(Boolean) : [],
    sourceEvidenceRefs: Array.isArray(skill.sourceEvidenceRefs)
      ? skill.sourceEvidenceRefs.map((item) => String(item)).filter(Boolean)
      : [],
    sourceTaskKinds: Array.isArray(skill.sourceTaskKinds) ? skill.sourceTaskKinds.map((item) => String(item)).filter(Boolean) : [],
    sourceSite: isBrowserTaskSourceSite(skill.sourceSite) ? skill.sourceSite : template.sourceSite,
    sourceGoal: isBrowserTaskSourceGoal(skill.sourceGoal) ? skill.sourceGoal : template.sourceGoal,
    name: typeof skill.name === 'string' ? skill.name : skill.id,
    description: typeof skill.description === 'string' ? skill.description : 'Compiled browser skill.',
    skillKind: skill.skillKind,
    supportedDomains: Array.isArray(skill.supportedDomains) ? skill.supportedDomains.map((item) => String(item)).filter(Boolean) : [],
    parameterSchema,
    template,
    contract: normalizeBrowserSkillContract(skill.contract),
    effectSummary: Array.isArray(skill.effectSummary)
      ? skill.effectSummary.filter((item): item is BrowserEffectType => isBrowserEffectType(item))
      : [],
    provenance: skill.provenance && typeof skill.provenance === 'object' ? skill.provenance : {},
    artifactPaths: {
      manifestPath:
        typeof skill.artifactPaths?.manifestPath === 'string'
          ? skill.artifactPaths.manifestPath
          : `.forge/browser-skills/${skill.id}/manifest.json`,
      templatePath:
        typeof skill.artifactPaths?.templatePath === 'string'
          ? skill.artifactPaths.templatePath
          : `.forge/browser-skills/${skill.id}/template.json`,
      contractPath:
        typeof skill.artifactPaths?.contractPath === 'string'
          ? skill.artifactPaths.contractPath
          : `.forge/browser-skills/${skill.id}/contract.json`,
    },
    validation: {
      manifestExists:
        typeof skill.validation?.manifestExists === 'boolean' ? skill.validation.manifestExists : null,
      templateExists:
        typeof skill.validation?.templateExists === 'boolean' ? skill.validation.templateExists : null,
      contractExists:
        typeof skill.validation?.contractExists === 'boolean' ? skill.validation.contractExists : null,
      verifiedAt:
        typeof skill.validation?.verifiedAt === 'string' ? skill.validation.verifiedAt : null,
    },
    sourceRuns,
    health: normalizeBrowserSkillHealthSummary(skill.health) ?? createDefaultBrowserSkillHealthSummary(),
  };
};

const normalizeBrowserSkillPackages = (
  candidate: unknown,
  fallback: Partial<Pick<BrowserSkillPackage, 'assistantId' | 'workspaceId'>> = {},
): BrowserSkillPackage[] => {
  const browserSkills = Array.isArray(candidate)
    ? candidate
    : candidate && typeof candidate === 'object' && Array.isArray((candidate as { browserSkills?: unknown[] }).browserSkills)
      ? (candidate as { browserSkills: unknown[] }).browserSkills
      : [];

  return browserSkills
    .map((skill) => normalizeBrowserSkillPackage(skill, fallback))
    .filter((skill): skill is BrowserSkillPackage => Boolean(skill))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const normalizeBrowserSkillExecutionSummary = (candidate: unknown): BrowserSkillExecutionSummary | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const summary = candidate as Partial<BrowserSkillExecutionSummary>;
  if (summary.mode !== 'compiled_skill' && summary.mode !== 'normal_runtime') {
    return null;
  }

  return {
    mode: summary.mode,
    skillId: typeof summary.skillId === 'string' && summary.skillId.trim().length > 0 ? summary.skillId : null,
    skillName: typeof summary.skillName === 'string' && summary.skillName.trim().length > 0 ? summary.skillName : null,
    sourceSkillVersion: summary.sourceSkillVersion === 'v1' ? 'v1' : null,
    parameterBindings:
      summary.parameterBindings && typeof summary.parameterBindings === 'object'
        ? Object.fromEntries(
            Object.entries(summary.parameterBindings).filter(
              ([, value]) => typeof value === 'string' || typeof value === 'number',
            ),
          )
        : {},
    contractSatisfied: typeof summary.contractSatisfied === 'boolean' ? summary.contractSatisfied : null,
    fallbackReason:
      typeof summary.fallbackReason === 'string' && summary.fallbackReason.trim().length > 0
        ? summary.fallbackReason
        : null,
    sourceRunId:
      typeof summary.sourceRunId === 'string' && summary.sourceRunId.trim().length > 0 ? summary.sourceRunId : null,
    healthStatus: isBrowserSkillHealthStatus(summary.healthStatus) ? summary.healthStatus : null,
    latestHealthReportPath:
      typeof summary.latestHealthReportPath === 'string' && summary.latestHealthReportPath.trim().length > 0
        ? summary.latestHealthReportPath
        : null,
    healthWarning:
      typeof summary.healthWarning === 'string' && summary.healthWarning.trim().length > 0
        ? summary.healthWarning
        : null,
  };
};

const normalizeAssistantProjectData = (
  candidate: unknown,
  assistantId: string,
  workspaceId: string | null,
): AssistantProjectDataState =>
  createAssistantProjectDataState(
    normalizeProjectExamples(candidate, {
      assistantId,
      workspaceId,
    }),
    normalizeProjectDatasets(candidate, {
      assistantId,
      workspaceId,
    }),
    normalizeProjectDatasetExports(candidate, {
      assistantId,
      workspaceId,
    }),
    normalizeProjectSources(candidate, {
      assistantId,
      workspaceId,
    }),
    normalizeProjectTrainingDrafts(candidate, {
      assistantId,
      workspaceId,
    }),
    normalizeProjectAssistantPackages(candidate, {
      assistantId,
      workspaceId,
    }),
    normalizeBrowserSkillPackages(candidate, {
      assistantId,
      workspaceId,
    }),
  );

const upsertAssistantProjectExample = (
  examples: ProjectExampleRecord[],
  example: ProjectExampleRecord,
): ProjectExampleRecord[] => {
  const nextExamples = examples.filter(
    (existing) =>
      existing.id !== example.id &&
      (example.sourceArtifactId === null || existing.sourceArtifactId !== example.sourceArtifactId) &&
      (example.sourceId === null || existing.sourceId !== example.sourceId),
  );

  return [example, ...nextExamples].sort((left, right) => right.promotedAt.localeCompare(left.promotedAt));
};

const upsertAssistantProjectDataset = (
  datasets: ProjectDataset[],
  dataset: ProjectDataset,
): ProjectDataset[] => {
  const nextDatasets = datasets.filter((existing) => existing.id !== dataset.id);
  return [dataset, ...nextDatasets].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const upsertAssistantProjectDatasetExport = (
  datasetExports: ProjectDatasetExport[],
  datasetExport: ProjectDatasetExport,
): ProjectDatasetExport[] => {
  const nextDatasetExports = datasetExports.filter(
    (existing) => existing.id !== datasetExport.id && existing.datasetId !== datasetExport.datasetId,
  );
  return [datasetExport, ...nextDatasetExports].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const upsertAssistantProjectTrainingDraft = (
  trainingDrafts: ProjectTrainingDraft[],
  trainingDraft: ProjectTrainingDraft,
): ProjectTrainingDraft[] => {
  const nextTrainingDrafts = trainingDrafts.filter(
    (existing) => existing.id !== trainingDraft.id && existing.sourceDatasetExportId !== trainingDraft.sourceDatasetExportId,
  );
  return [trainingDraft, ...nextTrainingDrafts].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const upsertAssistantProjectInstalledPackage = (
  installedPackages: ProjectAssistantPackage[],
  installedPackage: ProjectAssistantPackage,
): ProjectAssistantPackage[] => {
  const nextInstalledPackages = installedPackages.filter(
    (existing) => existing.id !== installedPackage.id && existing.assistantId !== installedPackage.assistantId,
  );
  return [installedPackage, ...nextInstalledPackages].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const upsertAssistantProjectBrowserSkill = (
  browserSkills: BrowserSkillPackage[],
  browserSkill: BrowserSkillPackage,
): BrowserSkillPackage[] => {
  const nextBrowserSkills = browserSkills.filter(
    (existing) =>
      existing.id !== browserSkill.id &&
      !browserSkill.sourceRunIds.some((sourceRunId) => existing.sourceRunIds.includes(sourceRunId)),
  );
  return [browserSkill, ...nextBrowserSkills].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const upsertAssistantProjectSource = (
  sources: ProjectSourceRecord[],
  source: ProjectSourceRecord,
): ProjectSourceRecord[] => {
  const nextSources = sources.filter(
    (existing) =>
      existing.id !== source.id &&
      existing.workspaceSourceId !== source.workspaceSourceId &&
      existing.dedupeKey !== source.dedupeKey,
  );

  return [source, ...nextSources].sort((left, right) => right.importedAt.localeCompare(left.importedAt));
};

const upsertProjectDatasetItem = (
  dataset: ProjectDataset,
  item: ProjectDatasetItem,
): ProjectDataset => {
  const nextItems = dataset.items.filter(
    (existing) => existing.id !== item.id && existing.sourceExampleId !== item.sourceExampleId,
  );
  const items = [item, ...nextItems].sort((left, right) => right.addedAt.localeCompare(left.addedAt));
  return {
    ...dataset,
    updatedAt: item.addedAt,
    itemCount: items.length,
    items,
  };
};

const getAssistantDefaultProjectDataset = (assistant: AssistantRecord): ProjectDataset | null =>
  assistant.projectData.datasets.find((dataset) => dataset.kind === DEFAULT_PROJECT_DATASET_KIND) ?? null;

const getAssistantProjectDatasetExport = (
  assistant: AssistantRecord,
  datasetId: string,
): ProjectDatasetExport | null =>
  assistant.projectData.datasetExports.find(
    (datasetExport) =>
      datasetExport.datasetId === datasetId && datasetExport.kind === DEFAULT_PROJECT_DATASET_EXPORT_KIND,
  ) ?? null;

const getAssistantProjectTrainingDraft = (
  assistant: AssistantRecord,
  datasetExportId: string,
): ProjectTrainingDraft | null =>
  assistant.projectData.trainingDrafts.find(
    (trainingDraft) =>
      trainingDraft.sourceDatasetExportId === datasetExportId &&
      trainingDraft.kind === DEFAULT_PROJECT_TRAINING_DRAFT_KIND,
  ) ?? null;

const getAssistantInstalledProjectPackage = (assistant: AssistantRecord): ProjectAssistantPackage | null =>
  assistant.projectData.installedPackages.find(
    (installedPackage) =>
      installedPackage.assistantId === assistant.id && installedPackage.kind === DEFAULT_PROJECT_ASSISTANT_PACKAGE_KIND,
  ) ?? null;

const normalizeRetrievedProjectExampleLink = (candidate: unknown): RetrievedProjectExampleLink | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const link = candidate as Partial<RetrievedProjectExampleLink>;
  if (
    typeof link.exampleId !== 'string' ||
    link.exampleId.trim().length === 0 ||
    typeof link.score !== 'number' ||
    !Number.isFinite(link.score) ||
    typeof link.reason !== 'string'
  ) {
    return null;
  }

  return {
    exampleId: link.exampleId,
    score: Math.max(0, Math.round(link.score * 100) / 100),
    reason: String(link.reason || '').replace(/\s+/g, ' ').trim(),
  };
};

const normalizeRetrievedProjectExampleLinks = (candidate: unknown): RetrievedProjectExampleLink[] =>
  Array.isArray(candidate)
    ? candidate
        .map((item) => normalizeRetrievedProjectExampleLink(item))
        .filter((item): item is RetrievedProjectExampleLink => Boolean(item))
        .sort((left, right) => right.score - left.score || left.exampleId.localeCompare(right.exampleId))
        .slice(0, 3)
    : [];

const buildBrowserTaskCapturedArtifact = (
  input: Pick<
    BrowserOperatorTaskState,
    | 'id'
    | 'assistantId'
    | 'prompt'
      | 'sourceSite'
      | 'selectedResultText'
      | 'selectedResultReason'
      | 'selectedResultTarget'
      | 'lastObservation'
      | 'capturedArtifact'
  >,
  workspaceId: string | null,
  capturedAt = nowIso(),
): BrowserTaskCapturedArtifact | null => {
  if (input.capturedArtifact) {
    return input.capturedArtifact;
  }

  const selectedTitle = cleanBrowserOperatorText(
    String(input.selectedResultText || input.selectedResultTarget?.title || ''),
  );
  const selectionReason = cleanBrowserOperatorText(
    String(input.selectedResultReason || input.selectedResultTarget?.reason || ''),
  );
  const selectedUrl = String(input.lastObservation?.url || '').trim();

  if (!input.sourceSite || !selectedTitle || !selectionReason || !selectedUrl) {
    return null;
  }

  return buildBrowserTaskCapturedArtifactRecord({
    id: `artifact-${input.id}`,
    assistantId: input.assistantId,
    workspaceId,
    runId: input.id,
    prompt: input.prompt,
    sourceSite: input.sourceSite,
    capturedAt,
    selectedTitle,
    selectedUrl,
    pageTitle: String(input.lastObservation?.title || ''),
    selectionReason,
  });
};

const browserTaskResultCandidateKinds: BrowserTaskResultCandidateKind[] = [
  'product',
  'navigation',
  'filter',
  'promo',
  'unknown',
];

const browserTaskProductPageActionKinds: BrowserTaskProductPageActionKind[] = [
  'add_to_cart',
  'buy_now',
  'go_to_cart',
  'checkout',
  'quantity_control',
  'unknown',
];

const browserTaskProductPageActionRegions: BrowserTaskProductPageActionRegion[] = [
  'primary',
  'sticky',
  'modal',
  'related_item',
  'unknown',
];

const browserTaskProductPageActionControlTypes: BrowserTaskProductPageActionControlType[] = [
  'button',
  'input_submit',
  'input_button',
  'anchor',
  'role_button',
  'unknown',
];

const browserTaskProductPageActionSourcePasses: BrowserTaskProductPageActionSourcePass[] = [
  'strict-buybox',
  'fallback-buybox',
];

const browserPurchaseFailureCategories: BrowserPurchaseFailureCategory[] = [
  'action_target_not_found',
  'action_target_not_trusted',
  'no_purchase_control_candidates',
  'found_candidates_but_none_primary',
  'primary_control_missing_kind_mapping',
  'candidate_rejected_no_href_but_button_like',
  'only_related_item_controls_found',
  'purchase_control_found_but_not_visible',
  'purchase_control_found_but_disabled',
  'action_dispatched_no_state_change',
  'variant_or_option_required',
  'live_content_context_failure',
  'post_click_verification_failed',
  'unknown_purchase_action_failure',
];

const browserCommitFailureCategories: BrowserCommitFailureCategory[] = [
  'precondition_failed',
  'policy_blocked',
  'approval_denied',
  'commit_not_allowed',
  'commit_dispatched_no_state_change',
  'postcondition_failed',
  'credential_use_not_allowed',
  'remote_write_target_invalid',
];

const browserSkillHealthComputedStatuses: BrowserSkillHealthComputedStatus[] = [
  'unknown',
  'healthy',
  'flaky',
  'degraded',
  'broken',
];

const browserSkillHealthStatuses: BrowserSkillHealthStatus[] = [
  ...browserSkillHealthComputedStatuses,
  'disabled',
];

const browserSkillHealthCheckModes: BrowserSkillHealthCheckMode[] = [
  'manual',
  'ci',
  'nightly_like',
  'smoke',
];

const browserSkillFailureTriageCategories: BrowserSkillFailureTriageCategory[] = [
  'selector_drift',
  'anchor_drift',
  'layout_or_dom_shift',
  'auth_or_session_variance',
  'anti_bot_or_rate_limit',
  'verifier_gap',
  'infrastructure_error',
  'policy_or_approval_block',
  'fallback_before_dispatch',
  'unknown',
];

const isBrowserTaskResultCandidateKind = (value: unknown): value is BrowserTaskResultCandidateKind =>
  typeof value === 'string' && browserTaskResultCandidateKinds.includes(value as BrowserTaskResultCandidateKind);

const isBrowserTaskProductPageActionKind = (value: unknown): value is BrowserTaskProductPageActionKind =>
  typeof value === 'string' && browserTaskProductPageActionKinds.includes(value as BrowserTaskProductPageActionKind);

const isBrowserTaskProductPageActionRegion = (value: unknown): value is BrowserTaskProductPageActionRegion =>
  typeof value === 'string' && browserTaskProductPageActionRegions.includes(value as BrowserTaskProductPageActionRegion);

const isBrowserTaskProductPageActionControlType = (value: unknown): value is BrowserTaskProductPageActionControlType =>
  typeof value === 'string' && browserTaskProductPageActionControlTypes.includes(value as BrowserTaskProductPageActionControlType);

const isBrowserTaskProductPageActionSourcePass = (value: unknown): value is BrowserTaskProductPageActionSourcePass =>
  typeof value === 'string' && browserTaskProductPageActionSourcePasses.includes(value as BrowserTaskProductPageActionSourcePass);

const isBrowserPurchaseFailureCategory = (value: unknown): value is BrowserPurchaseFailureCategory =>
  typeof value === 'string' && browserPurchaseFailureCategories.includes(value as BrowserPurchaseFailureCategory);

const isBrowserCommitFailureCategory = (value: unknown): value is BrowserCommitFailureCategory =>
  typeof value === 'string' && browserCommitFailureCategories.includes(value as BrowserCommitFailureCategory);

const isBrowserSkillHealthComputedStatus = (value: unknown): value is BrowserSkillHealthComputedStatus =>
  typeof value === 'string' && browserSkillHealthComputedStatuses.includes(value as BrowserSkillHealthComputedStatus);

const isBrowserSkillHealthStatus = (value: unknown): value is BrowserSkillHealthStatus =>
  typeof value === 'string' && browserSkillHealthStatuses.includes(value as BrowserSkillHealthStatus);

const isBrowserSkillHealthCheckMode = (value: unknown): value is BrowserSkillHealthCheckMode =>
  typeof value === 'string' && browserSkillHealthCheckModes.includes(value as BrowserSkillHealthCheckMode);

const isBrowserSkillFailureTriageCategory = (value: unknown): value is BrowserSkillFailureTriageCategory =>
  typeof value === 'string' && browserSkillFailureTriageCategories.includes(value as BrowserSkillFailureTriageCategory);

const isBrowserRunFailureSubcategory = (value: unknown): value is BrowserRunFailureSubcategory =>
  isBrowserPurchaseFailureCategory(value) || isBrowserCommitFailureCategory(value);

const isBrowserCommitState = (value: unknown): value is BrowserCommitState =>
  typeof value === 'string' && browserCommitStates.includes(value as BrowserCommitState);

const isBrowserVerificationState = (value: unknown): value is BrowserVerificationState =>
  typeof value === 'string' && browserVerificationStates.includes(value as BrowserVerificationState);

const isBrowserActionConditionStatus = (
  value: unknown,
): value is BrowserActionPrecondition['status'] =>
  typeof value === 'string' && browserActionConditionStatuses.includes(value as BrowserActionPrecondition['status']);

const isBrowserActionPreconditionKind = (value: unknown): value is BrowserActionPreconditionKind =>
  typeof value === 'string' && browserActionPreconditionKinds.includes(value as BrowserActionPreconditionKind);

const isBrowserActionPostconditionKind = (value: unknown): value is BrowserActionPostconditionKind =>
  typeof value === 'string' && browserActionPostconditionKinds.includes(value as BrowserActionPostconditionKind);

const normalizeBrowserTaskResultCandidate = (candidate: unknown): BrowserTaskResultCandidate | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const item = candidate as Partial<BrowserTaskResultCandidate>;
  if (typeof item.text !== 'string' || item.text.trim().length === 0) {
    return null;
  }

  return {
    text: cleanBrowserOperatorText(item.text),
    href: typeof item.href === 'string' && item.href.trim().length > 0 ? item.href.trim() : null,
    selector: typeof item.selector === 'string' && item.selector.trim().length > 0 ? item.selector.trim() : null,
    ordinal:
      typeof item.ordinal === 'number' && Number.isFinite(item.ordinal)
        ? Math.max(1, Math.floor(item.ordinal))
        : null,
    candidateKind: isBrowserTaskResultCandidateKind(item.candidateKind) ? item.candidateKind : 'unknown',
    priceText: typeof item.priceText === 'string' && item.priceText.trim().length > 0 ? item.priceText.trim() : null,
    contextText:
      typeof item.contextText === 'string' && item.contextText.trim().length > 0
        ? cleanBrowserOperatorText(item.contextText)
        : null,
  };
};

const normalizeBrowserTaskResultCandidates = (candidate: unknown): BrowserTaskResultCandidate[] =>
  Array.isArray(candidate)
    ? candidate
        .map((item) => normalizeBrowserTaskResultCandidate(item))
        .filter((item): item is BrowserTaskResultCandidate => Boolean(item))
        .slice(0, 12)
    : [];

const normalizeBrowserTaskProductPageActionCandidate = (
  candidate: unknown,
): BrowserTaskProductPageActionCandidate | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const item = candidate as Partial<BrowserTaskProductPageActionCandidate>;
  if (typeof item.visibleText !== 'string' || item.visibleText.trim().length === 0) {
    return null;
  }

  return {
    kind: isBrowserTaskProductPageActionKind(item.kind) ? item.kind : 'unknown',
    selector: typeof item.selector === 'string' && item.selector.trim().length > 0 ? item.selector.trim() : null,
    href: typeof item.href === 'string' && item.href.trim().length > 0 ? item.href.trim() : null,
    visibleText: cleanBrowserOperatorText(item.visibleText),
    controlId: typeof item.controlId === 'string' && item.controlId.trim().length > 0 ? item.controlId.trim() : null,
    controlName:
      typeof item.controlName === 'string' && item.controlName.trim().length > 0 ? item.controlName.trim() : null,
    containerHint:
      typeof item.containerHint === 'string' && item.containerHint.trim().length > 0
        ? cleanBrowserOperatorText(item.containerHint)
        : null,
    confidence:
      typeof item.confidence === 'number' && Number.isFinite(item.confidence)
        ? Math.max(0, Math.min(1, Math.round(item.confidence * 100) / 100))
        : 0,
    disabled: Boolean(item.disabled),
    blockedReason:
      typeof item.blockedReason === 'string' && item.blockedReason.trim().length > 0
        ? cleanBrowserOperatorText(item.blockedReason)
        : null,
    buyBoxRegion: isBrowserTaskProductPageActionRegion(item.buyBoxRegion) ? item.buyBoxRegion : 'unknown',
    controlType: isBrowserTaskProductPageActionControlType(item.controlType) ? item.controlType : 'unknown',
    sourcePass: isBrowserTaskProductPageActionSourcePass(item.sourcePass) ? item.sourcePass : 'fallback-buybox',
    buyBoxSignals: Array.isArray(item.buyBoxSignals)
      ? item.buyBoxSignals
          .filter((signal): signal is string => typeof signal === 'string' && signal.trim().length > 0)
          .map((signal) => cleanBrowserOperatorText(signal))
          .slice(0, 8)
      : [],
  };
};

const normalizeBrowserTaskProductPageActionCandidates = (
  candidate: unknown,
): BrowserTaskProductPageActionCandidate[] =>
  Array.isArray(candidate)
    ? candidate
        .map((item) => normalizeBrowserTaskProductPageActionCandidate(item))
        .filter((item): item is BrowserTaskProductPageActionCandidate => Boolean(item))
        .slice(0, 12)
    : [];

const normalizeBrowserTaskPurchaseStateSnapshot = (candidate: unknown): BrowserTaskPurchaseStateSnapshot | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const snapshot = candidate as Partial<BrowserTaskPurchaseStateSnapshot>;
  return {
    cartCount:
      typeof snapshot.cartCount === 'number' && Number.isFinite(snapshot.cartCount)
        ? Math.max(0, Math.floor(snapshot.cartCount))
        : null,
    subtotalToken:
      typeof snapshot.subtotalToken === 'string' && snapshot.subtotalToken.trim().length > 0
        ? snapshot.subtotalToken.trim()
        : null,
    quantityToken:
      typeof snapshot.quantityToken === 'string' && snapshot.quantityToken.trim().length > 0
        ? snapshot.quantityToken.trim()
        : null,
    cartSuccessCues: Array.isArray(snapshot.cartSuccessCues)
      ? snapshot.cartSuccessCues
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => cleanBrowserOperatorText(item))
          .slice(0, 8)
      : [],
    actionKinds: Array.isArray(snapshot.actionKinds)
      ? snapshot.actionKinds.filter((item): item is BrowserTaskProductPageActionKind => isBrowserTaskProductPageActionKind(item))
      : [],
    primaryActionKind: isBrowserTaskProductPageActionKind(snapshot.primaryActionKind) ? snapshot.primaryActionKind : null,
  };
};

const normalizeBrowserTaskSelectedResultTarget = (candidate: unknown): BrowserTaskSelectedResultTarget | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const target = candidate as Partial<BrowserTaskSelectedResultTarget>;
  if (typeof target.title !== 'string' || target.title.trim().length === 0) {
    return null;
  }

  return {
    title: cleanBrowserOperatorText(target.title),
    selector:
      typeof target.selector === 'string' && target.selector.trim().length > 0 ? target.selector.trim() : null,
    href: typeof target.href === 'string' && target.href.trim().length > 0 ? target.href.trim() : null,
    ordinal:
      typeof target.ordinal === 'number' && Number.isFinite(target.ordinal)
        ? Math.max(1, Math.floor(target.ordinal))
        : null,
    candidateKind: isBrowserTaskResultCandidateKind(target.candidateKind) ? target.candidateKind : 'unknown',
    priceText:
      typeof target.priceText === 'string' && target.priceText.trim().length > 0 ? target.priceText.trim() : null,
    reason: typeof target.reason === 'string' && target.reason.trim().length > 0 ? cleanBrowserOperatorText(target.reason) : '',
  };
};

const normalizeBrowserTaskPendingApprovalAction = (
  candidate: unknown,
): BrowserTaskPendingApprovalAction | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const pendingAction = candidate as Partial<BrowserTaskPendingApprovalAction>;
  if (
    typeof pendingAction.actionId !== 'string' ||
    pendingAction.actionId.trim().length === 0 ||
    typeof pendingAction.actionType !== 'string' ||
    typeof pendingAction.stepKey !== 'string' ||
    pendingAction.stepKey.trim().length === 0
  ) {
    return null;
  }

  return {
    messageId:
      typeof pendingAction.messageId === 'string' && pendingAction.messageId.trim().length > 0
        ? pendingAction.messageId.trim()
        : null,
    actionId: pendingAction.actionId.trim(),
    actionType: pendingAction.actionType as ActionType,
    stepKey: pendingAction.stepKey.trim(),
    selector:
      typeof pendingAction.selector === 'string' && pendingAction.selector.trim().length > 0
        ? pendingAction.selector.trim()
        : null,
    url:
      typeof pendingAction.url === 'string' && pendingAction.url.trim().length > 0
        ? pendingAction.url.trim()
        : null,
    approvalReason:
      typeof pendingAction.approvalReason === 'string' && pendingAction.approvalReason.trim().length > 0
        ? cleanBrowserOperatorText(pendingAction.approvalReason)
        : null,
    pendingActionSummary:
      typeof pendingAction.pendingActionSummary === 'string' && pendingAction.pendingActionSummary.trim().length > 0
        ? cleanBrowserOperatorText(pendingAction.pendingActionSummary)
        : null,
    effectType:
      typeof pendingAction.effectType === 'string' &&
      ['ReadOnly', 'RemoteWrite', 'CredentialUse', 'ExternalComm', 'FinancialOrPurchase', 'SessionStateChange', 'DownloadFile', 'UploadFile', 'Unknown'].includes(
        pendingAction.effectType,
      )
        ? (pendingAction.effectType as BrowserTaskPendingApprovalAction['effectType'])
        : null,
    actionSpecSummary:
      typeof pendingAction.actionSpecSummary === 'string' && pendingAction.actionSpecSummary.trim().length > 0
        ? cleanBrowserOperatorText(pendingAction.actionSpecSummary)
        : null,
    resolvedProductAction: normalizeBrowserTaskProductPageActionCandidate(pendingAction.resolvedProductAction),
    validationPassed:
      typeof pendingAction.validationPassed === 'boolean' ? pendingAction.validationPassed : null,
    validationReason:
      typeof pendingAction.validationReason === 'string' && pendingAction.validationReason.trim().length > 0
        ? cleanBrowserOperatorText(pendingAction.validationReason)
        : null,
    validationCategory: isBrowserPurchaseFailureCategory(pendingAction.validationCategory)
      ? pendingAction.validationCategory
      : null,
    purchaseStateBefore: normalizeBrowserTaskPurchaseStateSnapshot(pendingAction.purchaseStateBefore),
  };
};

const buildBrowserTaskPendingApprovalAction = (
  action: RunAction,
  messageId: string | null,
): BrowserTaskPendingApprovalAction | null => {
  const stepKey =
    typeof action.payload?._operatorStepKey === 'string' && action.payload._operatorStepKey.trim().length > 0
      ? action.payload._operatorStepKey.trim()
      : null;
  if (!stepKey) {
    return null;
  }

  return {
    messageId,
    actionId: action.id,
    actionType: action.type,
    stepKey,
    selector:
      typeof action.payload?.selector === 'string' && action.payload.selector.trim().length > 0
        ? action.payload.selector.trim()
        : null,
    url:
      typeof action.payload?.url === 'string' && action.payload.url.trim().length > 0
        ? action.payload.url.trim()
        : null,
    approvalReason:
      typeof action.payload?._operatorApprovalReason === 'string' && action.payload._operatorApprovalReason.trim().length > 0
        ? cleanBrowserOperatorText(action.payload._operatorApprovalReason)
        : null,
    pendingActionSummary:
      typeof action.payload?._operatorPendingActionSummary === 'string' &&
      action.payload._operatorPendingActionSummary.trim().length > 0
        ? cleanBrowserOperatorText(action.payload._operatorPendingActionSummary)
        : null,
    effectType:
      typeof action.payload?._operatorEffectType === 'string' &&
      ['ReadOnly', 'RemoteWrite', 'CredentialUse', 'ExternalComm', 'FinancialOrPurchase', 'SessionStateChange', 'DownloadFile', 'UploadFile', 'Unknown'].includes(
        action.payload._operatorEffectType,
      )
        ? (action.payload._operatorEffectType as BrowserTaskPendingApprovalAction['effectType'])
        : null,
    actionSpecSummary:
      typeof action.payload?._operatorActionSpecSummary === 'string' &&
      action.payload._operatorActionSpecSummary.trim().length > 0
        ? cleanBrowserOperatorText(action.payload._operatorActionSpecSummary)
        : null,
    resolvedProductAction: normalizeBrowserTaskProductPageActionCandidate(action.payload?._operatorResolvedProductAction),
    validationPassed:
      typeof action.payload?._operatorValidationPassed === 'boolean' ? action.payload._operatorValidationPassed : null,
    validationReason:
      typeof action.payload?._operatorValidationReason === 'string' &&
      action.payload._operatorValidationReason.trim().length > 0
        ? cleanBrowserOperatorText(action.payload._operatorValidationReason)
        : null,
    validationCategory: isBrowserPurchaseFailureCategory(action.payload?._operatorValidationCategory)
      ? action.payload._operatorValidationCategory
      : null,
    purchaseStateBefore: normalizeBrowserTaskPurchaseStateSnapshot(action.payload?._operatorPurchaseStateBefore),
  };
};

const clearBrowserOperatorApprovalPayload = (payload: Record<string, any> | null | undefined) => {
  if (!payload || typeof payload !== 'object') {
    return {};
  }

  const nextPayload = { ...payload };
  delete nextPayload._operatorForceApproval;
  delete nextPayload._operatorApprovalReason;
  delete nextPayload._operatorPendingActionSummary;
  return nextPayload;
};

const isCommitManagedBrowserEffect = (effectType: BrowserEffectType) =>
  effectType === 'RemoteWrite' || effectType === 'CredentialUse' || effectType === 'FinancialOrPurchase';

const mapRunStatusToBrowserTaskIROverallStatus = (
  status: BrowserTaskRunStatus,
): BrowserTaskIR['overallStatus'] => {
  switch (status) {
    case 'awaiting_approval':
      return 'awaiting_commit';
    case 'running':
      return 'running';
    case 'blocked':
    case 'cancelled':
      return 'blocked';
    case 'failed':
      return 'failed';
    case 'completed':
      return 'completed';
    default:
      return 'ready';
  }
};

const createBrowserTaskIRStepId = (runId: string, stepKey: string) => `taskir-step-${runId}-${stepKey}`;

const createBrowserTaskIRId = (runId: string) => `taskir-${runId}`;

const getBrowserEffectTypeForStepDefinition = (
  step: BrowserTaskStepDefinition,
  context: Pick<BrowserOperatorTaskState, 'sourceSite'> | { sourceSite: BrowserTaskSourceSite } | null = null,
): BrowserEffectType => {
  if (step.kind === 'prepare-side-effect' && context?.sourceSite === 'shopping') {
    return 'FinancialOrPurchase';
  }

  return classifyBrowserStepEffect({
    ...step,
    status: 'pending',
    attempts: 0,
    startedAt: null,
    completedAt: null,
    verifiedAt: null,
    verificationNote: null,
    updatedAt: nowIso(),
    error: null,
    output: null,
  });
};

const buildBrowserActionSpecSummary = (actionSpec: BrowserActionSpec | null) => {
  if (!actionSpec) {
    return null;
  }

  const target =
    (typeof actionSpec.selector === 'string' && actionSpec.selector.trim().length > 0 && actionSpec.selector.trim()) ||
    (typeof actionSpec.url === 'string' && actionSpec.url.trim().length > 0 && actionSpec.url.trim()) ||
    (typeof actionSpec.fieldName === 'string' && actionSpec.fieldName.trim().length > 0 && actionSpec.fieldName.trim()) ||
    (typeof actionSpec.targetDomain === 'string' && actionSpec.targetDomain.trim().length > 0 && actionSpec.targetDomain.trim()) ||
    'browser target';

  return cleanBrowserOperatorText(`${actionSpec.actionType} -> ${target}`);
};

const withBrowserActionPreconditionStatus = (
  conditions: BrowserActionPrecondition[],
  kind: BrowserActionPreconditionKind,
  status: BrowserActionPrecondition['status'],
  reason: string | null = null,
) =>
  conditions.map((condition) =>
    condition.kind === kind
      ? {
          ...condition,
          status,
          reason,
        }
      : condition,
  );

const withBrowserActionPostconditionStatus = (
  conditions: BrowserActionPostcondition[],
  kind: BrowserActionPostconditionKind,
  status: BrowserActionPostcondition['status'],
  reason: string | null = null,
) =>
  conditions.map((condition) =>
    condition.kind === kind
      ? {
          ...condition,
          status,
          reason,
        }
      : condition,
  );

const buildInitialBrowserActionSpec = (
  task: Pick<BrowserOperatorTaskState, 'targetDomain' | 'sourceSite' | 'selectedResultTarget' | 'selectedResultText'>,
  step: BrowserTaskStepDefinition,
  effectType: BrowserEffectType,
  payload: Record<string, unknown> | null = null,
): BrowserActionSpec | null => {
  const selectorFromPayload =
    typeof payload?.selector === 'string' && payload.selector.trim().length > 0 ? payload.selector.trim() : null;
  const urlFromPayload = typeof payload?.url === 'string' && payload.url.trim().length > 0 ? payload.url.trim() : null;

  switch (step.kind) {
    case 'navigate':
    case 'search-query':
      return {
        actionType: 'browser-go-to-url',
        targetDomain: task.targetDomain,
        selector: null,
        url: urlFromPayload || step.params.url,
        fieldName: null,
        valueSummary: null,
        effectType,
        confidence: 1,
        source: 'compiled-step',
        safeToDryRun: true,
        policyTags: [effectType],
        intendedOutcome: step.successCriteria || step.label,
      };
    case 'extract-results':
    case 'inspect-page':
    case 'verify-result':
    case 'verify-page':
      return {
        actionType: 'browser-read-page',
        targetDomain: task.targetDomain,
        selector: null,
        url: null,
        fieldName: null,
        valueSummary: null,
        effectType,
        confidence: 1,
        source: 'compiled-step',
        safeToDryRun: true,
        policyTags: [effectType],
        intendedOutcome: step.successCriteria || step.label,
      };
    case 'open-result':
      return {
        actionType: 'browser-click',
        targetDomain: task.targetDomain,
        selector:
          step.params.site === 'shopping'
            ? getShoppingResultOpenSelector(task.selectedResultTarget)
            : task.selectedResultText
              ? `text=${task.selectedResultText}`
              : selectorFromPayload,
        url: null,
        fieldName: null,
        valueSummary: null,
        effectType,
        confidence: step.params.site === 'shopping' ? 0.9 : 0.75,
        source: 'runtime-resolved',
        safeToDryRun: false,
        policyTags: [effectType],
        intendedOutcome: step.successCriteria || step.label,
      };
    case 'prepare-side-effect':
      return {
        actionType: step.params.actionType,
        targetDomain: task.targetDomain,
        selector:
          selectorFromPayload ||
          (step.params.actionType === 'browser-click' &&
          typeof step.params.actionPayload?.selector === 'string' &&
          step.params.actionPayload.selector.trim().length > 0
            ? step.params.actionPayload.selector.trim()
            : null),
        url: urlFromPayload,
        fieldName: null,
        valueSummary: null,
        effectType,
        confidence: task.sourceSite === 'shopping' ? null : 0.75,
        source: task.sourceSite === 'shopping' ? 'trusted-pdp-resolver' : 'runtime-resolved',
        safeToDryRun: false,
        policyTags: [effectType, ...(step.requiresApproval ? ['approval_required'] : [])],
        intendedOutcome: step.pendingActionSummary || step.successCriteria || step.label,
      };
    default:
      return null;
  }
};

const buildDefaultBrowserActionPreconditions = (
  step: BrowserTaskStepDefinition,
  effectType: BrowserEffectType,
): BrowserActionPrecondition[] => {
  if (step.kind === 'prepare-side-effect') {
    const conditions: BrowserActionPrecondition[] = [
      {
        kind: 'domain_matches_target',
        label: 'The current page matches the expected target domain.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'page_kind_matches',
        label: 'The current page is the correct page kind for the requested browser action.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'trusted_target_exists',
        label: 'A trusted product-local action target exists for the side effect.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'selector_exists',
        label: 'The proposed action has a concrete browser target.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'selector_enabled',
        label: 'The trusted target appears interactable before commit.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'variants_resolved',
        label: 'Required product variants or options are already resolved.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'policy_allows_commit',
        label: 'The current browser approval policy allows commit.',
        status: 'pending',
        reason: null,
      },
    ];

    if (effectType === 'CredentialUse') {
      conditions.push({
        kind: 'credential_context_allowed',
        label: 'Credential entry is allowed in the current browser context.',
        status: 'pending',
        reason: null,
      });
    }

    return conditions;
  }

  if (isCommitManagedBrowserEffect(effectType)) {
    return [
      {
        kind: effectType === 'CredentialUse' ? 'credential_context_allowed' : 'policy_allows_commit',
        label:
          effectType === 'CredentialUse'
            ? 'Credential entry is allowed in the current browser context.'
            : 'The current browser approval policy allows commit.',
        status: 'pending',
        reason: null,
      },
    ];
  }

  return [];
};

const buildDefaultBrowserActionPostconditions = (
  step: BrowserTaskStepDefinition,
  effectType: BrowserEffectType,
): BrowserActionPostcondition[] => {
  if (step.kind === 'prepare-side-effect') {
    return [
      {
        kind: 'cart_redirect_or_inline_success',
        label: 'The cart flow redirects or shows a verified inline add-to-cart success state.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'cart_state_changed',
        label: 'The shopping cart state changes after the commit.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'verification_step_passed',
        label: 'The follow-up verification step passes.',
        status: 'pending',
        reason: null,
      },
      {
        kind: 'confirmation_surface_visible',
        label: 'A cart confirmation or checkout surface becomes visible.',
        status: 'pending',
        reason: null,
      },
    ];
  }

  if (isCommitManagedBrowserEffect(effectType)) {
    return [
      {
        kind: 'verification_step_passed',
        label: 'The follow-up verification step passes.',
        status: 'pending',
        reason: null,
      },
    ];
  }

  return [];
};

const buildBrowserTaskIRStep = (
  runId: string,
  task: Pick<BrowserOperatorTaskState, 'targetDomain' | 'sourceSite' | 'selectedResultTarget' | 'selectedResultText'>,
  step: BrowserTaskStepDefinition,
): BrowserTaskIRStep => {
  const effectType = getBrowserEffectTypeForStepDefinition(step, task);
  const requiresApproval = step.requiresApproval || isCommitManagedBrowserEffect(effectType);
  const actionSpec = buildInitialBrowserActionSpec(task, step, effectType);
  const preconditions = buildDefaultBrowserActionPreconditions(step, effectType);
  const postconditions = buildDefaultBrowserActionPostconditions(step, effectType);

  return {
    id: createBrowserTaskIRStepId(runId, step.key),
    stepKey: step.key,
    title: step.label,
    description: step.description,
    kind: step.kind,
    effectType,
    requiresApproval,
    actionSpec,
    preconditions,
    postconditions,
    commitState: isCommitManagedBrowserEffect(effectType) ? 'pending_commit' : 'not_required',
    verificationState: postconditions.length > 0 ? 'pending' : 'not_applicable',
    failureCategory: null,
    notes: [],
  };
};

const buildBrowserTaskIR = (
  task: Pick<
    BrowserOperatorTaskState,
    'id' | 'assistantId' | 'prompt' | 'normalizedGoal' | 'targetDomain' | 'createdAt' | 'steps' | 'sourceSite' | 'selectedResultTarget' | 'selectedResultText'
  >,
  workspaceId: string | null,
): BrowserTaskIR => ({
  id: createBrowserTaskIRId(task.id),
  schemaVersion: 'v1',
  runId: task.id,
  assistantId: task.assistantId,
  workspaceId,
  createdAt: task.createdAt,
  updatedAt: task.createdAt,
  goal: task.prompt,
  normalizedGoal: task.normalizedGoal,
  targetDomain: task.targetDomain,
  overallStatus: 'ready',
  steps: task.steps.map((step) => buildBrowserTaskIRStep(task.id, task, step)),
  commitTransitions: [],
  provenance: {
    runtime: 'browser-taskir-v0',
    sourceSite: task.sourceSite,
  },
});

const normalizeBrowserActionSpec = (candidate: unknown): BrowserActionSpec | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const spec = candidate as Partial<BrowserActionSpec>;
  if (typeof spec.actionType !== 'string') {
    return null;
  }

  return {
    actionType: spec.actionType as BrowserActionSpec['actionType'],
    targetDomain: typeof spec.targetDomain === 'string' && spec.targetDomain.trim().length > 0 ? spec.targetDomain.trim() : null,
    selector: typeof spec.selector === 'string' && spec.selector.trim().length > 0 ? spec.selector.trim() : null,
    url: typeof spec.url === 'string' && spec.url.trim().length > 0 ? spec.url.trim() : null,
    fieldName: typeof spec.fieldName === 'string' && spec.fieldName.trim().length > 0 ? spec.fieldName.trim() : null,
    valueSummary:
      typeof spec.valueSummary === 'string' && spec.valueSummary.trim().length > 0 ? spec.valueSummary.trim() : null,
    effectType:
      typeof spec.effectType === 'string'
        ? (spec.effectType as BrowserEffectType)
        : 'Unknown',
    confidence: typeof spec.confidence === 'number' && Number.isFinite(spec.confidence) ? spec.confidence : null,
    source:
      spec.source === 'compiled-step' || spec.source === 'runtime-resolved' || spec.source === 'trusted-pdp-resolver'
        ? spec.source
        : 'compiled-step',
    safeToDryRun: Boolean(spec.safeToDryRun),
    policyTags: Array.isArray(spec.policyTags) ? spec.policyTags.map((item) => String(item)).filter(Boolean) : [],
    intendedOutcome:
      typeof spec.intendedOutcome === 'string' && spec.intendedOutcome.trim().length > 0
        ? cleanBrowserOperatorText(spec.intendedOutcome)
        : null,
  };
};

const normalizeBrowserActionPrecondition = (candidate: unknown): BrowserActionPrecondition | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const condition = candidate as Partial<BrowserActionPrecondition>;
  if (!isBrowserActionPreconditionKind(condition.kind)) {
    return null;
  }

  return {
    kind: condition.kind,
    label: typeof condition.label === 'string' && condition.label.trim().length > 0 ? cleanBrowserOperatorText(condition.label) : condition.kind,
    status: isBrowserActionConditionStatus(condition.status) ? condition.status : 'pending',
    reason: typeof condition.reason === 'string' && condition.reason.trim().length > 0 ? cleanBrowserOperatorText(condition.reason) : null,
  };
};

const normalizeBrowserActionPostcondition = (candidate: unknown): BrowserActionPostcondition | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const condition = candidate as Partial<BrowserActionPostcondition>;
  if (!isBrowserActionPostconditionKind(condition.kind)) {
    return null;
  }

  return {
    kind: condition.kind,
    label: typeof condition.label === 'string' && condition.label.trim().length > 0 ? cleanBrowserOperatorText(condition.label) : condition.kind,
    status: isBrowserActionConditionStatus(condition.status) ? condition.status : 'pending',
    reason: typeof condition.reason === 'string' && condition.reason.trim().length > 0 ? cleanBrowserOperatorText(condition.reason) : null,
  };
};

const normalizeBrowserTaskIRCommitTransition = (candidate: unknown): BrowserTaskIRCommitTransition | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const transition = candidate as Partial<BrowserTaskIRCommitTransition>;
  if (
    typeof transition.stepKey !== 'string' ||
    transition.stepKey.trim().length === 0 ||
    !isBrowserCommitState(transition.from) ||
    !isBrowserCommitState(transition.to) ||
    typeof transition.at !== 'string'
  ) {
    return null;
  }

  return {
    stepKey: transition.stepKey.trim(),
    from: transition.from,
    to: transition.to,
    at: transition.at,
    reason: typeof transition.reason === 'string' && transition.reason.trim().length > 0 ? cleanBrowserOperatorText(transition.reason) : null,
  };
};

const normalizeBrowserTaskIR = (candidate: unknown): BrowserTaskIR | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const taskIR = candidate as Partial<BrowserTaskIR>;
  if (
    typeof taskIR.id !== 'string' ||
    typeof taskIR.runId !== 'string' ||
    typeof taskIR.assistantId !== 'string' ||
    typeof taskIR.createdAt !== 'string'
  ) {
    return null;
  }

  return {
    id: taskIR.id,
    schemaVersion: 'v1',
    runId: taskIR.runId,
    assistantId: taskIR.assistantId,
    workspaceId: typeof taskIR.workspaceId === 'string' && taskIR.workspaceId.trim().length > 0 ? taskIR.workspaceId : null,
    createdAt: taskIR.createdAt,
    updatedAt: typeof taskIR.updatedAt === 'string' ? taskIR.updatedAt : taskIR.createdAt,
    goal: typeof taskIR.goal === 'string' ? taskIR.goal : '',
    normalizedGoal: typeof taskIR.normalizedGoal === 'string' ? taskIR.normalizedGoal : '',
    targetDomain: typeof taskIR.targetDomain === 'string' && taskIR.targetDomain.trim().length > 0 ? taskIR.targetDomain : null,
    overallStatus:
      taskIR.overallStatus === 'draft' ||
      taskIR.overallStatus === 'ready' ||
      taskIR.overallStatus === 'awaiting_commit' ||
      taskIR.overallStatus === 'running' ||
      taskIR.overallStatus === 'blocked' ||
      taskIR.overallStatus === 'failed' ||
      taskIR.overallStatus === 'completed'
        ? taskIR.overallStatus
        : 'ready',
    steps: Array.isArray(taskIR.steps)
      ? taskIR.steps
          .map((item) => {
            if (!item || typeof item !== 'object') {
              return null;
            }
            const step = item as Partial<BrowserTaskIRStep>;
            if (
              typeof step.id !== 'string' ||
              typeof step.stepKey !== 'string' ||
              typeof step.title !== 'string' ||
              typeof step.description !== 'string' ||
              !isBrowserTaskStepKind(step.kind)
            ) {
              return null;
            }
            return {
              id: step.id,
              stepKey: step.stepKey,
              title: step.title,
              description: step.description,
              kind: step.kind,
              effectType: typeof step.effectType === 'string' ? (step.effectType as BrowserEffectType) : 'Unknown',
              requiresApproval: Boolean(step.requiresApproval),
              actionSpec: normalizeBrowserActionSpec(step.actionSpec),
              preconditions: Array.isArray(step.preconditions)
                ? step.preconditions
                    .map((condition) => normalizeBrowserActionPrecondition(condition))
                    .filter((condition): condition is BrowserActionPrecondition => Boolean(condition))
                : [],
              postconditions: Array.isArray(step.postconditions)
                ? step.postconditions
                    .map((condition) => normalizeBrowserActionPostcondition(condition))
                    .filter((condition): condition is BrowserActionPostcondition => Boolean(condition))
                : [],
              commitState: isBrowserCommitState(step.commitState) ? step.commitState : 'not_required',
              verificationState: isBrowserVerificationState(step.verificationState) ? step.verificationState : 'not_applicable',
              failureCategory: isBrowserRunFailureSubcategory(step.failureCategory) ? step.failureCategory : null,
              notes: Array.isArray(step.notes) ? step.notes.map((note) => String(note)).filter(Boolean) : [],
            } satisfies BrowserTaskIRStep;
          })
          .filter((item): item is BrowserTaskIRStep => Boolean(item))
      : [],
    commitTransitions: Array.isArray(taskIR.commitTransitions)
      ? taskIR.commitTransitions
          .map((item) => normalizeBrowserTaskIRCommitTransition(item))
          .filter((item): item is BrowserTaskIRCommitTransition => Boolean(item))
      : [],
    provenance: taskIR.provenance && typeof taskIR.provenance === 'object' ? taskIR.provenance : {},
  };
};

const buildBrowserTaskIRSummary = (taskIR: BrowserTaskIR | null): BrowserTaskIRSummary | null =>
  taskIR
    ? {
        schemaVersion: taskIR.schemaVersion,
        overallStatus: taskIR.overallStatus,
        steps: taskIR.steps
          .filter((step) => step.actionSpec || step.effectType !== 'ReadOnly')
          .map((step) => ({
            stepKey: step.stepKey,
            actionType: step.actionSpec?.actionType ?? null,
            effectType: step.effectType,
            commitState: step.commitState,
            verificationState: step.verificationState,
            requiresApproval: step.requiresApproval,
            intendedOutcome: step.actionSpec?.intendedOutcome ?? null,
          })),
      }
    : null;

const collectBrowserTaskIRConditionResults = (
  taskIR: BrowserTaskIR | null,
  type: 'pre' | 'post',
): BrowserTaskIRConditionResult[] =>
  taskIR
    ? taskIR.steps.flatMap((step) =>
        (type === 'pre' ? step.preconditions : step.postconditions).map((condition) => ({
          stepKey: step.stepKey,
          kind: condition.kind,
          status: condition.status,
          reason: condition.reason,
        })),
      )
    : [];

const updateBrowserTaskIRStep = (
  taskIR: BrowserTaskIR | null,
  stepKey: string,
  updater: (step: BrowserTaskIRStep) => BrowserTaskIRStep,
): BrowserTaskIR | null => {
  if (!taskIR) {
    return null;
  }

  let changed = false;
  const steps = taskIR.steps.map((step) => {
    if (step.stepKey !== stepKey) {
      return step;
    }
    changed = true;
    return updater(step);
  });

  return changed
    ? {
        ...taskIR,
        steps,
        updatedAt: nowIso(),
      }
    : taskIR;
};

const transitionBrowserTaskIRCommitState = (
  taskIR: BrowserTaskIR | null,
  stepKey: string,
  nextState: BrowserCommitState,
  reason: string | null = null,
): BrowserTaskIR | null => {
  if (!taskIR) {
    return null;
  }

  const step = taskIR.steps.find((item) => item.stepKey === stepKey) ?? null;
  if (!step || step.commitState === nextState) {
    return taskIR;
  }

  const updatedTaskIR = updateBrowserTaskIRStep(taskIR, stepKey, (currentStep) => ({
    ...currentStep,
    commitState: nextState,
    failureCategory:
      nextState === 'failed' || nextState === 'denied'
        ? currentStep.failureCategory
        : null,
    notes: reason ? [...currentStep.notes, reason] : currentStep.notes,
  }));

  return updatedTaskIR
    ? {
        ...updatedTaskIR,
        commitTransitions: [
          ...updatedTaskIR.commitTransitions,
          {
            stepKey,
            from: step.commitState,
            to: nextState,
            at: nowIso(),
            reason,
          },
        ],
      }
    : taskIR;
};

const setBrowserTaskIROverallStatus = (
  taskIR: BrowserTaskIR | null,
  status: BrowserTaskIR['overallStatus'],
): BrowserTaskIR | null =>
  taskIR
    ? {
        ...taskIR,
        overallStatus: status,
        updatedAt: nowIso(),
      }
    : null;

const applyBrowserTaskIRActionPlan = (
  taskIR: BrowserTaskIR | null,
  plan: BrowserOperatorActionPlan,
): BrowserTaskIR | null => {
  if (!taskIR) {
    return null;
  }

  let nextTaskIR = updateBrowserTaskIRStep(taskIR, plan.stepKey, (step) => ({
    ...step,
    effectType: plan.effectType,
    requiresApproval: step.requiresApproval || Boolean(plan.requiresApproval) || isCommitManagedBrowserEffect(plan.effectType),
    actionSpec: plan.actionSpec ?? step.actionSpec,
    preconditions: plan.preconditions.length > 0 ? plan.preconditions : step.preconditions,
    postconditions: plan.postconditions.length > 0 ? plan.postconditions : step.postconditions,
    verificationState: (plan.postconditions.length > 0 ? 'pending' : step.verificationState) as BrowserVerificationState,
    notes: step.notes,
  }));

  if (!nextTaskIR) {
    return taskIR;
  }

  if (isCommitManagedBrowserEffect(plan.effectType)) {
    nextTaskIR = transitionBrowserTaskIRCommitState(nextTaskIR, plan.stepKey, 'pending_commit');
  }

  return nextTaskIR;
};

const updateBrowserTaskIRPolicyPrecondition = (
  taskIR: BrowserTaskIR | null,
  stepKey: string,
  allowed: boolean,
  reason: string | null = null,
): BrowserTaskIR | null =>
  updateBrowserTaskIRStep(taskIR, stepKey, (step) => ({
    ...step,
    preconditions: withBrowserActionPreconditionStatus(
      step.preconditions,
      step.effectType === 'CredentialUse' ? 'credential_context_allowed' : 'policy_allows_commit',
      allowed ? 'passed' : 'failed',
      reason,
    ),
    failureCategory: allowed ? step.failureCategory : step.effectType === 'CredentialUse' ? 'credential_use_not_allowed' : 'policy_blocked',
    notes: reason ? [...step.notes, reason] : step.notes,
  }));

const normalizeBrowserTaskPageObservation = (candidate: unknown): BrowserTaskPageObservation | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const observation = candidate as Partial<BrowserTaskPageObservation>;
  if (
    typeof observation.title !== 'string' ||
    typeof observation.url !== 'string' ||
    typeof observation.text !== 'string' ||
    typeof observation.capturedAt !== 'string'
  ) {
    return null;
  }

  return {
    title: observation.title,
    url: observation.url,
    text: observation.text,
    capturedAt: observation.capturedAt,
    readyState:
      typeof observation.readyState === 'string' && observation.readyState.trim().length > 0
        ? observation.readyState.trim()
        : null,
    resultCandidates: normalizeBrowserTaskResultCandidates(observation.resultCandidates),
    productPageActionCandidates: normalizeBrowserTaskProductPageActionCandidates(
      (observation as { productPageActionCandidates?: unknown }).productPageActionCandidates,
    ),
  };
};

const normalizeRankedBrowserTaskSelection = (
  candidate: unknown,
): {
  selectedResultText: string;
  selectedResultReason: string;
  selectedResultTarget: BrowserTaskSelectedResultTarget | null;
  candidateCount: number | null;
} | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const selection = candidate as {
    selectedResultText?: unknown;
    selectedResultReason?: unknown;
    selectedResultTarget?: unknown;
    candidateCount?: unknown;
  };

  if (typeof selection.selectedResultText !== 'string' || typeof selection.selectedResultReason !== 'string') {
    return null;
  }

  return {
    selectedResultText: selection.selectedResultText,
    selectedResultReason: selection.selectedResultReason,
    selectedResultTarget: normalizeBrowserTaskSelectedResultTarget(selection.selectedResultTarget),
    candidateCount:
      typeof selection.candidateCount === 'number' && Number.isFinite(selection.candidateCount)
        ? Math.max(0, Math.floor(selection.candidateCount))
        : null,
  };
};

const createBrowserTaskRunStep = (
  definition: BrowserTaskStepDefinition,
  createdAt: string,
  sourceSite: BrowserTaskSourceSite | null,
): BrowserTaskRunStep => ({
  ...definition,
  output: null,
  status: 'pending',
  attempts: 0,
  startedAt: null,
  completedAt: null,
  verifiedAt: null,
  verificationNote: null,
  updatedAt: createdAt,
  error: null,
  effectType: getBrowserEffectTypeForStepDefinition(definition, { sourceSite }),
});

const createBrowserTaskRun = (task: BrowserOperatorTaskState, workspaceId: string | null): BrowserTaskRun => {
  const taskIR = task.taskIR ?? buildBrowserTaskIR(task, workspaceId);
  return {
    id: task.id,
    assistantId: task.assistantId,
    prompt: task.prompt,
    summary: buildBrowserTaskRunSummary(task),
    normalizedGoal: task.normalizedGoal,
    sourceSite: task.sourceSite,
    sourceGoal: task.sourceGoal,
    targetDomain: task.targetDomain,
    query: task.query,
    selectionContext: task.selectionContext,
    constraints: task.constraints,
    assumptions: task.assumptions,
    createdAt: task.createdAt,
    updatedAt: task.createdAt,
    status: 'pending',
    retrievedProjectExamples: task.retrievedProjectExamples,
    retrievedProjectExamplesAt: task.retrievedProjectExamplesAt,
    currentStepKey: task.steps[0]?.key ?? null,
    lastCompletedStepKey: null,
    lastCheckpointAt: task.createdAt,
    currentSubgoal: task.currentSubgoal,
    approvalReason: task.approvalReason,
    pendingActionSummary: task.pendingActionSummary,
    pendingApprovalAction: task.pendingApprovalAction,
    taskIR,
    lastRecoveryNote: task.lastRecoveryNote,
    finalSummary: task.finalSummary,
    previewCommands: task.previewCommands,
    steps: task.steps.map((definition) => createBrowserTaskRunStep(definition, task.createdAt, task.sourceSite)),
    lastError: null,
    lastObservation: task.lastObservation,
    selectedResultText: task.selectedResultText,
    selectedResultReason: task.selectedResultReason,
    selectedResultTarget: task.selectedResultTarget,
    capturedArtifact: task.capturedArtifact,
    fallbackCounts: task.fallbackCounts,
    evidenceBundlePath: null,
    outcomeSummaryPath: null,
    failureAttribution: null,
    outcomeSummary: null,
    verifierResults: [],
    skillExecution: task.skillExecution,
    skillHealthCheckContext: task.skillHealthCheckContext,
    shoppingIntent: task.shoppingIntent,
  };
};

const updateBrowserTaskRunStep = (
  steps: BrowserTaskRunStep[],
  stepKey: string,
  updater: (step: BrowserTaskRunStep) => BrowserTaskRunStep,
) => steps.map((step) => (step.key === stepKey ? updater(step) : step));

const syncBrowserTaskRunContext = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  timestamp: string,
): BrowserTaskRun => {
  const fallbackWorkspaceId = run.taskIR ? run.taskIR.workspaceId : null;
  return {
    ...run,
    prompt: taskState.prompt,
    summary: buildBrowserTaskRunSummary(taskState),
    normalizedGoal: taskState.normalizedGoal,
    sourceSite: taskState.sourceSite,
    sourceGoal: taskState.sourceGoal,
    targetDomain: taskState.targetDomain,
    query: taskState.query,
    selectionContext: taskState.selectionContext,
    constraints: taskState.constraints,
    assumptions: taskState.assumptions,
    updatedAt: timestamp,
    retrievedProjectExamples: taskState.retrievedProjectExamples,
    retrievedProjectExamplesAt: taskState.retrievedProjectExamplesAt,
    lastCheckpointAt: timestamp,
    currentSubgoal: taskState.currentSubgoal,
    approvalReason: taskState.approvalReason,
    pendingActionSummary: taskState.pendingActionSummary,
    pendingApprovalAction: taskState.pendingApprovalAction,
    taskIR: setBrowserTaskIROverallStatus(
      taskState.taskIR ?? run.taskIR ?? buildBrowserTaskIR(taskState, fallbackWorkspaceId),
      mapRunStatusToBrowserTaskIROverallStatus(run.status),
    ),
    lastRecoveryNote: taskState.lastRecoveryNote,
    finalSummary: taskState.finalSummary,
    previewCommands: taskState.previewCommands,
    lastObservation: taskState.lastObservation,
    selectedResultText: taskState.selectedResultText,
    selectedResultReason: taskState.selectedResultReason,
    selectedResultTarget: taskState.selectedResultTarget,
    capturedArtifact: taskState.capturedArtifact,
    fallbackCounts: taskState.fallbackCounts,
    skillExecution: taskState.skillExecution,
    skillHealthCheckContext: taskState.skillHealthCheckContext,
    shoppingIntent: taskState.shoppingIntent,
  };
};

const getNextRunnableBrowserTaskRunStep = (run: BrowserTaskRun) =>
  run.steps.find(
    (step) => step.status === 'pending' || step.status === 'blocked' || step.status === 'awaiting_approval',
  ) ?? null;

const markBrowserTaskRunQueued = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  stepKey: string,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(run, taskState, timestamp);

  return {
    ...nextRun,
    status: 'pending',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, 'ready'),
    currentStepKey: stepKey,
    lastError: null,
    steps: updateBrowserTaskRunStep(nextRun.steps, stepKey, (step) => ({
      ...step,
      status: 'pending',
      completedAt: null,
      verifiedAt: null,
      verificationNote: null,
      updatedAt: timestamp,
      error: null,
    })),
  };
};

const markBrowserTaskRunAwaitingApproval = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  stepKey: string,
  approvalReason: string | null,
  pendingActionSummary: string | null,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(
    run,
    {
      ...taskState,
      approvalReason,
      pendingActionSummary,
    },
    timestamp,
  );

  return {
    ...nextRun,
    status: 'awaiting_approval',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, 'awaiting_commit'),
    currentStepKey: stepKey,
    lastError: null,
    steps: updateBrowserTaskRunStep(nextRun.steps, stepKey, (step) => ({
      ...step,
      status: 'awaiting_approval',
      completedAt: null,
      verifiedAt: null,
      verificationNote: null,
      updatedAt: timestamp,
      error: null,
    })),
  };
};

const markBrowserTaskRunRunning = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  stepKey: string,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(run, taskState, timestamp);

  return {
    ...nextRun,
    status: 'running',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, 'running'),
    currentStepKey: stepKey,
    lastError: null,
    steps: updateBrowserTaskRunStep(nextRun.steps, stepKey, (step) => ({
      ...step,
      status: 'running',
      attempts: step.attempts + 1,
      startedAt: timestamp,
      completedAt: null,
      verifiedAt: null,
      verificationNote: null,
      updatedAt: timestamp,
      error: null,
    })),
  };
};

const markBrowserTaskRunCompleted = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  stepKey: string,
  output: BrowserTaskRunStep['output'] = null,
  verificationNote: string | null = null,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(run, taskState, timestamp);
  const steps = updateBrowserTaskRunStep(nextRun.steps, stepKey, (step) => ({
    ...step,
    status: 'completed',
    completedAt: timestamp,
    verifiedAt: timestamp,
    verificationNote,
    updatedAt: timestamp,
    error: null,
    output,
  }));
  const nextStep = getNextRunnableBrowserTaskRunStep({ ...nextRun, steps });

  return {
    ...nextRun,
    status: nextStep ? 'pending' : 'completed',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, nextStep ? 'ready' : 'completed'),
    currentStepKey: nextStep?.key ?? null,
    lastCompletedStepKey: stepKey,
    lastError: null,
    steps,
  };
};

const markBrowserTaskRunBlocked = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  stepKey: string,
  error: string,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(run, taskState, timestamp);

  return {
    ...nextRun,
    status: 'blocked',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, 'blocked'),
    currentStepKey: stepKey,
    lastError: error,
    steps: updateBrowserTaskRunStep(nextRun.steps, stepKey, (step) => ({
      ...step,
      status: 'blocked',
      verifiedAt: null,
      verificationNote: null,
      updatedAt: timestamp,
      error,
    })),
  };
};

const markBrowserTaskRunFailed = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  stepKey: string,
  error: string,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(run, taskState, timestamp);

  return {
    ...nextRun,
    status: 'failed',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, 'failed'),
    currentStepKey: stepKey,
    lastError: error,
    steps: updateBrowserTaskRunStep(nextRun.steps, stepKey, (step) => ({
      ...step,
      status: 'failed',
      verifiedAt: null,
      verificationNote: null,
      updatedAt: timestamp,
      error,
    })),
  };
};

const markBrowserTaskRunForRetry = (
  run: BrowserTaskRun,
  taskState: BrowserOperatorTaskState,
  currentStepKey: string,
  retryStepKey: string,
  error: string,
): BrowserTaskRun => {
  const timestamp = nowIso();
  const nextRun = syncBrowserTaskRunContext(run, taskState, timestamp);
  let steps = nextRun.steps;

  if (currentStepKey !== retryStepKey) {
    steps = updateBrowserTaskRunStep(steps, currentStepKey, (step) => ({
      ...step,
      status: 'blocked',
      updatedAt: timestamp,
      error,
    }));
  }

  steps = updateBrowserTaskRunStep(steps, retryStepKey, (step) => ({
    ...step,
    status: 'pending',
    completedAt: null,
    verifiedAt: null,
    verificationNote: null,
    updatedAt: timestamp,
    error: null,
  }));

  return {
    ...nextRun,
    status: 'pending',
    taskIR: setBrowserTaskIROverallStatus(nextRun.taskIR, 'ready'),
    currentStepKey: retryStepKey,
    lastError: error,
    steps,
  };
};

const markBrowserTaskRunCancelled = (run: BrowserTaskRun): BrowserTaskRun => {
  const timestamp = nowIso();
  return {
    ...run,
    status: 'cancelled',
    taskIR: setBrowserTaskIROverallStatus(run.taskIR, 'blocked'),
    currentStepKey: null,
    updatedAt: timestamp,
    lastCheckpointAt: timestamp,
    lastError: run.lastError,
  };
};

const buildBrowserOperatorTaskStateFromRun = (run: BrowserTaskRun): BrowserOperatorTaskState => {
  return {
    id: run.id,
    assistantId: run.assistantId,
    prompt: run.prompt,
    summary: run.summary,
    normalizedGoal: run.normalizedGoal,
    sourceSite: run.sourceSite,
    sourceGoal: run.sourceGoal,
    targetDomain: run.targetDomain,
    query: run.query,
    selectionContext: run.selectionContext,
    constraints: run.constraints,
    assumptions: run.assumptions,
    createdAt: run.createdAt,
    retrievedProjectExamples: run.retrievedProjectExamples,
    retrievedProjectExamplesAt: run.retrievedProjectExamplesAt,
    steps: run.steps.map((step) => toBrowserTaskStepDefinition(step)),
    previewCommands: run.previewCommands,
    currentSubgoal: run.currentSubgoal,
    approvalReason: run.approvalReason,
    pendingActionSummary: run.pendingActionSummary,
    pendingApprovalAction: run.pendingApprovalAction,
    taskIR: run.taskIR,
    lastRecoveryNote: run.lastRecoveryNote,
    finalSummary: run.finalSummary,
    lastObservation: run.lastObservation,
    selectedResultText: run.selectedResultText,
    selectedResultReason: run.selectedResultReason,
    selectedResultTarget: run.selectedResultTarget,
    capturedArtifact: run.capturedArtifact,
    fallbackCounts: run.fallbackCounts,
    skillExecution: run.skillExecution,
    skillHealthCheckContext: run.skillHealthCheckContext,
    shoppingIntent: run.shoppingIntent,
  };
};

const canResumeBrowserTaskRun = (run: BrowserTaskRun) => {
  if (run.status === 'completed' || run.status === 'cancelled' || run.status === 'running') {
    return false;
  }

  const nextStep = getNextRunnableBrowserTaskRunStep(run);
  if (!nextStep) {
    return false;
  }

  if (nextStep.kind === 'open-result') {
    if (nextStep.params.site === 'shopping' ? !isSafeShoppingResultTarget(run.selectedResultTarget) : !run.selectedResultText) {
      return false;
    }
  }

  if (
    (nextStep.kind === 'verify-page' ||
      nextStep.kind === 'verify-result' ||
      nextStep.kind === 'prepare-side-effect') &&
    !run.selectedResultText
  ) {
    return false;
  }

  if (nextStep.kind === 'select-result') {
    const rankedSelection = normalizeRankedBrowserTaskSelection(
      run.steps.find((step) => step.kind === 'rank-results' && step.status === 'completed')?.output,
    );
    if (!rankedSelection) {
      return false;
    }
  }

  if (nextStep.kind === 'capture-structured-output' && (!run.selectedResultText || !run.lastObservation?.url)) {
    return false;
  }

  if (nextStep.kind === 'compare-options') {
    const extractedOptions = run.steps.find((step) => step.kind === 'extract-info' && step.status === 'completed')?.output;
    if (!Array.isArray((extractedOptions as { items?: unknown[] } | null)?.items)) {
      return false;
    }
  }

  return true;
};

const normalizeBrowserTaskRunStepOutput = (
  kind: BrowserTaskStepKind,
  candidate: unknown,
): BrowserTaskRunStep['output'] => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  if (kind === 'rank-results') {
    return normalizeRankedBrowserTaskSelection(candidate);
  }

  if (kind === 'select-result') {
    const rankedSelection = normalizeRankedBrowserTaskSelection(candidate);
    return rankedSelection
      ? {
          selectedResultText: rankedSelection.selectedResultText,
          selectedResultReason: rankedSelection.selectedResultReason,
          selectedResultTarget: rankedSelection.selectedResultTarget,
        }
      : null;
  }

  if (kind === 'open-result') {
    return typeof (candidate as { selectedResultText?: unknown }).selectedResultText === 'string'
      ? {
          selectedResultText: (candidate as { selectedResultText: string }).selectedResultText,
          selectedResultTarget: normalizeBrowserTaskSelectedResultTarget(
            (candidate as { selectedResultTarget?: unknown }).selectedResultTarget,
          ),
        }
      : null;
  }

  if (kind === 'capture-structured-output') {
    return normalizeBrowserTaskCapturedArtifact(candidate);
  }

  return candidate as BrowserTaskRunStep['output'];
};

const applyLegacyBrowserTaskRunHeuristics = (
  steps: BrowserTaskRunStep[],
  shouldApplyOpenBestHeuristics: boolean,
  candidate: Partial<BrowserTaskRun>,
  status: Exclude<BrowserTaskRunStatus, 'running'>,
  updatedAt: string,
) => {
  if (!shouldApplyOpenBestHeuristics) {
    return steps;
  }

  const nextSteps = [...steps];
  const markCompleted = (stepKey: string) => {
    const index = nextSteps.findIndex((step) => step.key === stepKey);
    if (index === -1) {
      return;
    }
    nextSteps[index] = {
      ...nextSteps[index],
      status: 'completed',
      completedAt: nextSteps[index].completedAt ?? updatedAt,
      updatedAt,
      error: null,
    };
  };

  const markPendingOrBlocked = (stepKey: string) => {
    const index = nextSteps.findIndex((step) => step.key === stepKey);
    if (index === -1) {
      return;
    }
    nextSteps[index] = {
      ...nextSteps[index],
      status: status === 'blocked' ? 'blocked' : 'pending',
      updatedAt,
      error: status === 'blocked' ? nextSteps[index].error || 'Interrupted before completion.' : null,
    };
  };

  if (typeof candidate.selectedResultText === 'string' && candidate.selectedResultText.trim().length > 0) {
    markCompleted('extract-results');
    markCompleted('rank-results');
    markCompleted('select-result');
    return nextSteps;
  }

  const observationText =
    candidate.lastObservation &&
    typeof candidate.lastObservation === 'object' &&
    typeof candidate.lastObservation.text === 'string'
      ? candidate.lastObservation.text
      : '';

  if (observationText.trim().length > 0) {
    markCompleted('extract-results');
    markPendingOrBlocked('rank-results');
  }

  return nextSteps;
};

const normalizeBrowserTaskRun = (candidate: unknown): BrowserTaskRun | null => {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const run = candidate as Partial<BrowserTaskRun>;
  if (
    typeof run.id !== 'string' ||
    typeof run.assistantId !== 'string' ||
    typeof run.prompt !== 'string' ||
    typeof run.query !== 'string' ||
    typeof run.selectionContext !== 'string' ||
    typeof run.createdAt !== 'string'
  ) {
    return null;
  }

  const legacyKind = isLegacyBrowserTaskKind((run as { kind?: unknown }).kind) ? (run as { kind: LegacyBrowserTaskKind }).kind : null;
  const sourceMetadata =
    isBrowserTaskSourceSite(run.sourceSite) && isBrowserTaskSourceGoal(run.sourceGoal)
      ? { sourceSite: run.sourceSite, sourceGoal: run.sourceGoal }
      : legacyKind
        ? getLegacyBrowserTaskSource(legacyKind)
        : null;

  if (!sourceMetadata) {
    return null;
  }

  const compilation = buildPersistedBrowserTaskCompilation(
    sourceMetadata.sourceSite,
    sourceMetadata.sourceGoal,
    run.query,
    run.selectionContext,
    typeof (run as { targetDomain?: unknown }).targetDomain === 'string'
      ? (run as { targetDomain: string }).targetDomain
      : null,
  );
  if (!compilation) {
    return null;
  }

  const createdAt = typeof run.createdAt === 'string' ? run.createdAt : nowIso();
  const updatedAt = typeof run.updatedAt === 'string' ? run.updatedAt : createdAt;
  const normalizedLastObservation = normalizeBrowserTaskPageObservation(run.lastObservation);
  const normalizedSelectedResultText = typeof run.selectedResultText === 'string' ? run.selectedResultText : null;
  const normalizedSelectedResultReason = typeof run.selectedResultReason === 'string' ? run.selectedResultReason : null;
  const normalizedSelectedResultTarget = normalizeBrowserTaskSelectedResultTarget(
    (run as { selectedResultTarget?: unknown }).selectedResultTarget,
  );
  const normalizedTaskIR = normalizeBrowserTaskIR((run as { taskIR?: unknown }).taskIR);
  const normalizedRetrievedProjectExamples = normalizeRetrievedProjectExampleLinks(
    (run as { retrievedProjectExamples?: unknown }).retrievedProjectExamples,
  );
  const normalizedRetrievedProjectExamplesAt =
    typeof (run as { retrievedProjectExamplesAt?: unknown }).retrievedProjectExamplesAt === 'string'
      ? (run as { retrievedProjectExamplesAt: string }).retrievedProjectExamplesAt
      : null;
  const stepsByKey = new Map(
    Array.isArray(run.steps)
      ? run.steps.map((step) => [
          normalizeLegacyBrowserTaskStepKey(String(step?.key || '')),
          step as Partial<BrowserTaskRunStep>,
        ])
      : [],
  );

  let steps: BrowserTaskRunStep[] = compilation.steps.map((definition) => {
    const stepCandidate = stepsByKey.get(definition.key);
    const stepStatus = isBrowserTaskRunStepStatus(stepCandidate?.status) ? stepCandidate.status : 'pending';
    const normalizedStatus = stepStatus === 'running' ? 'blocked' : stepStatus;
    const timestamp = typeof stepCandidate?.updatedAt === 'string' ? stepCandidate.updatedAt : updatedAt;

    return {
      ...definition,
      status: normalizedStatus,
      attempts:
        typeof stepCandidate?.attempts === 'number' && Number.isFinite(stepCandidate.attempts)
          ? Math.max(0, Math.floor(stepCandidate.attempts))
          : 0,
      startedAt: typeof stepCandidate?.startedAt === 'string' ? stepCandidate.startedAt : null,
      completedAt: typeof stepCandidate?.completedAt === 'string' ? stepCandidate.completedAt : null,
      verifiedAt: typeof (stepCandidate as { verifiedAt?: unknown })?.verifiedAt === 'string'
        ? String((stepCandidate as { verifiedAt?: unknown }).verifiedAt)
        : null,
      verificationNote:
        typeof (stepCandidate as { verificationNote?: unknown })?.verificationNote === 'string'
          ? String((stepCandidate as { verificationNote?: unknown }).verificationNote)
          : null,
      updatedAt: timestamp,
      error:
        normalizedStatus === 'blocked' && typeof stepCandidate?.error !== 'string'
          ? 'Interrupted before completion.'
          : typeof stepCandidate?.error === 'string'
            ? stepCandidate.error
            : null,
      output: normalizeBrowserTaskRunStepOutput(definition.kind, stepCandidate?.output),
      effectType:
        typeof (stepCandidate as { effectType?: unknown })?.effectType === 'string'
          ? ((stepCandidate as { effectType: BrowserEffectType }).effectType as BrowserEffectType)
          : getBrowserEffectTypeForStepDefinition(definition, sourceMetadata),
    } satisfies BrowserTaskRunStep;
  });

  let status = isBrowserTaskRunStatus(run.status) ? run.status : 'pending';
  if (status === 'running') {
    status = 'blocked';
  }

  const shouldApplyOpenBestHeuristics =
    sourceMetadata.sourceSite === 'youtube' && sourceMetadata.sourceGoal === 'open_best_result';
  steps = applyLegacyBrowserTaskRunHeuristics(steps, shouldApplyOpenBestHeuristics, run, status, updatedAt);

  let capturedArtifact = normalizeBrowserTaskCapturedArtifact((run as { capturedArtifact?: unknown }).capturedArtifact, {
    assistantId: run.assistantId,
    workspaceId: null,
  });
  if (!capturedArtifact && shouldApplyOpenBestHeuristics && status === 'completed') {
    capturedArtifact = buildBrowserTaskCapturedArtifact(
      {
        id: run.id,
        assistantId: run.assistantId,
        prompt: run.prompt,
        sourceSite: sourceMetadata.sourceSite,
        selectedResultText: normalizedSelectedResultText,
        selectedResultReason: normalizedSelectedResultReason,
        selectedResultTarget: normalizedSelectedResultTarget,
        lastObservation: normalizedLastObservation,
        capturedArtifact: null,
      },
      null,
      normalizedLastObservation?.capturedAt ?? updatedAt,
    );
  }

  if (capturedArtifact) {
    steps = updateBrowserTaskRunStep(steps, 'capture-structured-output', (step) => ({
      ...step,
      status: 'completed',
      completedAt: step.completedAt ?? capturedArtifact!.capturedAt,
      updatedAt: capturedArtifact!.capturedAt,
      error: null,
      output: capturedArtifact,
    }));
  } else if (shouldApplyOpenBestHeuristics && status === 'completed') {
    steps = updateBrowserTaskRunStep(steps, 'capture-structured-output', (step) => ({
      ...step,
      status: 'cancelled',
      updatedAt,
      error: null,
      output: null,
    }));
  }

  const nextStep = steps.find((step) => step.status === 'blocked' || step.status === 'pending') ?? null;
  const awaitingApprovalStep = steps.find((step) => step.status === 'awaiting_approval') ?? null;
  const nextRunnableStep = awaitingApprovalStep ?? nextStep;
  if (status !== 'completed' && status !== 'failed' && status !== 'cancelled') {
    status = awaitingApprovalStep
      ? 'awaiting_approval'
      : nextStep?.status === 'blocked'
        ? 'blocked'
        : nextStep
          ? 'pending'
          : 'completed';
  }

  const normalizedCurrentStepKey =
    typeof run.currentStepKey === 'string' ? normalizeLegacyBrowserTaskStepKey(run.currentStepKey) : null;
  const currentStepKey =
    normalizedCurrentStepKey && steps.some((step) => step.key === normalizedCurrentStepKey)
      ? normalizedCurrentStepKey
      : nextRunnableStep?.key ?? null;
  const normalizedLastCompletedStepKey =
    typeof run.lastCompletedStepKey === 'string' ? normalizeLegacyBrowserTaskStepKey(run.lastCompletedStepKey) : null;
  const lastCompletedStepKey =
    normalizedLastCompletedStepKey && steps.some((step) => step.key === normalizedLastCompletedStepKey)
      ? normalizedLastCompletedStepKey
      : [...steps].reverse().find((step) => step.status === 'completed')?.key ?? null;

  const normalizedRun: BrowserTaskRun = {
    id: run.id,
    assistantId: run.assistantId,
    prompt: run.prompt,
    summary:
      typeof run.summary === 'string' && run.summary.trim().length > 0
        ? run.summary
        : compilation.summary,
    normalizedGoal:
      typeof (run as { normalizedGoal?: unknown }).normalizedGoal === 'string' &&
      String((run as { normalizedGoal?: unknown }).normalizedGoal).trim().length > 0
        ? String((run as { normalizedGoal?: unknown }).normalizedGoal)
        : compilation.normalizedGoal,
    sourceSite: sourceMetadata.sourceSite,
    sourceGoal: sourceMetadata.sourceGoal,
    targetDomain:
      typeof (run as { targetDomain?: unknown }).targetDomain === 'string' &&
      String((run as { targetDomain?: unknown }).targetDomain).trim().length > 0
        ? String((run as { targetDomain?: unknown }).targetDomain)
        : compilation.targetDomain,
    query: run.query,
    selectionContext: run.selectionContext,
    constraints:
      Array.isArray((run as { constraints?: unknown[] }).constraints)
        ? (run as { constraints: unknown[] }).constraints.map((item) => String(item)).filter(Boolean)
        : compilation.constraints,
    assumptions:
      Array.isArray((run as { assumptions?: unknown[] }).assumptions)
        ? (run as { assumptions: unknown[] }).assumptions.map((item) => String(item)).filter(Boolean)
        : compilation.assumptions,
    createdAt,
    updatedAt,
    status,
    retrievedProjectExamples: normalizedRetrievedProjectExamples,
    retrievedProjectExamplesAt: normalizedRetrievedProjectExamplesAt,
    currentStepKey,
    lastCompletedStepKey,
    lastCheckpointAt: typeof run.lastCheckpointAt === 'string' ? run.lastCheckpointAt : updatedAt,
    currentSubgoal:
      typeof (run as { currentSubgoal?: unknown }).currentSubgoal === 'string'
          ? String((run as { currentSubgoal?: unknown }).currentSubgoal)
        : currentStepKey
          ? steps.find((step) => step.key === currentStepKey)?.label ?? null
          : null,
    approvalReason:
      typeof (run as { approvalReason?: unknown }).approvalReason === 'string'
        ? String((run as { approvalReason?: unknown }).approvalReason)
        : null,
    pendingActionSummary:
      typeof (run as { pendingActionSummary?: unknown }).pendingActionSummary === 'string'
        ? String((run as { pendingActionSummary?: unknown }).pendingActionSummary)
        : null,
    pendingApprovalAction: normalizeBrowserTaskPendingApprovalAction(
      (run as { pendingApprovalAction?: unknown }).pendingApprovalAction,
    ),
    lastRecoveryNote:
      typeof (run as { lastRecoveryNote?: unknown }).lastRecoveryNote === 'string'
        ? String((run as { lastRecoveryNote?: unknown }).lastRecoveryNote)
        : null,
    finalSummary:
      typeof (run as { finalSummary?: unknown }).finalSummary === 'string'
        ? String((run as { finalSummary?: unknown }).finalSummary)
        : null,
    previewCommands: Array.isArray(run.previewCommands) ? run.previewCommands.map((item) => String(item)) : [],
    steps,
    lastError: typeof run.lastError === 'string' ? run.lastError : null,
    lastObservation: normalizedLastObservation,
    selectedResultText: normalizedSelectedResultText,
    selectedResultReason: normalizedSelectedResultReason,
    selectedResultTarget: normalizedSelectedResultTarget,
    capturedArtifact,
    fallbackCounts:
      run.fallbackCounts && typeof run.fallbackCounts === 'object'
        ? Object.fromEntries(
            Object.entries(run.fallbackCounts).map(([key, value]) => [key, Number.isFinite(Number(value)) ? Number(value) : 0]),
          )
        : {},
    evidenceBundlePath: typeof (run as any).evidenceBundlePath === 'string' ? (run as any).evidenceBundlePath : null,
    outcomeSummaryPath: typeof (run as any).outcomeSummaryPath === 'string' ? (run as any).outcomeSummaryPath : null,
    failureAttribution:
      typeof (run as any).failureAttribution === 'object' && (run as any).failureAttribution !== null
        ? {
            ...(run as any).failureAttribution,
            subcategory: isBrowserRunFailureSubcategory((run as any).failureAttribution?.subcategory)
              ? (run as any).failureAttribution.subcategory
              : null,
            evidenceRefs: Array.isArray((run as any).failureAttribution?.evidenceRefs)
              ? (run as any).failureAttribution.evidenceRefs.map((item: unknown) => String(item))
              : [],
          }
        : null,
    outcomeSummary: typeof (run as any).outcomeSummary === 'object' && (run as any).outcomeSummary !== null ? (run as any).outcomeSummary : null,
    verifierResults: Array.isArray((run as any).verifierResults) ? (run as any).verifierResults : [],
    taskIR: normalizedTaskIR,
    skillExecution: normalizeBrowserSkillExecutionSummary((run as { skillExecution?: unknown }).skillExecution),
    skillHealthCheckContext: normalizeBrowserSkillHealthCheckContext(
      (run as { skillHealthCheckContext?: unknown }).skillHealthCheckContext,
    ),
    shoppingIntent: normalizeShoppingTaskIntent((run as { shoppingIntent?: unknown }).shoppingIntent),
  };

  return {
    ...normalizedRun,
    taskIR:
      normalizedTaskIR ??
      setBrowserTaskIROverallStatus(buildBrowserTaskIR(buildBrowserOperatorTaskStateFromRun(normalizedRun), null), mapRunStatusToBrowserTaskIROverallStatus(status)),
  };
};

const normalizeBrowserTaskRuns = (candidate: unknown): Record<string, BrowserTaskRun> => {
  if (!candidate || typeof candidate !== 'object') {
    return {};
  }

  return Object.values(candidate as Record<string, unknown>).reduce<Record<string, BrowserTaskRun>>((acc, value) => {
    const normalizedRun = normalizeBrowserTaskRun(value);
    if (normalizedRun) {
      acc[normalizedRun.id] = normalizedRun;
    }
    return acc;
  }, {});
};

const cleanBrowserOperatorText = (value: string) => String(value || '').replace(/\s+/g, ' ').trim();

const quoteBrowserOperatorLabel = (value: string, maxLength = 72) => {
  const normalized = cleanBrowserOperatorText(value);
  if (!normalized) {
    return '"this task"';
  }
  const clipped =
    normalized.length > maxLength ? `${normalized.slice(0, Math.max(0, maxLength - 3)).trim()}...` : normalized;
  return `"${clipped}"`;
};

const getDefaultDomainForSourceSite = (sourceSite: BrowserTaskSourceSite | null): string | null =>
  sourceSite === 'youtube'
    ? 'youtube.com'
    : sourceSite === 'google'
      ? 'google.com'
      : sourceSite === 'shopping'
        ? 'amazon.com'
        : null;

const uniqueStrings = (values: Array<string | null | undefined>) =>
  [...new Set(values.map((value) => (typeof value === 'string' ? value.trim() : '')).filter(Boolean))];

const getBrowserRunTaskIRStep = (run: Pick<BrowserTaskRun, 'taskIR'>, stepKey: string) =>
  run.taskIR?.steps.find((step) => step.stepKey === stepKey) ?? null;

const getRunVerifierIdsByStatus = (
  run: Pick<BrowserTaskRun, 'verifierResults'>,
  status: 'passed' | 'failed' | 'unknown' | 'skipped',
) => run.verifierResults.filter((verifier) => verifier.status === status).map((verifier) => verifier.id);

const extractShoppingPriceCeilingUsd = (
  shoppingIntent: ShoppingTaskIntent | undefined,
  steps: BrowserTaskStepDefinition[] = [],
): number | null => {
  const compareStep = steps.find((step) => step.kind === 'compare-options');
  const compareStepPrice = Number((compareStep?.params as { priceCeilingUsd?: unknown } | undefined)?.priceCeilingUsd);
  if (Number.isFinite(compareStepPrice) && compareStepPrice > 0) {
    return compareStepPrice;
  }

  if (!shoppingIntent) {
    return null;
  }

  for (const constraint of shoppingIntent.hardConstraints) {
    if (
      typeof constraint.normalizedValue === 'number' &&
      Number.isFinite(constraint.normalizedValue) &&
      /price|budget|cost|under|max/i.test(`${constraint.kind} ${constraint.sourceText}`)
    ) {
      return constraint.normalizedValue;
    }
  }

  return null;
};

const browserSkillPlaceholder = (field: BrowserSkillTemplateParameterBindingField) => `{{${field}}}`;

const replaceSkillValueWithPlaceholder = (
  value: unknown,
  exactMatch: string | number,
  placeholder: string,
): unknown => {
  if (typeof value === 'string') {
    const normalizedExact = String(exactMatch);
    if (!normalizedExact) {
      return value;
    }
    return value === normalizedExact ? placeholder : value.split(normalizedExact).join(placeholder);
  }

  if (typeof value === 'number') {
    return value === exactMatch ? placeholder : value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => replaceSkillValueWithPlaceholder(item, exactMatch, placeholder));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nestedValue]) => [
        key,
        replaceSkillValueWithPlaceholder(nestedValue, exactMatch, placeholder),
      ]),
    );
  }

  return value;
};

const applyBrowserSkillBindingValue = (
  value: unknown,
  bindings: Record<string, string | number>,
): unknown => {
  if (typeof value === 'string') {
    if (Object.prototype.hasOwnProperty.call(bindings, value)) {
      return bindings[value]!;
    }
    let nextValue = value;
    for (const [placeholder, replacement] of Object.entries(bindings)) {
      nextValue = nextValue.split(placeholder).join(String(replacement));
    }
    return nextValue;
  }

  if (Array.isArray(value)) {
    return value.map((item) => applyBrowserSkillBindingValue(item, bindings));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nestedValue]) => [
        key,
        applyBrowserSkillBindingValue(nestedValue, bindings),
      ]),
    );
  }

  return value;
};

const detectBrowserSkillKindFromRun = (run: BrowserTaskRun): BrowserSkillKind | null => {
  if (
    run.status !== 'completed' ||
    run.outcomeSummary?.outcomeStatus !== 'verified_success' ||
    !run.taskIR ||
    !run.evidenceBundlePath ||
    run.failureAttribution
  ) {
    return null;
  }

  const passedVerifierIds = new Set(getRunVerifierIdsByStatus(run, 'passed'));
  const stepKinds = new Set(run.steps.filter((step) => step.status === 'completed').map((step) => step.kind));
  if (run.sourceSite === 'shopping') {
    const prepareStep = getBrowserRunTaskIRStep(run, 'prepare-side-effect');
    if (
      prepareStep &&
      (prepareStep.commitState === 'verified' || prepareStep.commitState === 'committed') &&
      passedVerifierIds.has('verifier-shopping') &&
      passedVerifierIds.has('verifier-approval')
    ) {
      return 'shopping_add_to_cart';
    }
    if (stepKinds.has('verify-result')) {
      return 'shopping_open_verified_pdp';
    }
    return null;
  }

  if (stepKinds.has('extract-info')) {
    return 'structured_extraction';
  }

  if (stepKinds.has('open-result') || stepKinds.has('verify-page') || stepKinds.has('verify-result')) {
    return 'search_open_result';
  }

  return null;
};

const detectBrowserSkillKindFromCompilation = (compilation: BrowserOperatorTaskCompilation): BrowserSkillKind | null => {
  const stepKinds = new Set(compilation.steps.map((step) => step.kind));
  if (compilation.sourceSite === 'shopping') {
    return stepKinds.has('prepare-side-effect') ? 'shopping_add_to_cart' : 'shopping_open_verified_pdp';
  }
  if (stepKinds.has('extract-info')) {
    return 'structured_extraction';
  }
  if (stepKinds.has('open-result') || stepKinds.has('verify-page') || stepKinds.has('verify-result')) {
    return 'search_open_result';
  }
  return null;
};

const getBrowserSkillParameterSchema = (run: BrowserTaskRun, skillKind: BrowserSkillKind): BrowserSkillParameter[] => {
  const parameters: BrowserSkillParameter[] = [
    {
      name: 'query',
      kind: 'string',
      required: true,
      description: 'Primary search or task query for the compiled browser skill.',
      sourceExtractionMethod: 'run.query',
      normalizationRule: 'trim',
      exampleValue: run.query,
    },
  ];

  if (run.selectionContext && cleanBrowserOperatorText(run.selectionContext).length > 0) {
    parameters.push({
      name: 'selectionContext',
      kind: 'string',
      required: false,
      description: 'Selection hint used when the skill chooses or ranks results.',
      sourceExtractionMethod: 'run.selectionContext',
      normalizationRule: 'trim',
      exampleValue: cleanBrowserOperatorText(run.selectionContext),
    });
  }

  if (skillKind === 'shopping_open_verified_pdp' || skillKind === 'shopping_add_to_cart') {
    const priceCeilingUsd = extractShoppingPriceCeilingUsd(run.shoppingIntent, run.steps.map((step) => toBrowserTaskStepDefinition(step)));
    if (priceCeilingUsd !== null) {
      parameters.push({
        name: 'priceCeilingUsd',
        kind: 'number',
        required: false,
        description: 'Optional price ceiling carried into shopping comparison steps.',
        sourceExtractionMethod: 'shoppingIntent.hardConstraints / compare-options.params.priceCeilingUsd',
        normalizationRule: 'number',
        exampleValue: priceCeilingUsd,
      });
    }
  }

  return parameters;
};

const buildTemplateStepBindings = (
  run: BrowserTaskRun,
  step: BrowserTaskStepDefinition,
): { baseStep: BrowserTaskStepDefinition; parameterBindings: BrowserSkillTemplateParameterBinding[] } => {
  let baseStep: BrowserTaskStepDefinition = JSON.parse(JSON.stringify(step));
  const parameterBindings: BrowserSkillTemplateParameterBinding[] = [];

  if (step.kind === 'search-query' && typeof step.params.url === 'string' && run.query.trim().length > 0) {
    const placeholder = browserSkillPlaceholder('search-query.params.url');
    baseStep = {
      ...baseStep,
      params: {
        ...baseStep.params,
        url: placeholder,
      },
    } as BrowserTaskStepDefinition;
    parameterBindings.push({
      field: 'search-query.params.url',
      parameterName: 'query',
      placeholder,
    });
  }

  const priceCeilingUsd = Number((step.params as { priceCeilingUsd?: unknown }).priceCeilingUsd);
  if (step.kind === 'compare-options' && Number.isFinite(priceCeilingUsd)) {
    parameterBindings.push({
      field: 'compare-options.params.priceCeilingUsd',
      parameterName: 'priceCeilingUsd',
      placeholder: browserSkillPlaceholder('compare-options.params.priceCeilingUsd'),
    });
  }

  return { baseStep, parameterBindings };
};

const getBrowserSkillStableAnchors = (run: BrowserTaskRun, step: BrowserTaskStepDefinition): string[] => {
  const anchors: string[] = [];
  if (run.targetDomain) {
    anchors.push(`domain:${run.targetDomain}`);
  }
  if (run.sourceSite) {
    anchors.push(`sourceSite:${run.sourceSite}`);
  }
  if (step.kind === 'open-result' && run.selectedResultTarget?.selector) {
    anchors.push(`selector:${run.selectedResultTarget.selector}`);
  }
  if (step.kind === 'prepare-side-effect') {
    const prepareOutput = run.steps.find((candidate) => candidate.key === 'prepare-side-effect')?.output as
      | { selector?: string | null; resolvedProductAction?: BrowserTaskProductPageActionCandidate | null }
      | null;
    if (prepareOutput?.selector) {
      anchors.push(`selector:${prepareOutput.selector}`);
    }
    if (prepareOutput?.resolvedProductAction?.buyBoxRegion) {
      anchors.push(`buyBoxRegion:${prepareOutput.resolvedProductAction.buyBoxRegion}`);
    }
  }
  if (step.verification?.kind) {
    anchors.push(`verification:${step.verification.kind}`);
  }
  return uniqueStrings(anchors);
};

const buildBrowserSkillTemplateFromRun = (run: BrowserTaskRun): BrowserSkillTemplate => {
  const sourceSteps = run.steps
    .filter((step) => step.status !== 'cancelled')
    .map((step) => toBrowserTaskStepDefinition(step));
  const templateSteps: BrowserSkillTemplateStep[] = sourceSteps.map((step) => {
    const taskIRStep = run.taskIR?.steps.find((candidate) => candidate.stepKey === step.key) ?? null;
    const { baseStep, parameterBindings } = buildTemplateStepBindings(run, step);
    return {
      stepKey: step.key,
      kind: step.kind,
      baseStep,
      fixedActionSpec: taskIRStep?.actionSpec ?? null,
      fixedVerification: step.verification ?? null,
      parameterBindings,
      stableAnchors: getBrowserSkillStableAnchors(run, step),
    };
  });

  const queryPlaceholder = browserSkillPlaceholder('task.query');
  const selectionContextPlaceholder = browserSkillPlaceholder('task.selectionContext');
  const summary = run.query
    ? String(replaceSkillValueWithPlaceholder(run.summary, run.query, queryPlaceholder))
    : run.summary;
  const normalizedGoal = run.query
    ? String(replaceSkillValueWithPlaceholder(run.normalizedGoal, run.query, queryPlaceholder))
    : run.normalizedGoal;
  const selectionContext =
    run.selectionContext && cleanBrowserOperatorText(run.selectionContext).length > 0
      ? String(replaceSkillValueWithPlaceholder(run.selectionContext, run.selectionContext, selectionContextPlaceholder))
      : '';

  return {
    summary,
    normalizedGoal,
    query: queryPlaceholder,
    selectionContext,
    sourceSite: run.sourceSite,
    sourceGoal: run.sourceGoal,
    targetDomain: run.targetDomain,
    constraints: run.constraints,
    assumptions: run.assumptions,
    previewCommands: run.previewCommands,
    shoppingIntent: run.shoppingIntent ? JSON.parse(JSON.stringify(run.shoppingIntent)) : undefined,
    steps: templateSteps,
  };
};

const getBrowserSkillVerifierRequirements = (skillKind: BrowserSkillKind, run: BrowserTaskRun): string[] => {
  if (skillKind === 'shopping_add_to_cart') {
    return ['verifier-identity', 'verifier-shopping', 'verifier-approval'];
  }
  if (skillKind === 'shopping_open_verified_pdp') {
    return ['verifier-identity'];
  }
  if (skillKind === 'structured_extraction') {
    return uniqueStrings(['verifier-identity', ...(run.capturedArtifact ? ['verifier-artifact'] : [])]);
  }
  return ['verifier-identity'];
};

const buildBrowserSkillContractFromRun = (run: BrowserTaskRun, skillKind: BrowserSkillKind): BrowserSkillContract => {
  const taskIRSteps = run.taskIR?.steps ?? [];
  const requiredEffectTypes = uniqueStrings(
    taskIRSteps
      .map((step) => step.effectType)
      .filter((effectType) => effectType !== 'ReadOnly')
      .map((effectType) => effectType || null),
  ).filter(isBrowserEffectType);

  return {
    requiredPreconditions: uniqueStrings(
      taskIRSteps.flatMap((step) =>
        step.preconditions.map((condition) => `${step.stepKey}:${condition.kind}:${condition.label}`),
      ),
    ),
    expectedPostconditions: uniqueStrings(
      taskIRSteps.flatMap((step) =>
        step.postconditions.map((condition) => `${step.stepKey}:${condition.kind}:${condition.label}`),
      ),
    ),
    requiredEffectTypes,
    approvalRequirements: uniqueStrings(
      taskIRSteps
        .filter((step) => step.requiresApproval)
        .map((step) => `${step.stepKey}:${step.title}`),
    ),
    evidenceRequirements: uniqueStrings([
      'evidenceBundlePath',
      run.capturedArtifact ? 'capturedArtifact' : null,
      skillKind === 'shopping_add_to_cart' ? 'approvedCommitEvidence' : null,
      skillKind === 'shopping_add_to_cart' ? 'shoppingPostconditionEvidence' : null,
      skillKind === 'structured_extraction' ? 'structuredExtractionEvidence' : null,
      skillKind === 'search_open_result' ? 'openedTargetPageEvidence' : null,
    ]),
    verifierRequirements: getBrowserSkillVerifierRequirements(skillKind, run),
    driftSensitivityNotes: uniqueStrings([
      run.sourceSite === 'shopping' ? 'Relies on shopping result anchors and verified product-page transitions.' : null,
      skillKind === 'shopping_add_to_cart' ? 'Relies on trusted PDP buy-box selectors and approval-gated cart verification.' : null,
      skillKind === 'search_open_result' ? 'Relies on stable search/open-result step ordering and verified target-page cues.' : null,
    ]),
  };
};

const buildBrowserSkillExecutionSummary = (
  mode: BrowserSkillExecutionSummary['mode'],
  overrides: Partial<BrowserSkillExecutionSummary> = {},
): BrowserSkillExecutionSummary => ({
  mode,
  skillId: overrides.skillId ?? null,
  skillName: overrides.skillName ?? null,
  sourceSkillVersion: overrides.sourceSkillVersion ?? null,
  parameterBindings: overrides.parameterBindings ?? {},
  contractSatisfied: typeof overrides.contractSatisfied === 'boolean' ? overrides.contractSatisfied : null,
  fallbackReason: overrides.fallbackReason ?? null,
  sourceRunId: overrides.sourceRunId ?? null,
  healthStatus: overrides.healthStatus ?? null,
  latestHealthReportPath: overrides.latestHealthReportPath ?? null,
  healthWarning: overrides.healthWarning ?? null,
});

const bindBrowserSkillParameters = (
  skill: BrowserSkillPackage,
  compilation: BrowserOperatorTaskCompilation,
): { bindings: Record<string, string | number>; failureReason: string | null } => {
  const bindings: Record<string, string | number> = {};
  const searchQueryUrl =
    (compilation.steps.find((step) => step.kind === 'search-query')?.params as { url?: string } | undefined)?.url ?? null;
  const priceCeilingUsd = extractShoppingPriceCeilingUsd(compilation.shoppingIntent, compilation.steps);

  for (const parameter of skill.parameterSchema) {
    if (parameter.name === 'query') {
      if (!compilation.query.trim()) {
        return { bindings: {}, failureReason: 'skill_query_missing' };
      }
      bindings[browserSkillPlaceholder('task.query')] = compilation.query;
      bindings[browserSkillPlaceholder('search-query.params.query')] = compilation.query;
      continue;
    }

    if (parameter.name === 'selectionContext') {
      const selectionContext = cleanBrowserOperatorText(compilation.selectionContext || compilation.query);
      if (!selectionContext && parameter.required) {
        return { bindings: {}, failureReason: 'skill_selection_context_missing' };
      }
      if (selectionContext) {
        bindings[browserSkillPlaceholder('task.selectionContext')] = selectionContext;
      }
      continue;
    }

    if (parameter.name === 'priceCeilingUsd') {
      if (priceCeilingUsd === null) {
        if (parameter.required) {
          return { bindings: {}, failureReason: 'skill_price_ceiling_missing' };
        }
        continue;
      }
      bindings[browserSkillPlaceholder('compare-options.params.priceCeilingUsd')] = priceCeilingUsd;
      continue;
    }
  }

  if (searchQueryUrl) {
    bindings[browserSkillPlaceholder('search-query.params.url')] = searchQueryUrl;
  }

  return { bindings, failureReason: null };
};

const materializeBrowserSkillCompilation = (
  skill: BrowserSkillPackage,
  compilation: BrowserOperatorTaskCompilation,
  bindings: Record<string, string | number>,
): BrowserOperatorTaskCompilation => {
  const template = skill.template;
  const resolvedSummary = applyBrowserSkillBindingValue(template.summary, bindings);
  const resolvedNormalizedGoal = applyBrowserSkillBindingValue(template.normalizedGoal, bindings);
  const resolvedSelectionContext = applyBrowserSkillBindingValue(template.selectionContext, bindings);
  const resolvedSteps = template.steps.map((step) => {
    const resolvedStep = applyBrowserSkillBindingValue(step.baseStep, bindings) as BrowserTaskStepDefinition;
    let nextStep = resolvedStep;

    for (const binding of step.parameterBindings) {
      if (
        binding.field === 'compare-options.params.priceCeilingUsd' &&
        Object.prototype.hasOwnProperty.call(bindings, binding.placeholder)
      ) {
        nextStep = {
          ...nextStep,
          params: {
            ...nextStep.params,
            priceCeilingUsd: Number(bindings[binding.placeholder]),
          },
        } as BrowserTaskStepDefinition;
      }
    }

    return nextStep;
  });

  return {
    summary: typeof resolvedSummary === 'string' && resolvedSummary.trim().length > 0 ? resolvedSummary : compilation.summary,
    normalizedGoal:
      typeof resolvedNormalizedGoal === 'string' && resolvedNormalizedGoal.trim().length > 0
        ? resolvedNormalizedGoal
        : compilation.normalizedGoal,
    query: compilation.query,
    previewCommands: template.previewCommands.length ? template.previewCommands : compilation.previewCommands,
    selectionContext:
      typeof resolvedSelectionContext === 'string' && resolvedSelectionContext.trim().length > 0
        ? resolvedSelectionContext
        : compilation.selectionContext,
    sourceSite: template.sourceSite ?? compilation.sourceSite,
    sourceGoal: template.sourceGoal ?? compilation.sourceGoal,
    targetDomain: template.targetDomain ?? compilation.targetDomain,
    constraints: compilation.constraints,
    assumptions: template.assumptions.length ? template.assumptions : compilation.assumptions,
    steps: resolvedSteps,
    blockedReason: compilation.blockedReason ?? null,
    missingRequirements: compilation.missingRequirements ?? [],
    shoppingIntent: compilation.shoppingIntent ?? template.shoppingIntent,
    familyKind: compilation.familyKind || skill.familyKind || 'search_open_result',
    familyIntent: compilation.familyIntent,
  };
};

const getBrowserSkillHealthSummary = (skill: BrowserSkillPackage): BrowserSkillHealthSummary =>
  normalizeBrowserSkillHealthSummary(skill.health) ?? createDefaultBrowserSkillHealthSummary();

const getBrowserSkillHealthWarning = (summary: BrowserSkillHealthSummary): string | null =>
  summary.effectiveStatus === 'flaky'
    ? 'Recent health checks marked this compiled skill as flaky.'
    : summary.effectiveStatus === 'unknown'
      ? 'This compiled skill has not been health-checked yet.'
      : null;

const selectMatchingBrowserSkill = (
  skills: BrowserSkillPackage[],
  compilation: BrowserOperatorTaskCompilation,
):
  | {
      skill: BrowserSkillPackage;
      bindings: Record<string, string | number>;
      healthSummary: BrowserSkillHealthSummary;
    }
  | {
      failureReason: string;
      skill: BrowserSkillPackage | null;
      healthSummary: BrowserSkillHealthSummary | null;
    }
  | null => {
  const readySkills = skills.filter((skill) => skill.status === 'ready');
  if (!readySkills.length) {
    return null;
  }

  const expectedSkillKind = detectBrowserSkillKindFromCompilation(compilation);
  const targetDomain = compilation.targetDomain ?? getDefaultDomainForSourceSite(compilation.sourceSite);
  const narrowed = readySkills.filter(
    (skill) =>
      skill.skillKind === expectedSkillKind &&
      skill.sourceSite === compilation.sourceSite &&
      skill.sourceGoal === compilation.sourceGoal &&
      (!targetDomain || !skill.supportedDomains.length || skill.supportedDomains.includes(targetDomain)),
  );
  if (!narrowed.length) {
    return { failureReason: 'no_matching_skill', skill: null, healthSummary: null };
  }

  const healthAllowed = narrowed.filter((skill) => {
    const summary = getBrowserSkillHealthSummary(skill);
    return summary.effectiveStatus === 'healthy' || summary.effectiveStatus === 'unknown' || summary.effectiveStatus === 'flaky';
  });
  if (!healthAllowed.length) {
    const blockedSkill = narrowed[0] ?? null;
    const healthSummary = blockedSkill ? getBrowserSkillHealthSummary(blockedSkill) : null;
    const failureReason =
      healthSummary?.effectiveStatus === 'disabled'
        ? 'skill_disabled'
        : healthSummary?.effectiveStatus === 'broken'
          ? 'skill_health_broken'
          : 'skill_health_degraded';
    return {
      failureReason,
      skill: blockedSkill,
      healthSummary,
    };
  }

  const applicable = healthAllowed
    .map((skill) => {
      const bindingOutcome = bindBrowserSkillParameters(skill, compilation);
      return {
        skill,
        bindings: bindingOutcome.bindings,
        failureReason: bindingOutcome.failureReason,
        healthSummary: getBrowserSkillHealthSummary(skill),
      };
    })
    .filter((candidate) => !candidate.failureReason);

  if (!applicable.length) {
    return { failureReason: 'skill_contract_not_applicable', skill: null, healthSummary: null };
  }

  if (applicable.length > 1) {
    return { failureReason: 'ambiguous_skill_match', skill: null, healthSummary: null };
  }

  return {
    skill: applicable[0]!.skill,
    bindings: applicable[0]!.bindings,
    healthSummary: applicable[0]!.healthSummary,
  };
};

const canCompileBrowserRunToSkill = (run: BrowserTaskRun) =>
  Boolean(
    run.status === 'completed' &&
      run.outcomeSummary?.outcomeStatus === 'verified_success' &&
      run.taskIR &&
      run.evidenceBundlePath &&
      !run.failureAttribution &&
      detectBrowserSkillKindFromRun(run),
  );

const buildBrowserSkillName = (run: BrowserTaskRun, skillKind: BrowserSkillKind) =>
  skillKind === 'shopping_add_to_cart'
    ? `Shopping add to cart: ${run.query}`
    : skillKind === 'shopping_open_verified_pdp'
      ? `Shopping PDP open: ${run.query}`
      : skillKind === 'structured_extraction'
        ? `Structured extraction: ${run.query}`
        : `Search and open result: ${run.query}`;

const buildBrowserSkillDescription = (run: BrowserTaskRun, skillKind: BrowserSkillKind) =>
  skillKind === 'shopping_add_to_cart'
    ? 'Compiled from a verifier-backed shopping run that resolves a product page and stages an approval-gated add-to-cart action.'
    : skillKind === 'shopping_open_verified_pdp'
      ? 'Compiled from a verifier-backed shopping run that opens and verifies a product detail page.'
      : skillKind === 'structured_extraction'
        ? 'Compiled from a verifier-backed extraction run with structured page capture or extraction.'
        : 'Compiled from a verifier-backed search and open-result browser run.';

const buildBrowserSkillPackageFromRun = (
  assistantId: string,
  workspaceId: string | null,
  run: BrowserTaskRun,
): BrowserSkillPackage | null => {
  const skillKind = detectBrowserSkillKindFromRun(run);
  if (!skillKind || !run.taskIR || !run.outcomeSummary || !run.evidenceBundlePath) {
    return null;
  }

  const now = nowIso();
  const skillId = buildProjectBrowserSkillId(run.id, skillKind);
  const template = buildBrowserSkillTemplateFromRun(run);
  const effectSummary = uniqueStrings(
    (run.taskIR.steps ?? []).map((step) => step.effectType),
  ).filter(isBrowserEffectType);
  const supportedDomains = uniqueStrings([
    run.targetDomain,
    getDefaultDomainForSourceSite(run.sourceSite),
    run.shoppingIntent?.domainTarget ?? null,
  ]);
  const sourceRun: BrowserSkillSourceRunLink = {
    runId: run.id,
    evidenceBundlePath: run.evidenceBundlePath,
    outcomeStatus: run.outcomeSummary.outcomeStatus,
    verifierIds: getRunVerifierIdsByStatus(run, 'passed'),
  };

  return {
    id: skillId,
    schemaVersion: 'v1',
    assistantId,
    workspaceId,
    createdAt: now,
    updatedAt: now,
    status: 'draft',
    sourceRunIds: [run.id],
    sourceEvidenceRefs: uniqueStrings([run.evidenceBundlePath, run.outcomeSummaryPath]),
    sourceTaskKinds: uniqueStrings(run.steps.map((step) => step.kind)),
    sourceSite: run.sourceSite,
    sourceGoal: run.sourceGoal,
    name: buildBrowserSkillName(run, skillKind),
    description: buildBrowserSkillDescription(run, skillKind),
    skillKind,
    supportedDomains,
    parameterSchema: getBrowserSkillParameterSchema(run, skillKind),
    template,
    contract: buildBrowserSkillContractFromRun(run, skillKind),
    effectSummary,
    provenance: {
      compiledFromRunId: run.id,
      evidenceBundlePath: run.evidenceBundlePath,
      outcomeStatus: run.outcomeSummary.outcomeStatus,
      verifierIds: sourceRun.verifierIds,
    },
    artifactPaths: {
      manifestPath: `.forge/browser-skills/${skillId}/manifest.json`,
      templatePath: `.forge/browser-skills/${skillId}/template.json`,
      contractPath: `.forge/browser-skills/${skillId}/contract.json`,
    },
    validation: {
      manifestExists: null,
      templateExists: null,
      contractExists: null,
      verifiedAt: null,
    },
    sourceRuns: [sourceRun],
    health: createDefaultBrowserSkillHealthSummary(),
  };
};

const buildBrowserSkillManifestPayload = (skill: BrowserSkillPackage): BrowserSkillPackageManifestPayload => ({
  id: skill.id,
  schemaVersion: skill.schemaVersion,
  assistantId: skill.assistantId,
  workspaceId: skill.workspaceId,
  createdAt: skill.createdAt,
  updatedAt: skill.updatedAt,
  status: skill.status,
  sourceRunIds: skill.sourceRunIds,
  sourceEvidenceRefs: skill.sourceEvidenceRefs,
  sourceTaskKinds: skill.sourceTaskKinds,
  sourceSite: skill.sourceSite,
  sourceGoal: skill.sourceGoal,
  name: skill.name,
  description: skill.description,
  skillKind: skill.skillKind,
  supportedDomains: skill.supportedDomains,
  parameterSchema: skill.parameterSchema,
  effectSummary: skill.effectSummary,
  provenance: skill.provenance,
  artifactPaths: skill.artifactPaths,
  sourceRuns: skill.sourceRuns,
  health: skill.health,
});

const tokenizeBrowserOperatorText = (value: string) =>
  cleanBrowserOperatorText(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !browserOperatorStopwords.has(token));

type BrowserOperatorSelectionIntent = {
  wantsLearning: boolean;
  wantsBeginner: boolean;
  wantsResearch: boolean;
};

const hasBeginnerIntent = (query: string) =>
  /\b(beginner|beginners|intro|introduction|basic|basics|start|starting|from scratch)\b/i.test(query);

const hasLearningIntent = (query: string) =>
  /\b(learn|learning|tutorial|guide|course|roadmap|explained|step by step|how to|walkthrough)\b/i.test(query) ||
  hasBeginnerIntent(query);

const hasResearchIntent = (query: string) =>
  /\b(compare|comparison|versus|vs|best|research|review)\b/i.test(query);

const detectBrowserOperatorSelectionIntent = (query: string): BrowserOperatorSelectionIntent => ({
  wantsLearning: hasLearningIntent(query),
  wantsBeginner: hasBeginnerIntent(query),
  wantsResearch: hasResearchIntent(query),
});

const browserOperatorTutorialPattern =
  /\b(tutorial|guide|course|explained|step by step|walkthrough|introduction|intro|basics?|from scratch|roadmap|learn)\b/i;
const browserOperatorBeginnerPattern =
  /\b(beginner|beginners|newbie|basics?|intro|introduction|get started|from scratch)\b/i;
const browserOperatorShortPattern = /(?:^|[\s#])(short|shorts)(?:$|[\s#])/i;
const browserOperatorLowDepthPattern = /\b(quick tip|quick tips|60 seconds|1 minute|one minute)\b/i;
const browserOperatorHypePattern =
  /\b(crazy|insane|shocking|secret|secrets|viral|blow your mind|easy money|get rich)\b/i;
const browserOperatorAIPattern =
  /\b(ai|model|models|machine learning|generative ai|llm|llms|neural network|neural networks|deep learning)\b/i;
const browserOperatorTitleKeywordPattern =
  /\b(tutorial|guide|course|full course|explained|explainer|step by step|walkthrough|introduction|intro|basics?|beginner|beginners|learn|learning|roadmap|how to)\b/i;
const browserOperatorDurationPrefixPattern = /^(?:(?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/;
const browserOperatorMetadataPattern =
  /\b(views?|watching now|subscribers?|ago|streamed|recommended|mix|episode|season|channel)\b/i;
const browserOperatorFragmentLeadPattern =
  /^(?:and|with|for|to|from|in this|on this|this|that|these|those|it|they|you can|we|when|because|watch now)\b/i;
const browserOperatorSentenceEndingPattern = /[.!?…]$/;

const buildBrowserOperatorQueryPhrases = (query: string) => {
  const normalizedTokens = cleanBrowserOperatorText(query)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1);

  const phrases = new Set<string>();
  for (let index = 0; index < normalizedTokens.length - 1; index += 1) {
    const bigram = `${normalizedTokens[index]} ${normalizedTokens[index + 1]}`.trim();
    if (bigram.length >= 6) {
      phrases.add(bigram);
    }
  }
  for (let index = 0; index < normalizedTokens.length - 2; index += 1) {
    const trigram = `${normalizedTokens[index]} ${normalizedTokens[index + 1]} ${normalizedTokens[index + 2]}`.trim();
    if (trigram.length >= 8) {
      phrases.add(trigram);
    }
  }
  return Array.from(phrases);
};

const parseBrowserOperatorVisibleDurationSeconds = (text: string) => {
  const matches = Array.from(String(text || '').matchAll(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/g));
  if (!matches.length) {
    return null;
  }

  const durations = matches
    .map((match) => {
      const hours = match[1] ? Number(match[1]) : 0;
      const minutes = Number(match[2] || 0);
      const seconds = Number(match[3] || 0);
      if (![hours, minutes, seconds].every((value) => Number.isFinite(value))) {
        return null;
      }
      return hours * 3600 + minutes * 60 + seconds;
    })
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);

  if (!durations.length) {
    return null;
  }

  return Math.max(...durations);
};

const buildBrowserOperatorCandidateReason = (reasons: string[]) => {
  const uniqueReasons = Array.from(new Set(reasons.filter(Boolean)));
  return uniqueReasons.slice(0, 3).join('; ');
};

type ResolvedRetrievedProjectExample = RetrievedProjectExampleLink &
  Pick<ProjectExampleRecord, 'title' | 'summary'> & {
    sourceSite: BrowserTaskSourceSite;
    sourceUrl: string;
    normalizedTitle: string;
    normalizedSummary: string;
    titleTokens: string[];
    summaryTokens: string[];
    urlFragments: string[];
  };

const countBrowserOperatorTokenOverlap = (left: string[], right: string[]) => {
  if (!left.length || !right.length) {
    return 0;
  }

  const rightTokens = new Set(right);
  let overlap = 0;
  for (const token of new Set(left)) {
    if (rightTokens.has(token)) {
      overlap += 1;
    }
  }
  return overlap;
};

const buildProjectExampleUrlFragments = (value: string) => {
  const fallbackTokens = tokenizeBrowserOperatorText(value).filter((token) => token !== 'http' && token !== 'https');

  try {
    const parsed = new URL(value);
    return Array.from(
      new Set(
        tokenizeBrowserOperatorText(
          `${parsed.hostname.replace(/^www\./i, ' ')} ${parsed.pathname.replace(/[/_.-]+/g, ' ')}`,
        ).filter((token) => token !== 'com' && token !== 'watch' && token.length >= 3),
      ),
    );
  } catch {
    return Array.from(new Set(fallbackTokens.filter((token) => token.length >= 3)));
  }
};

const retrieveRelevantProjectExamples = (
  prompt: string,
  compilation: Pick<BrowserOperatorTaskCompilation, 'summary' | 'query' | 'selectionContext' | 'sourceSite'>,
  examples: ProjectExampleRecord[],
): RetrievedProjectExampleLink[] => {
  const browserExamples = examples.filter(isBrowserCapturedProjectExample);
  if (!browserExamples.length) {
    return [];
  }

  const contextText = cleanBrowserOperatorText(
    [prompt, compilation.query, compilation.selectionContext, compilation.summary].filter(Boolean).join(' '),
  );
  const contextLower = contextText.toLowerCase();
  const contextTokens = Array.from(new Set(tokenizeBrowserOperatorText(contextText)));
  const contextPhrases = buildBrowserOperatorQueryPhrases(contextText);

  return browserExamples
    .map((example) => {
      const normalizedTitle = cleanBrowserOperatorText(example.title).toLowerCase();
      const normalizedSummary = cleanBrowserOperatorText(example.summary).toLowerCase();
      const titleTokens = Array.from(new Set(tokenizeBrowserOperatorText(example.title)));
      const summaryTokens = Array.from(new Set(tokenizeBrowserOperatorText(example.summary)));
      const urlTokens = buildProjectExampleUrlFragments(example.sourceUrl);
      const titleOverlap = countBrowserOperatorTokenOverlap(contextTokens, titleTokens);
      const summaryOverlap = countBrowserOperatorTokenOverlap(contextTokens, summaryTokens);
      const urlOverlap = countBrowserOperatorTokenOverlap(contextTokens, urlTokens);
      const titlePhraseMatch = contextPhrases.some((phrase) => normalizedTitle.includes(phrase));
      const summaryPhraseMatch = contextPhrases.some((phrase) => normalizedSummary.includes(phrase));
      const nearExactTitleMatch =
        normalizedTitle.length >= 12 &&
        (contextLower.includes(normalizedTitle) || normalizedTitle.includes(cleanBrowserOperatorText(compilation.query).toLowerCase()));

      let score = 0;
      const reasons: string[] = [];

      if (example.sourceSite === compilation.sourceSite) {
        score += 8;
        reasons.push('same site');
      }
      if (titleOverlap > 0) {
        score += titleOverlap * 4;
        reasons.push(`title overlap ${titleOverlap}`);
      }
      if (summaryOverlap > 0) {
        score += summaryOverlap * 2;
        reasons.push(`summary overlap ${summaryOverlap}`);
      }
      if (urlOverlap > 0) {
        score += Math.min(3, urlOverlap);
        reasons.push('URL overlap');
      }
      if (titlePhraseMatch) {
        score += 6;
        reasons.push('title phrase match');
      } else if (summaryPhraseMatch) {
        score += 3;
        reasons.push('summary phrase match');
      }
      if (nearExactTitleMatch) {
        score += 6;
        reasons.push('near-exact title match');
      }

      const hasContentMatch =
        titleOverlap > 0 || summaryOverlap > 0 || urlOverlap > 0 || titlePhraseMatch || summaryPhraseMatch || nearExactTitleMatch;
      if (!hasContentMatch || score < 10) {
        return null;
      }

      return {
        exampleId: example.id,
        score,
        reason: buildBrowserOperatorCandidateReason(reasons) || 'project example overlap',
      } satisfies RetrievedProjectExampleLink;
    })
    .filter((example): example is RetrievedProjectExampleLink => Boolean(example))
    .sort((left, right) => right.score - left.score || left.exampleId.localeCompare(right.exampleId))
    .slice(0, 3);
};

const resolveRetrievedProjectExamples = (
  links: RetrievedProjectExampleLink[],
  examples: ProjectExampleRecord[],
): ResolvedRetrievedProjectExample[] => {
  const browserExamples = examples.filter(isBrowserCapturedProjectExample);
  if (!links.length || !browserExamples.length) {
    return [];
  }

  const examplesById = new Map(browserExamples.map((example) => [example.id, example]));
  return links
    .map((link) => {
      const example = examplesById.get(link.exampleId);
      if (!example) {
        return null;
      }

      return {
        ...link,
        title: example.title,
        summary: example.summary,
        sourceSite: example.sourceSite,
        sourceUrl: example.sourceUrl,
        normalizedTitle: cleanBrowserOperatorText(example.title).toLowerCase(),
        normalizedSummary: cleanBrowserOperatorText(example.summary).toLowerCase(),
        titleTokens: Array.from(new Set(tokenizeBrowserOperatorText(example.title))),
        summaryTokens: Array.from(new Set(tokenizeBrowserOperatorText(example.summary))),
        urlFragments: buildProjectExampleUrlFragments(example.sourceUrl),
      } satisfies ResolvedRetrievedProjectExample;
    })
    .filter((example): example is ResolvedRetrievedProjectExample => Boolean(example));
};

const scoreVisibleCandidateAgainstProjectExamples = (
  candidate: BrowserOperatorVisibleCandidate,
  examples: ResolvedRetrievedProjectExample[],
): { bonus: number; reason: string } | null => {
  if (!examples.length) {
    return null;
  }

  const candidateTokens = tokenizeBrowserOperatorText(candidate.text);
  const contextTokens = tokenizeBrowserOperatorText(candidate.contextText);
  const candidateContext = `${candidate.normalizedText} ${candidate.contextText.toLowerCase()}`;
  let bestBonus: { bonus: number; score: number } | null = null;

  for (const example of examples) {
    const titleContainsMatch =
      example.normalizedTitle.length >= 12 && candidateContext.includes(example.normalizedTitle);
    const titleOverlap = countBrowserOperatorTokenOverlap(candidateTokens, example.titleTokens);
    const summaryOverlap = countBrowserOperatorTokenOverlap(contextTokens, example.summaryTokens);
    const urlFragmentMatch = example.urlFragments.some(
      (fragment) => fragment.length >= 4 && candidateContext.includes(fragment),
    );

    let bonus = 0;
    if (titleContainsMatch) {
      bonus += 5;
    }
    if (titleOverlap >= 2) {
      bonus += Math.min(4, titleOverlap + 1);
    }
    if (summaryOverlap >= 2) {
      bonus += 2;
    }
    if (urlFragmentMatch) {
      bonus += 2;
    }

    if (bonus < 3) {
      continue;
    }

    const cappedBonus = Math.min(6, bonus);
    if (!bestBonus || cappedBonus > bestBonus.bonus || (cappedBonus === bestBonus.bonus && example.score > bestBonus.score)) {
      bestBonus = {
        bonus: cappedBonus,
        score: example.score,
      };
    }
  }

  return bestBonus ? { bonus: bestBonus.bonus, reason: 'matched saved project example' } : null;
};

type BrowserOperatorVisibleCandidate = {
  rawText: string;
  text: string;
  normalizedText: string;
  contextText: string;
  score: number;
  titleLikeScore: number;
  learningScore: number;
  snippetPenalty: number;
  reason: string;
};

const normalizeBrowserOperatorVisibleCandidate = (line: string) => {
  const rawText = cleanBrowserOperatorText(line).replace(/^(?:[-*•>|]+\s*)+/, '');
  if (!rawText) {
    return null;
  }

  const durationPrefixMatch = rawText.match(browserOperatorDurationPrefixPattern);
  const hadDurationPrefix = Boolean(durationPrefixMatch);
  let text = durationPrefixMatch?.[1] ? cleanBrowserOperatorText(durationPrefixMatch[1]) : rawText;
  const hadShortTag = browserOperatorShortPattern.test(text);
  text = cleanBrowserOperatorText(text.replace(/\s+#shorts?\b/gi, ''));

  if (!text) {
    return null;
  }

  return {
    rawText,
    text,
    normalizedText: text.toLowerCase(),
    hadDurationPrefix,
    hadShortTag,
  };
};

const countBrowserOperatorTextMatches = (text: string, pattern: RegExp) =>
  Array.from(text.matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)))
    .length;

const buildBrowserOperatorVisibleCandidate = (
  query: string,
  queryTokens: string[],
  queryPhrases: string[],
  intent: BrowserOperatorSelectionIntent,
  lines: string[],
  index: number,
): BrowserOperatorVisibleCandidate | null => {
  const normalizedCandidate = normalizeBrowserOperatorVisibleCandidate(lines[index] || '');
  if (!normalizedCandidate) {
    return null;
  }

  const { rawText, text, normalizedText, hadDurationPrefix, hadShortTag } = normalizedCandidate;
  if (text.length < 12 || text.length > 160 || looksLikeVisibleResultNoise(text, query)) {
    return null;
  }

  const lineTokens = tokenizeBrowserOperatorText(text);
  if (lineTokens.length < 3) {
    return null;
  }

  const contextLines = lines
    .slice(Math.max(0, index - 2), Math.min(lines.length, index + 3))
    .filter(Boolean);
  const contextText = contextLines.join(' ');
  const contextLower = contextText.toLowerCase();
  const durationSeconds = parseBrowserOperatorVisibleDurationSeconds(contextText);

  let overlapScore = 0;
  let titleOverlap = 0;
  let contextOverlap = 0;
  const reasons: string[] = [];

  for (const token of queryTokens) {
    if (lineTokens.includes(token)) {
      overlapScore += 5;
      titleOverlap += 1;
    } else if (normalizedText.includes(token)) {
      overlapScore += 3;
      titleOverlap += 1;
    } else if (contextLower.includes(token)) {
      overlapScore += 1;
      contextOverlap += 1;
    }
  }

  if (overlapScore === 0) {
    return null;
  }

  let score = overlapScore;
  let titleLikeScore = 0;
  let learningScore = 0;
  let snippetPenalty = 0;

  if (titleOverlap > 0) {
    reasons.push(`title overlap ${titleOverlap}`);
  }
  if (contextOverlap > 0) {
    reasons.push(`metadata overlap ${contextOverlap}`);
  }

  for (const phrase of queryPhrases) {
    if (normalizedText.includes(phrase)) {
      score += 5;
      titleLikeScore += 2;
      reasons.push(`phrase match: ${phrase}`);
    } else if (contextLower.includes(phrase)) {
      score += 2;
    }
  }

  if (text.length >= 24 && text.length <= 110) {
    score += 1;
    titleLikeScore += 2;
  } else if (text.length > 140) {
    score -= 1;
    snippetPenalty += 1;
  }

  if (/^[A-Z0-9]/.test(text)) {
    titleLikeScore += 1;
  }
  if (!browserOperatorSentenceEndingPattern.test(text)) {
    titleLikeScore += 1;
  } else {
    snippetPenalty += 2;
    reasons.push('sentence-like ending');
  }
  if (browserOperatorTitleKeywordPattern.test(text)) {
    titleLikeScore += 3;
    learningScore += 2;
  }
  if (browserOperatorMetadataPattern.test(text) && !browserOperatorTitleKeywordPattern.test(text)) {
    snippetPenalty += 4;
    reasons.push('metadata-like text');
  }
  if (browserOperatorFragmentLeadPattern.test(text) && !browserOperatorTitleKeywordPattern.test(text)) {
    snippetPenalty += 4;
    reasons.push('fragment-like lead');
  }
  if (hadDurationPrefix) {
    snippetPenalty += 5;
    titleLikeScore -= 1;
    reasons.push('duration-leading text');
  }
  if (hadShortTag) {
    snippetPenalty += 3;
  }

  if (intent.wantsLearning && browserOperatorTutorialPattern.test(contextText)) {
    score += 6;
    learningScore += 6;
    reasons.push('tutorial signal');
  }
  if (intent.wantsBeginner && browserOperatorBeginnerPattern.test(contextText)) {
    score += 5;
    learningScore += 5;
    reasons.push('beginner signal');
  }
  if ((intent.wantsLearning || intent.wantsResearch) && browserOperatorAIPattern.test(contextText)) {
    score += 2;
    learningScore += 1;
  }

  if (browserOperatorShortPattern.test(contextText)) {
    const shortPenalty = intent.wantsLearning || intent.wantsBeginner ? 10 : 4;
    score -= shortPenalty;
    snippetPenalty += shortPenalty;
    reasons.push('short-form penalty');
  }
  if (browserOperatorLowDepthPattern.test(contextText) && (intent.wantsLearning || intent.wantsBeginner)) {
    score -= 4;
    snippetPenalty += 3;
  }
  if (/\bplaylist\b/i.test(contextText)) {
    score -= 3;
    snippetPenalty += 2;
  }
  if (browserOperatorHypePattern.test(contextText) && (intent.wantsLearning || intent.wantsResearch)) {
    score -= 4;
    snippetPenalty += 2;
    reasons.push('hype penalty');
  }

  const punctuationCount = countBrowserOperatorTextMatches(text, /[:;,]/i);
  if (punctuationCount > 2 && !browserOperatorTitleKeywordPattern.test(text)) {
    snippetPenalty += 2;
  }

  if (durationSeconds !== null && (intent.wantsLearning || intent.wantsBeginner)) {
    if (durationSeconds >= 600) {
      score += 5;
      learningScore += 3;
      reasons.push('long-form duration');
    } else if (durationSeconds >= 300) {
      score += 3;
      learningScore += 1;
    } else if (durationSeconds < 90) {
      score -= 6;
      snippetPenalty += 4;
      reasons.push('very short duration');
    }
  }

  score += titleLikeScore;
  score -= snippetPenalty;

  return {
    rawText,
    text,
    normalizedText,
    contextText,
    score,
    titleLikeScore,
    learningScore,
    snippetPenalty,
    reason: buildBrowserOperatorCandidateReason(reasons) || 'query overlap',
  };
};

const looksLikeVisibleResultNoise = (line: string, query: string) => {
  const normalized = cleanBrowserOperatorText(line).toLowerCase();
  if (!normalized) {
    return true;
  }
  if (normalized === cleanBrowserOperatorText(query).toLowerCase()) {
    return true;
  }
  if (browserOperatorNavigationLines.has(normalized)) {
    return true;
  }
  if (/^(all|today|watched|new to you|trending)$/i.test(normalized)) {
    return true;
  }
  if (/\b(views?|subscribers?|ago|minutes?|hours?|days?|weeks?|months?)\b/i.test(normalized)) {
    return true;
  }
  if (/^\d+(?:\.\d+)?[kmb]?$/.test(normalized)) {
    return true;
  }
  if (/^(sign in|search results|no results)$/i.test(normalized)) {
    return true;
  }
  return false;
};

const selectBestVisibleResult = (
  query: string,
  pageText: string,
  retrievedProjectExamples: ResolvedRetrievedProjectExample[] = [],
) => {
  const queryTokens = tokenizeBrowserOperatorText(query);
  if (!queryTokens.length) {
    return null;
  }

  const intent = detectBrowserOperatorSelectionIntent(query);
  const queryPhrases = buildBrowserOperatorQueryPhrases(query);
  const lines = String(pageText || '')
    .split('\n')
    .map((line) => cleanBrowserOperatorText(line))
    .filter(Boolean);

  const candidatesByText = new Map<string, BrowserOperatorVisibleCandidate>();

  for (const [index, line] of lines.entries()) {
    const candidate = buildBrowserOperatorVisibleCandidate(
      query,
      queryTokens,
      queryPhrases,
      intent,
      lines,
      index,
    );
    if (!candidate) {
      continue;
    }

    const projectExampleBoost = scoreVisibleCandidateAgainstProjectExamples(candidate, retrievedProjectExamples);
    const boostedCandidate = projectExampleBoost
      ? {
          ...candidate,
          score: candidate.score + projectExampleBoost.bonus,
          reason:
            buildBrowserOperatorCandidateReason([candidate.reason, projectExampleBoost.reason]) || candidate.reason,
        }
      : candidate;

    const existingCandidate = candidatesByText.get(boostedCandidate.normalizedText);
    if (
      !existingCandidate ||
      boostedCandidate.score > existingCandidate.score ||
      (boostedCandidate.score === existingCandidate.score &&
        boostedCandidate.titleLikeScore > existingCandidate.titleLikeScore)
    ) {
      candidatesByText.set(boostedCandidate.normalizedText, boostedCandidate);
    }
  }

  const rankedCandidates = Array.from(candidatesByText.values()).sort(
    (left, right) =>
      right.score - left.score ||
      right.titleLikeScore - left.titleLikeScore ||
      right.learningScore - left.learningScore,
  );

  if (!rankedCandidates.length || rankedCandidates[0].score < 6) {
    return null;
  }

  let winner = rankedCandidates[0];
  const strongerTitleCandidate = rankedCandidates.find(
    (candidate) =>
      candidate.normalizedText !== winner.normalizedText &&
      candidate.score >= winner.score - 5 &&
      candidate.titleLikeScore >= winner.titleLikeScore + 3 &&
      candidate.snippetPenalty + 2 <= winner.snippetPenalty &&
      candidate.learningScore >= winner.learningScore,
  );

  // If the provisional winner looks snippet-like, prefer a cleaner title-like neighbor when relevance is close.
  if (strongerTitleCandidate && (winner.snippetPenalty >= 5 || winner.titleLikeScore <= 1)) {
    winner = {
      ...strongerTitleCandidate,
      reason: buildBrowserOperatorCandidateReason([
        strongerTitleCandidate.reason,
        'promoted over snippet-like candidate',
      ]),
    };
  }

  return {
    text: winner.text,
    score: winner.score,
    reason: winner.reason,
    candidateCount: rankedCandidates.length,
  };
};

type BrowserShoppingOption = {
  title: string;
  priceText: string | null;
  priceValue: number | null;
  context: string;
  candidateKind: BrowserTaskResultCandidateKind;
  target: BrowserTaskSelectedResultTarget | null;
};

const browserOperatorShoppingBadgeLabels = new Set([
  'sponsored',
  'overall pick',
  'best seller',
  "amazon's choice",
  'amazon choice',
  'add to cart',
  'buy now',
  'see options',
  'shop now',
  'more buying choices',
  'save',
  'coupon',
  'limited time deal',
  'prime',
  'prime delivery',
  'free delivery',
  'free shipping',
  'delivery',
  'shipping',
]);
const browserOperatorShoppingBadgePattern =
  /\b(sponsored|overall pick|best seller|amazon'?s choice|add to cart|buy now|see options|shop now|more buying choices|coupon|save(?: with coupon)?|limited time deal|free delivery|free shipping|prime(?: delivery)?|delivery|shipping)\b/i;
const browserOperatorShoppingMetaOnlyPattern =
  /^(?:\$ ?\d+(?:\.\d{1,2})?|\d+(?:\.\d+)?\s*(?:star|stars|ratings?|reviews?)|prime(?: delivery)?|free delivery|free shipping|delivery|shipping)$/i;

const parseBrowserOperatorPriceValue = (value: string | null) => {
  if (!value) {
    return null;
  }

  const match = value.match(/\$ ?(\d+(?:\.\d{1,2})?)/);
  if (!match) {
    return null;
  }

  const priceValue = Number(match[1]);
  return Number.isFinite(priceValue) ? priceValue : null;
};

const isLikelyShoppingProductDetailUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed) {
    return false;
  }

  const path = parsed.pathname.toLowerCase();
  return (
    /\/dp\/[a-z0-9]+/i.test(path) ||
    /\/gp\/product\/[a-z0-9]+/i.test(path) ||
    /\/product\//i.test(path) ||
    /\/item\//i.test(path) ||
    /\/p\/[a-z0-9-]+/i.test(path)
  );
};

const isLikelyShoppingResultsOrNavigationUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed) {
    return false;
  }

  const path = `${parsed.pathname}${parsed.search}`.toLowerCase();
  return (
    /\/s\?/i.test(path) ||
    /\/search/i.test(path) ||
    /\/gp\/browse/i.test(path) ||
    /\/stores/i.test(path) ||
    /\/b\//i.test(path) ||
    /\/c\//i.test(path) ||
    /[?&](k|rh|node|bbn|ref)=/i.test(path)
  );
};

const isLikelyShoppingCartOrCheckoutUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed) {
    return false;
  }

  const path = `${parsed.pathname}${parsed.search}`.toLowerCase();
  return /\/cart\b|\/checkout\b|\/gp\/cart\/|\/buy\/|\/spc\//i.test(path);
};

const browserOperatorCartSuccessCueDefinitions = [
  { key: 'added-to-cart', label: 'Added to Cart', pattern: /\badded to cart\b/i, primary: true },
  { key: 'go-to-cart', label: 'Go to Cart', pattern: /\bgo to cart\b/i, primary: true },
  { key: 'subtotal', label: 'Subtotal', pattern: /\bsubtotal\b/i, primary: true },
  { key: 'proceed-to-checkout', label: 'Proceed to checkout', pattern: /\bproceed to checkout\b/i, primary: true },
  { key: 'quantity', label: 'Quantity is 1', pattern: /\bquantity(?: is)?\s*\d+\b/i, primary: false },
] as const;

type BrowserOperatorCartSuccessCueKey = (typeof browserOperatorCartSuccessCueDefinitions)[number]['key'];

type BrowserOperatorCartSuccessSignalState = {
  cues: BrowserOperatorCartSuccessCueKey[];
  primaryCueCount: number;
  subtotalToken: string | null;
  quantityToken: string | null;
};

const getBrowserOperatorCartSignalState = (
  title: string,
  text: string,
): BrowserOperatorCartSuccessSignalState => {
  const haystack = `${title}\n${text}`;
  const cues = browserOperatorCartSuccessCueDefinitions
    .filter((definition) => definition.pattern.test(haystack))
    .map((definition) => definition.key);
  const subtotalMatch = haystack.match(/\bsubtotal\b[^\n$]{0,20}\$ ?(\d+(?:\.\d{1,2})?)/i);
  const quantityMatch = haystack.match(/\bquantity(?: is)?\s*(\d+)\b/i);

  return {
    cues,
    primaryCueCount: browserOperatorCartSuccessCueDefinitions.filter(
      (definition) => definition.primary && cues.includes(definition.key),
    ).length,
    subtotalToken: subtotalMatch?.[1] ?? null,
    quantityToken: quantityMatch?.[1] ?? null,
  };
};

const hasFreshBrowserOperatorCartSignals = (
  currentSignals: BrowserOperatorCartSuccessSignalState,
  previousSignals: BrowserOperatorCartSuccessSignalState | null,
) => {
  if (!previousSignals) {
    return currentSignals.cues.length > 0;
  }

  if (currentSignals.cues.some((cue) => !previousSignals.cues.includes(cue))) {
    return true;
  }

  if (
    currentSignals.subtotalToken &&
    previousSignals.subtotalToken &&
    currentSignals.subtotalToken !== previousSignals.subtotalToken
  ) {
    return true;
  }

  if (
    currentSignals.quantityToken &&
    previousSignals.quantityToken &&
    currentSignals.quantityToken !== previousSignals.quantityToken
  ) {
    return true;
  }

  return false;
};

const formatBrowserOperatorCartCueList = (cues: BrowserOperatorCartSuccessCueKey[]) =>
  browserOperatorCartSuccessCueDefinitions
    .filter((definition) => cues.includes(definition.key))
    .map((definition) => definition.label)
    .join(', ');

const extractBrowserOperatorCartCount = (title: string, text: string) => {
  const haystack = `${title}\n${text}`;
  const cartMatch =
    haystack.match(/\bcart\b[^\d]{0,6}(\d{1,2})\b/i) ??
    haystack.match(/\b(\d{1,2})\s+items?\s+in\s+cart\b/i);
  if (!cartMatch?.[1]) {
    return null;
  }

  const value = Number(cartMatch[1]);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
};

const buildShoppingPurchaseStateSnapshot = (
  observation: BrowserOperatorObservation | null,
): BrowserTaskPurchaseStateSnapshot | null => {
  if (!observation) {
    return null;
  }

  const cartSignals = getBrowserOperatorCartSignalState(observation.title, observation.text);
  const actionKinds = Array.from(
    new Set(
      (observation.productPageActionCandidates ?? [])
        .filter((candidate) => candidate.buyBoxRegion !== 'related_item' && candidate.kind !== 'unknown')
        .map((candidate) => candidate.kind),
    ),
  );

  return {
    cartCount: extractBrowserOperatorCartCount(observation.title, observation.text),
    subtotalToken: cartSignals.subtotalToken,
    quantityToken: cartSignals.quantityToken,
    cartSuccessCues: cartSignals.cues.map(
      (cue) => browserOperatorCartSuccessCueDefinitions.find((definition) => definition.key === cue)?.label || cue,
    ),
    actionKinds,
    primaryActionKind: actionKinds[0] ?? null,
  };
};

const getProductPageActionCandidateSelector = (candidate: BrowserTaskProductPageActionCandidate | null) => {
  if (!candidate) {
    return null;
  }

  if (typeof candidate.selector === 'string' && candidate.selector.trim().length > 0) {
    return candidate.selector.trim();
  }

  return buildBrowserOperatorHrefSelector(candidate.href);
};

const isButtonLikeProductPageActionCandidate = (candidate: BrowserTaskProductPageActionCandidate | null) =>
  candidate?.controlType === 'button' ||
  candidate?.controlType === 'input_submit' ||
  candidate?.controlType === 'input_button' ||
  candidate?.controlType === 'role_button';

const getProductPageActionRegionRank = (value: BrowserTaskProductPageActionRegion) =>
  value === 'primary' ? 4 : value === 'sticky' ? 3 : value === 'modal' ? 2 : value === 'unknown' ? 1 : 0;

const getProductPageActionSourcePassRank = (value: BrowserTaskProductPageActionSourcePass) =>
  value === 'strict-buybox' ? 2 : 1;

const getProductPageActionControlTypeRank = (value: BrowserTaskProductPageActionControlType) =>
  value === 'input_submit' || value === 'input_button'
    ? 4
    : value === 'button'
      ? 3
      : value === 'role_button'
        ? 2
        : value === 'anchor'
          ? 1
          : 0;

const hasVariantOrOptionRequirementSignals = (observation: BrowserOperatorObservation | null) =>
  /\b(select|choose)\b[\s\S]{0,60}\b(size|color|style|configuration|option|fit)\b|\bsee all buying options\b|\bcurrently unavailable\b/i.test(
    cleanBrowserOperatorText(observation?.text || ''),
  );

const rankTrustedProductPageActionCandidate = (candidate: BrowserTaskProductPageActionCandidate) =>
  getProductPageActionRegionRank(candidate.buyBoxRegion) * 100 +
  getProductPageActionSourcePassRank(candidate.sourcePass) * 20 +
  Math.min(candidate.buyBoxSignals.length, 5) * 6 +
  getProductPageActionControlTypeRank(candidate.controlType) * 4 +
  candidate.confidence;

const isTrustedProductPageActionCandidate = (
  candidate: BrowserTaskProductPageActionCandidate | null,
  intendedKind: BrowserTaskProductPageActionKind,
) => {
  if (!candidate) {
    return false;
  }

  const safeSelector = getProductPageActionCandidateSelector(candidate);
  if (!safeSelector || candidate.disabled || candidate.blockedReason) {
    return false;
  }

  if (candidate.kind !== intendedKind) {
    return false;
  }

  if (candidate.buyBoxRegion === 'related_item') {
    return false;
  }

  const buttonLike = isButtonLikeProductPageActionCandidate(candidate);
  const signalCount = candidate.buyBoxSignals.length;

  if (candidate.buyBoxRegion === 'primary') {
    return candidate.confidence >= 0.55;
  }

  if (candidate.buyBoxRegion === 'sticky') {
    return candidate.confidence >= 0.62 && (buttonLike || signalCount >= 2);
  }

  if (candidate.buyBoxRegion === 'modal') {
    return candidate.confidence >= 0.7 && signalCount >= 2;
  }

  return (
    buttonLike &&
    candidate.confidence >= 0.68 &&
    (candidate.sourcePass === 'strict-buybox' || signalCount >= 2)
  );
};

const selectTrustedProductPageActionCandidate = (
  observation: BrowserOperatorObservation | null,
  intendedKind: BrowserTaskProductPageActionKind,
): BrowserTaskProductPageActionCandidate | null => {
  const candidates = observation?.productPageActionCandidates ?? [];
  const eligibleCandidates = candidates
    .filter((candidate) => candidate.kind === intendedKind)
    .sort((left, right) => {
      return (
        rankTrustedProductPageActionCandidate(right) - rankTrustedProductPageActionCandidate(left) ||
        right.confidence - left.confidence ||
        Number(left.disabled) - Number(right.disabled)
      );
    });

  return eligibleCandidates.find((candidate) => isTrustedProductPageActionCandidate(candidate, intendedKind)) ?? null;
};

const resolveShoppingPurchaseFailureCategory = (
  observation: BrowserOperatorObservation | null,
  candidates: BrowserTaskProductPageActionCandidate[],
): { category: BrowserPurchaseFailureCategory; reason: string } => {
  if (observation && !isLikelyShoppingProductDetailUrl(observation.url)) {
    return {
      category: 'action_target_not_trusted',
      reason: 'The current page is not a trusted product-detail page for a purchase-adjacent action.',
    };
  }

  if (!candidates.length) {
    return {
      category: 'no_purchase_control_candidates',
      reason: 'I could not find any product-page purchase controls on the current product page.',
    };
  }

  const addToCartCandidates = candidates.filter((candidate) => candidate.kind === 'add_to_cart');
  const buttonLikeWithoutSelector = addToCartCandidates.find(
    (candidate) => isButtonLikeProductPageActionCandidate(candidate) && !getProductPageActionCandidateSelector(candidate),
  );
  if (buttonLikeWithoutSelector) {
    return {
      category: 'candidate_rejected_no_href_but_button_like',
      reason: 'I found a buy-box add-to-cart button, but it did not expose a selector stable enough to click safely.',
    };
  }

  if (addToCartCandidates.some((candidate) => candidate.disabled)) {
    return {
      category: hasVariantOrOptionRequirementSignals(observation)
        ? 'variant_or_option_required'
        : 'purchase_control_found_but_disabled',
      reason: hasVariantOrOptionRequirementSignals(observation)
        ? 'The product page requires a variant or option selection before add to cart is available.'
        : 'The visible add-to-cart control is present but currently disabled.',
    };
  }

  if (addToCartCandidates.length > 0 && addToCartCandidates.every((candidate) => candidate.buyBoxRegion === 'related_item')) {
    return {
      category: 'only_related_item_controls_found',
      reason: 'Only related-item, bundle, or add-all purchase controls were found on the current product page.',
    };
  }

  const unknownPrimaryLikeCandidate = candidates.find(
    (candidate) =>
      candidate.kind === 'unknown' &&
      candidate.buyBoxRegion !== 'related_item' &&
      isButtonLikeProductPageActionCandidate(candidate) &&
      (candidate.sourcePass === 'strict-buybox' || candidate.buyBoxSignals.length >= 2),
  );
  if (unknownPrimaryLikeCandidate) {
    return {
      category: 'primary_control_missing_kind_mapping',
      reason: 'I found a product-local buy-box control, but I could not map it confidently to add to cart.',
    };
  }

  if (addToCartCandidates.length > 0) {
    return {
      category: 'found_candidates_but_none_primary',
      reason: 'I found purchase controls on the product page, but none were clearly a trusted primary buy-box target.',
    };
  }

  return {
    category: 'no_purchase_control_candidates',
    reason: 'I could not resolve a trusted product-page purchase control from the current product page.',
  };
};

const isJunkShoppingHref = (href: string | null) => {
  const normalizedHref = cleanBrowserOperatorText(href || '').toLowerCase();
  if (!normalizedHref) {
    return true;
  }
  if (
    normalizedHref === '#' ||
    normalizedHref.startsWith('#') ||
    normalizedHref.startsWith('javascript:') ||
    /void\s*\(\s*0\s*\)/i.test(normalizedHref)
  ) {
    return true;
  }

  const parsed = tryParseBrowserOperatorUrl(normalizedHref);
  if (!parsed) {
    return true;
  }

  return parsed.protocol !== 'http:' && parsed.protocol !== 'https:';
};

const isJunkShoppingSelector = (selector: string | null) => {
  const normalizedSelector = cleanBrowserOperatorText(selector || '').toLowerCase();
  if (!normalizedSelector) {
    return true;
  }

  return (
    normalizedSelector.includes('javascript:') ||
    /void\s*\(\s*0\s*\)/i.test(normalizedSelector) ||
    normalizedSelector === '#' ||
    normalizedSelector.includes('href="#')
  );
};

const isBadShoppingCandidateText = (value: string) => {
  const normalized = cleanBrowserOperatorText(value).toLowerCase();
  if (!normalized) {
    return true;
  }
  if (normalized.length < 10) {
    return true;
  }
  if (browserOperatorShoppingBadgeLabels.has(normalized)) {
    return true;
  }
  if (browserOperatorShoppingMetaOnlyPattern.test(normalized)) {
    return true;
  }
  if (
    normalized.split(/\s+/).length <= 4 &&
    browserOperatorShoppingBadgePattern.test(normalized)
  ) {
    return true;
  }
  if (/^\$ ?\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return true;
  }
  if (/^\d+(?:\.\d+)?\s*(?:star|stars|ratings?|reviews?)$/.test(normalized)) {
    return true;
  }
  return false;
};

const hasMeaningfulShoppingTitle = (value: string) => {
  const normalized = cleanBrowserOperatorText(value);
  if (!normalized || isBadShoppingCandidateText(normalized)) {
    return false;
  }

  const titleTokens = tokenizeBrowserOperatorText(normalized);
  return titleTokens.length >= 2 && normalized.length >= 10 && normalized.length <= 220;
};

const hasShoppingProductContextSignals = (
  contextText: string | null | undefined,
  priceText: string | null | undefined,
) => {
  const normalizedContext = cleanBrowserOperatorText(contextText || '').toLowerCase();
  return (
    Boolean(priceText) ||
    /\$ ?\d/.test(normalizedContext) ||
    /\b(star|stars|ratings?|reviews?|prime|delivery|in stock|returns?)\b/i.test(normalizedContext)
  );
};

const buildBrowserOperatorHrefSelector = (href: string | null) => {
  if (!href || isJunkShoppingHref(href) || isLikelyShoppingResultsOrNavigationUrl(href)) {
    return null;
  }

  const parsed = tryParseBrowserOperatorUrl(href);
  if (!parsed) {
    return null;
  }

  const fragment = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : href;
  const normalizedFragment = fragment.trim();
  if (!normalizedFragment) {
    return null;
  }

  const escaped = normalizedFragment.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `a[href*="${escaped}"]`;
};

const buildShoppingResultTargetFromCandidate = (
  candidate: BrowserTaskResultCandidate,
  reason: string,
): BrowserTaskSelectedResultTarget => ({
  title: candidate.text,
  selector: candidate.selector,
  href: candidate.href,
  ordinal: candidate.ordinal,
  candidateKind: candidate.candidateKind,
  priceText: candidate.priceText,
  reason,
});

const isSafeShoppingResultTarget = (target: BrowserTaskSelectedResultTarget | null) => {
  if (!target) {
    return false;
  }

  const safeSelector =
    typeof target.selector === 'string' && target.selector.trim().length > 0 && !isJunkShoppingSelector(target.selector);
  const safeHref = !isJunkShoppingHref(target.href);
  const trustedHref = safeHref && target.href ? isLikelyShoppingProductDetailUrl(target.href) : false;
  const trustedSelector = safeSelector && safeHref && target.href ? !isLikelyShoppingResultsOrNavigationUrl(target.href) : false;

  return (
    target.candidateKind === 'product' &&
    hasMeaningfulShoppingTitle(target.title) &&
    (trustedHref || trustedSelector) &&
    (safeSelector || Boolean(buildBrowserOperatorHrefSelector(target.href)))
  );
};

const isProductLikeShoppingCandidate = (candidate: BrowserTaskResultCandidate) =>
  candidate.candidateKind === 'product' &&
  hasMeaningfulShoppingTitle(candidate.text) &&
  !isJunkShoppingHref(candidate.href) &&
  !isJunkShoppingSelector(candidate.selector) &&
  !isLikelyShoppingResultsOrNavigationUrl(candidate.href || '') &&
  (
    (candidate.href ? isLikelyShoppingProductDetailUrl(candidate.href) : false) ||
    hasShoppingProductContextSignals(candidate.contextText, candidate.priceText)
  );

const parseVisibleShoppingOptionsFromCandidates = (
  query: string,
  observation: BrowserOperatorObservation | null,
): BrowserShoppingOption[] => {
  const candidates = observation?.resultCandidates ?? [];
  const options: BrowserShoppingOption[] = [];
  const seenTitles = new Set<string>();

  for (const candidate of candidates) {
    const title = cleanBrowserOperatorText(candidate.text);
    if (
      !title ||
      title.length < 8 ||
      looksLikeVisibleResultNoise(title, query) ||
      !isProductLikeShoppingCandidate(candidate)
    ) {
      continue;
    }

    const normalizedTitle = title.toLowerCase();
    if (seenTitles.has(normalizedTitle)) {
      continue;
    }
    seenTitles.add(normalizedTitle);

    const priceText =
      candidate.priceText ||
      (typeof candidate.contextText === 'string'
        ? candidate.contextText.match(/\$ ?\d+(?:\.\d{1,2})?/)?.[0] ?? null
        : null);

    options.push({
      title,
      priceText,
      priceValue: parseBrowserOperatorPriceValue(priceText),
      context: cleanBrowserOperatorText(candidate.contextText || title),
      candidateKind: candidate.candidateKind,
      target: buildShoppingResultTargetFromCandidate(candidate, 'candidate extracted from visible product results'),
    });
  }

  return options.slice(0, 8);
};

const parseVisibleShoppingOptionsFromText = (query: string, pageText: string): BrowserShoppingOption[] => {
  const lines = String(pageText || '')
    .split('\n')
    .map((line) => cleanBrowserOperatorText(line))
    .filter(Boolean);
  const options: BrowserShoppingOption[] = [];
  const seenTitles = new Set<string>();

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const priceMatch = line.match(/\$ ?(\d+(?:\.\d{1,2})?)/);
    if (!priceMatch) {
      continue;
    }

    const priceValue = Number(priceMatch[1]);
    const title = [...lines.slice(Math.max(0, index - 3), index)]
      .reverse()
      .find(
        (candidate) =>
          candidate.length >= 8 &&
          !/\$ ?\d/.test(candidate) &&
          !looksLikeVisibleResultNoise(candidate, query) &&
          hasMeaningfulShoppingTitle(candidate),
      );

    if (!title) {
      continue;
    }

    const normalizedTitle = title.toLowerCase();
    if (seenTitles.has(normalizedTitle)) {
      continue;
    }
    seenTitles.add(normalizedTitle);

    options.push({
      title,
      priceText: priceMatch[0],
      priceValue: Number.isFinite(priceValue) ? priceValue : null,
      context: [title, line, lines[index + 1] || ''].filter(Boolean).join(' '),
      candidateKind: 'unknown',
      target: null,
    });
  }

  return options.slice(0, 8);
};

const parseVisibleShoppingOptions = (
  query: string,
  observation: BrowserOperatorObservation | null,
) => {
  const candidates = observation?.resultCandidates ?? [];
  if (candidates.length > 0) {
    return parseVisibleShoppingOptionsFromCandidates(query, observation);
  }

  return parseVisibleShoppingOptionsFromText(query, String(observation?.text || ''));
};

const compareVisibleShoppingOptions = (
  query: string,
  options: BrowserShoppingOption[],
  priceCeilingUsd: number | null,
  requiredKeywords: string[],
  preferredKeywords: string[],
) => {
  const shortlist = options
    .filter((option) => option.target !== null && isSafeShoppingResultTarget(option.target))
    .map((option) => {
      const haystack = `${option.title} ${option.context}`.toLowerCase();
      const requiredMatches = requiredKeywords.filter((keyword) => haystack.includes(keyword.toLowerCase())).length;
      const preferredMatches = preferredKeywords.filter((keyword) => haystack.includes(keyword.toLowerCase())).length;
      const withinBudget = priceCeilingUsd === null || (option.priceValue !== null && option.priceValue <= priceCeilingUsd);
      const score =
        requiredMatches * 4 +
        preferredMatches * 2 +
        (withinBudget ? 3 : -6) +
        (option.priceValue !== null && priceCeilingUsd !== null ? Math.max(0, priceCeilingUsd - option.priceValue) / 25 : 0);

      return {
        ...option,
        score,
        withinBudget,
        reason: [
          requiredMatches ? `${requiredMatches} query signals matched` : null,
          preferredMatches ? `${preferredMatches} preference signals matched` : null,
          option.priceText ? `price ${option.priceText}` : null,
          withinBudget ? 'within stated budget' : priceCeilingUsd !== null ? 'over budget' : null,
        ]
          .filter(Boolean)
          .join(', '),
      };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);

  const winner = shortlist[0] ?? null;
  return {
    shortlist,
    selectedResultText: winner?.title ?? null,
    selectedResultReason: winner?.reason ?? null,
    selectedResultTarget:
      winner?.target
        ? {
            ...winner.target,
            reason: winner.reason,
          }
        : winner
          ? {
              title: winner.title,
              selector: null,
              href: null,
              ordinal: null,
              candidateKind: winner.candidateKind,
              priceText: winner.priceText,
              reason: winner.reason,
            }
          : null,
  };
};

const extractTargetedPageInfo = (query: string, observation: BrowserOperatorObservation | null) => {
  const queryTokens = tokenizeBrowserOperatorText(query);
  const titleText = cleanBrowserOperatorText(observation?.title || '');
  const lines = String(observation?.text || '')
    .split('\n')
    .map((line) => cleanBrowserOperatorText(line))
    .filter((line) => line.length >= 10);

  const scored = lines
    .map((line) => ({
      line,
      score: queryTokens.reduce((total, token) => total + (line.toLowerCase().includes(token) ? 1 : 0), 0),
    }))
    .filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);

  const snippets = scored.map((candidate) => candidate.line);
  const summary =
    snippets.find((snippet) => snippet.toLowerCase() !== titleText.toLowerCase()) ||
    snippets[0] ||
    titleText;

  return {
    summary,
    snippets,
    title: observation?.title ?? '',
    url: observation?.url ?? '',
  };
};

const buildBrowserTaskFinalSummary = (task: BrowserOperatorTaskState, run: BrowserTaskRun) => {
  if (task.finalSummary) {
    return task.finalSummary;
  }

  const extractInfoOutput =
    [...run.steps].reverse().find((step) => step.kind === 'extract-info' && step.status === 'completed')?.output ?? null;
  if (typeof (extractInfoOutput as { summary?: unknown } | null)?.summary === 'string') {
    return String((extractInfoOutput as { summary: string }).summary);
  }

  if (task.capturedArtifact?.selectedTitle) {
    return task.capturedArtifact.selectedTitle;
  }

  if (task.selectedResultTarget?.title) {
    return task.selectedResultTarget.title;
  }

  if (task.selectedResultText) {
    return task.selectedResultText;
  }

  return null;
};

type ResolvedShoppingProductActionTarget = {
  candidate: BrowserTaskProductPageActionCandidate | null;
  selector: string | null;
  validationPassed: boolean;
  validationReason: string;
  validationCategory: BrowserPurchaseFailureCategory | null;
  purchaseStateBefore: BrowserTaskPurchaseStateSnapshot | null;
};

const resolveShoppingProductPageActionTarget = (
  task: BrowserOperatorTaskState,
  step: Extract<BrowserTaskRunStep, { kind: 'prepare-side-effect' }>,
): ResolvedShoppingProductActionTarget => {
  const purchaseStateBefore = buildShoppingPurchaseStateSnapshot(task.lastObservation);
  const candidates = task.lastObservation?.productPageActionCandidates ?? [];
  const candidate = selectTrustedProductPageActionCandidate(task.lastObservation, 'add_to_cart');
  const selector = getProductPageActionCandidateSelector(candidate);

  if (!task.lastObservation || !isLikelyShoppingProductDetailUrl(task.lastObservation.url)) {
    return {
      candidate: null,
      selector: null,
      validationPassed: false,
      validationReason: 'The current page is not a trusted product-detail page for a purchase-adjacent action.',
      validationCategory: 'action_target_not_trusted',
      purchaseStateBefore,
    };
  }

  if (candidate && selector) {
    return {
      candidate,
      selector,
      validationPassed: true,
      validationReason:
        candidate.buyBoxRegion === 'primary'
          ? 'Resolved a trusted primary buy-box purchase control on the product page.'
          : 'Resolved a trusted product-page purchase control on the product page.',
      validationCategory: null,
      purchaseStateBefore,
    };
  }

  const failure = resolveShoppingPurchaseFailureCategory(task.lastObservation, candidates);
  return {
    candidate: null,
    selector: null,
    validationPassed: false,
    validationReason: failure.reason,
    validationCategory: failure.category,
    purchaseStateBefore,
  };
};

const buildResolvedShoppingCommitPreconditions = (
  task: BrowserOperatorTaskState,
  resolvedTarget: ResolvedShoppingProductActionTarget,
): BrowserActionPrecondition[] => {
  const baseConditions = buildDefaultBrowserActionPreconditions(
    {
      key: 'prepare-side-effect',
      kind: 'prepare-side-effect',
      label: 'Prepare the side effect',
      description: 'Prepare the trusted shopping side effect.',
      successCriteria: 'Prepare the side effect.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: true,
      approvalReason: null,
      pendingActionSummary: null,
      verification: null,
      params: {
        actionType: 'browser-click',
        actionPayload: {},
      },
    },
    'FinancialOrPurchase',
  );
  const observation = task.lastObservation;
  const domainMatches =
    !task.targetDomain ||
    (typeof observation?.url === 'string' && observation.url.toLowerCase().includes(task.targetDomain.toLowerCase()));
  const pageKindMatches = Boolean(observation?.url && isLikelyShoppingProductDetailUrl(observation.url));
  const trustedTargetExists = Boolean(resolvedTarget.candidate);
  const selectorExists = Boolean(resolvedTarget.selector);
  const selectorEnabled = Boolean(resolvedTarget.candidate && !resolvedTarget.candidate.disabled);
  const variantsResolved = resolvedTarget.validationCategory !== 'variant_or_option_required';

  let nextConditions = withBrowserActionPreconditionStatus(
    baseConditions,
    'domain_matches_target',
    domainMatches ? 'passed' : 'failed',
    domainMatches ? 'The current page remains on the expected shopping domain.' : 'The current page no longer matches the expected shopping domain.',
  );
  nextConditions = withBrowserActionPreconditionStatus(
    nextConditions,
    'page_kind_matches',
    pageKindMatches ? 'passed' : 'failed',
    pageKindMatches ? 'The current page is still a likely product-detail page.' : 'The current page is no longer a trusted product-detail page.',
  );
  nextConditions = withBrowserActionPreconditionStatus(
    nextConditions,
    'trusted_target_exists',
    trustedTargetExists ? 'passed' : 'failed',
    trustedTargetExists
      ? 'A trusted product-local purchase control was resolved.'
      : resolvedTarget.validationReason || 'No trusted product-local purchase control could be resolved.',
  );
  nextConditions = withBrowserActionPreconditionStatus(
    nextConditions,
    'selector_exists',
    selectorExists ? 'passed' : 'failed',
    selectorExists ? 'The trusted action has a concrete browser selector.' : 'The trusted action could not be expressed as a browser selector.',
  );
  nextConditions = withBrowserActionPreconditionStatus(
    nextConditions,
    'selector_enabled',
    selectorEnabled ? 'passed' : 'failed',
    selectorEnabled
      ? 'The trusted purchase control is not marked disabled.'
      : resolvedTarget.candidate?.blockedReason || 'The trusted purchase control is disabled or unavailable.',
  );
  nextConditions = withBrowserActionPreconditionStatus(
    nextConditions,
    'variants_resolved',
    variantsResolved ? 'passed' : 'failed',
    variantsResolved
      ? 'The product page does not show unresolved variant requirements.'
      : resolvedTarget.validationReason || 'The product page still requires a variant or option selection.',
  );

  return nextConditions;
};

const buildResolvedShoppingCommitPostconditions = (): BrowserActionPostcondition[] =>
  buildDefaultBrowserActionPostconditions(
    {
      key: 'prepare-side-effect',
      kind: 'prepare-side-effect',
      label: 'Prepare the side effect',
      description: 'Prepare the trusted shopping side effect.',
      successCriteria: 'Prepare the side effect.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: true,
      approvalReason: null,
      pendingActionSummary: null,
      verification: null,
      params: {
        actionType: 'browser-click',
        actionPayload: {},
      },
    },
    'FinancialOrPurchase',
  );

const createBrowserTaskExecutionState = (
  assistantId: string,
  prompt: string,
  compilation: BrowserOperatorTaskCompilation,
  workspaceId: string | null,
  retrievedProjectExamples: RetrievedProjectExampleLink[] = [],
  retrievedProjectExamplesAt: string | null = retrievedProjectExamples.length ? nowIso() : null,
  skillExecution: BrowserSkillExecutionSummary | null = null,
  skillHealthCheckContext: BrowserSkillHealthCheckContext | null = null,
): BrowserOperatorTaskState => {
  const createdAt = nowIso();
  const nextTask = {
    id: createId('browser-task'),
    assistantId,
    prompt,
    summary: compilation.summary,
    normalizedGoal: compilation.normalizedGoal,
    sourceSite: compilation.sourceSite,
    sourceGoal: compilation.sourceGoal,
    targetDomain: compilation.targetDomain,
    query: compilation.query,
    selectionContext: cleanBrowserOperatorText(compilation.selectionContext || prompt || compilation.query),
    constraints: compilation.constraints,
    assumptions: compilation.assumptions,
    createdAt,
    retrievedProjectExamples,
    retrievedProjectExamplesAt,
    steps: compilation.steps,
    previewCommands: compilation.previewCommands,
    currentSubgoal: compilation.steps[0]?.label ?? null,
    approvalReason: null,
    pendingActionSummary: null,
    pendingApprovalAction: null,
    lastRecoveryNote: null,
    finalSummary: null,
    lastObservation: null,
    selectedResultText: null,
    selectedResultReason: null,
    selectedResultTarget: null,
    capturedArtifact: null,
    fallbackCounts: {},
    skillExecution,
    skillHealthCheckContext,
    shoppingIntent: compilation.shoppingIntent,
  } satisfies Omit<BrowserOperatorTaskState, 'taskIR'>;

  return {
    ...nextTask,
    taskIR: buildBrowserTaskIR(nextTask, workspaceId),
  };
};

const getBrowserTaskStepByKey = (
  run: Pick<BrowserTaskRun, 'steps'>,
  stepKey: string | null,
) => (stepKey ? run.steps.find((step) => step.key === stepKey) ?? null : null);

const getCurrentBrowserTaskStep = (run: Pick<BrowserTaskRun, 'steps' | 'currentStepKey'>) =>
  getBrowserTaskStepByKey(run, run.currentStepKey) ?? getNextRunnableBrowserTaskRunStep(run as BrowserTaskRun);

const getBrowserTaskStepActionType = (
  step: BrowserTaskRunStep,
): ActionType | null => {
  switch (step.kind) {
    case 'navigate':
    case 'search-query':
      return 'browser-go-to-url';
    case 'extract-results':
    case 'inspect-page':
    case 'verify-result':
    case 'verify-page':
      return 'browser-read-page';
    case 'open-result':
    case 'prepare-side-effect':
      return 'browser-click';
    case 'rank-results':
    case 'select-result':
    case 'extract-info':
    case 'compare-options':
    case 'capture-structured-output':
      return null;
    default:
      return null;
  }
};

const getBrowserOperatorSelectedResultLabel = (
  task: Pick<BrowserOperatorTaskState, 'selectedResultText' | 'selectedResultTarget'>,
) => task.selectedResultTarget?.title || task.selectedResultText || '';

const getShoppingResultOpenSelector = (target: BrowserTaskSelectedResultTarget | null) => {
  if (!target) {
    return null;
  }

  if (
    typeof target.selector === 'string' &&
    target.selector.trim().length > 0 &&
    !isJunkShoppingSelector(target.selector)
  ) {
    return target.selector.trim();
  }

  return buildBrowserOperatorHrefSelector(target.href);
};

const buildBrowserActionForStep = (
  task: BrowserOperatorTaskState,
  step: BrowserTaskRunStep,
): BrowserOperatorActionPlan | null => {
  const queryLabel = quoteBrowserOperatorLabel(task.query);
  const actionType = getBrowserTaskStepActionType(step);
  if (!actionType) {
    return null;
  }

  const effectType = step.effectType || getBrowserEffectTypeForStepDefinition(step, task);
  const progressLabel = step.description || step.label;
  const completedLabel = step.successCriteria || `${step.label} completed.`;
  const failureLabel = `Failed while ${step.label.toLowerCase()}.`;

  switch (step.kind) {
    case 'navigate':
      return {
        stepKey: step.key,
        type: actionType,
        payload: { url: step.params.url },
        progressLabel,
        completedLabel,
        failureLabel,
        effectType,
        actionSpec: buildInitialBrowserActionSpec(task, step, effectType, { url: step.params.url }),
        preconditions: buildDefaultBrowserActionPreconditions(step, effectType),
        postconditions: buildDefaultBrowserActionPostconditions(step, effectType),
      };
    case 'search-query':
      return {
        stepKey: step.key,
        type: actionType,
        payload: { url: step.params.url },
        progressLabel:
          step.params.site === 'google'
            ? `Searching Google for ${queryLabel}`
            : step.params.site === 'shopping'
              ? `Searching the shopping site for ${queryLabel}`
              : `Searching YouTube for ${queryLabel}`,
        completedLabel,
        failureLabel,
        effectType,
        actionSpec: buildInitialBrowserActionSpec(task, step, effectType, { url: step.params.url }),
        preconditions: buildDefaultBrowserActionPreconditions(step, effectType),
        postconditions: buildDefaultBrowserActionPostconditions(step, effectType),
      };
    case 'extract-results':
    case 'inspect-page':
    case 'verify-result':
    case 'verify-page':
      return {
        stepKey: step.key,
        type: actionType,
        payload: {},
        progressLabel,
        completedLabel,
        failureLabel,
        effectType,
        actionSpec: buildInitialBrowserActionSpec(task, step, effectType, {}),
        preconditions: buildDefaultBrowserActionPreconditions(step, effectType),
        postconditions: buildDefaultBrowserActionPostconditions(step, effectType),
        suppressReadFollowUp: true,
      };
    case 'open-result':
      if (step.params.site === 'shopping') {
        const targetLabel = getBrowserOperatorSelectedResultLabel(task);
        const safeTargetSelector = getShoppingResultOpenSelector(task.selectedResultTarget);
        if (!targetLabel || !isSafeShoppingResultTarget(task.selectedResultTarget) || !safeTargetSelector) {
          return null;
        }

        return {
          stepKey: step.key,
          type: actionType,
          payload: { selector: safeTargetSelector },
          progressLabel,
          completedLabel: `Opened ${quoteBrowserOperatorLabel(targetLabel)} from the visible shopping results.`,
          failureLabel,
          effectType,
          actionSpec: buildInitialBrowserActionSpec(task, step, effectType, { selector: safeTargetSelector }),
          preconditions: buildDefaultBrowserActionPreconditions(step, effectType),
          postconditions: buildDefaultBrowserActionPostconditions(step, effectType),
        };
      }

      if (!task.selectedResultText) {
        return null;
      }
      return {
        stepKey: step.key,
        type: actionType,
        payload: { selector: `text=${task.selectedResultText}` },
        progressLabel,
        completedLabel,
        failureLabel,
        effectType,
        actionSpec: buildInitialBrowserActionSpec(task, step, effectType, { selector: `text=${task.selectedResultText}` }),
        preconditions: buildDefaultBrowserActionPreconditions(step, effectType),
        postconditions: buildDefaultBrowserActionPostconditions(step, effectType),
      };
    case 'prepare-side-effect':
      if (task.sourceSite === 'shopping') {
        const resolvedTarget = resolveShoppingProductPageActionTarget(
          task,
          step as Extract<BrowserTaskRunStep, { kind: 'prepare-side-effect' }>,
        );
        if (!resolvedTarget.validationPassed || !resolvedTarget.selector) {
          return null;
        }

        const payload = {
          ...step.params.actionPayload,
          selector: resolvedTarget.selector,
          _operatorResolvedProductAction: resolvedTarget.candidate,
          _operatorValidationPassed: resolvedTarget.validationPassed,
          _operatorValidationReason: resolvedTarget.validationReason,
          _operatorValidationCategory: resolvedTarget.validationCategory,
          _operatorPurchaseStateBefore: resolvedTarget.purchaseStateBefore,
        };
        const actionSpec: BrowserActionSpec = {
          ...(buildInitialBrowserActionSpec(task, step, effectType, payload) as BrowserActionSpec),
          selector: resolvedTarget.selector,
          confidence: resolvedTarget.candidate?.confidence ?? null,
          source: 'trusted-pdp-resolver',
          intendedOutcome: step.pendingActionSummary || step.successCriteria || step.label,
        };

        return {
          stepKey: step.key,
          type: step.params.actionType,
          payload,
          progressLabel,
          completedLabel,
          failureLabel,
          effectType,
          actionSpec,
          preconditions: buildResolvedShoppingCommitPreconditions(task, resolvedTarget),
          postconditions: buildResolvedShoppingCommitPostconditions(),
          requiresApproval: step.requiresApproval || isCommitManagedBrowserEffect(effectType),
          approvalReason: step.approvalReason,
          pendingActionSummary:
            task.pendingActionSummary ||
            step.pendingActionSummary ||
            `Ready to continue with ${
              getBrowserOperatorSelectedResultLabel(task)
                ? quoteBrowserOperatorLabel(getBrowserOperatorSelectedResultLabel(task))
                : 'the selected browser step'
            }.`,
        };
      }

      return {
        stepKey: step.key,
        type: step.params.actionType,
        payload: { ...step.params.actionPayload },
        progressLabel,
        completedLabel,
        failureLabel,
        effectType,
        actionSpec: buildInitialBrowserActionSpec(task, step, effectType, step.params.actionPayload),
        preconditions: buildDefaultBrowserActionPreconditions(step, effectType),
        postconditions: buildDefaultBrowserActionPostconditions(step, effectType),
        requiresApproval: step.requiresApproval || isCommitManagedBrowserEffect(effectType),
        approvalReason: step.approvalReason,
        pendingActionSummary:
          task.pendingActionSummary ||
          step.pendingActionSummary ||
          `Ready to continue with ${
            getBrowserOperatorSelectedResultLabel(task)
              ? quoteBrowserOperatorLabel(getBrowserOperatorSelectedResultLabel(task))
              : 'the selected browser step'
          }.`,
      };
    default:
      return null;
  }
};

const applyBrowserTaskPlanContext = (
  task: BrowserOperatorTaskState,
  step: BrowserTaskRunStep | null,
  plan: BrowserOperatorActionPlan | null,
): BrowserOperatorTaskState => ({
  ...task,
  currentSubgoal: step?.label ?? task.currentSubgoal,
  approvalReason: plan?.requiresApproval ? plan.approvalReason ?? null : null,
  pendingActionSummary: plan?.requiresApproval ? plan.pendingActionSummary ?? null : null,
  pendingApprovalAction: null,
  taskIR: plan ? applyBrowserTaskIRActionPlan(task.taskIR, plan) : task.taskIR,
});

type BrowserOperatorCompletionCheck = {
  verification: BrowserTaskRunStep['verification'];
  checkLabel: string;
  successLabel: string;
  failureLabel: string;
  fallbackStepKey: string | null;
  retryLimit: number;
};

const createBrowserOperatorObservation = (
  input:
    | Partial<{
        title: string;
        url: string;
        text: string;
        readyState: string | null;
        resultCandidates: BrowserTaskResultCandidate[];
        productPageActionCandidates: BrowserTaskProductPageActionCandidate[];
      }>
    | null
    | undefined,
): BrowserOperatorObservation | null => {
  const title = String(input?.title || '');
  const url = String(input?.url || '');
  const text = String(input?.text || '');
  if (!title && !url && !text) {
    return null;
  }
  return {
    title,
    url,
    text,
    capturedAt: nowIso(),
    readyState:
      typeof input?.readyState === 'string' && input.readyState.trim().length > 0 ? input.readyState.trim() : null,
    resultCandidates: normalizeBrowserTaskResultCandidates(input?.resultCandidates),
    productPageActionCandidates: normalizeBrowserTaskProductPageActionCandidates(input?.productPageActionCandidates),
  };
};

const getBrowserOperatorResultObservation = (result: { meta?: any }) =>
  createBrowserOperatorObservation(
    result.meta?.page
      ? {
          title: String(result.meta.page?.title || ''),
          url: String(result.meta.page?.url || ''),
          text: String(result.meta.page?.text || ''),
          readyState: typeof result.meta.page?.readyState === 'string' ? result.meta.page.readyState : null,
          resultCandidates: Array.isArray(result.meta.page?.resultCandidates) ? result.meta.page.resultCandidates : [],
          productPageActionCandidates: Array.isArray(result.meta.page?.productPageActionCandidates)
            ? result.meta.page.productPageActionCandidates
            : [],
        }
      : result.meta?.browserBridge
        ? {
            title: String(result.meta.browserBridge?.pageTitle || ''),
            url: String(result.meta.browserBridge?.pageUrl || ''),
            text: '',
            readyState: null,
            resultCandidates: [],
            productPageActionCandidates: [],
          }
        : null,
  );

const tryParseBrowserOperatorUrl = (value: string) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const normalizeComparableBrowserOperatorUrl = (value: string) => {
  const parsed = tryParseBrowserOperatorUrl(value);
  if (!parsed) {
    return cleanBrowserOperatorText(value).toLowerCase();
  }
  parsed.hash = '';
  return parsed.toString().replace(/\/$/, '').toLowerCase();
};

const isGoogleHost = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed) {
    return false;
  }
  return /^([a-z0-9-]+\.)*google\./i.test(parsed.hostname);
};

const isGoogleResultsUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed || !isGoogleHost(urlValue)) {
    return false;
  }
  return parsed.pathname === '/search' || parsed.searchParams.has('q');
};

const isGoogleHomeUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed || !isGoogleHost(urlValue)) {
    return false;
  }
  return parsed.pathname === '/' || parsed.pathname === '';
};

const isYouTubeHost = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed) {
    return false;
  }
  return /(^|\.)youtube\.com$/i.test(parsed.hostname) || /^youtu\.be$/i.test(parsed.hostname);
};

const isYouTubeResultsUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed || !isYouTubeHost(urlValue)) {
    return false;
  }
  return parsed.pathname === '/results';
};

const isYouTubeHomeUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed || !isYouTubeHost(urlValue)) {
    return false;
  }
  return parsed.pathname === '/' || parsed.pathname === '';
};

const isYouTubeWatchLikeUrl = (urlValue: string) => {
  const parsed = tryParseBrowserOperatorUrl(urlValue);
  if (!parsed) {
    return false;
  }
  if (/^youtu\.be$/i.test(parsed.hostname)) {
    return true;
  }
  if (!isYouTubeHost(urlValue)) {
    return false;
  }
  return (
    parsed.pathname === '/watch' ||
    parsed.pathname.startsWith('/shorts/') ||
    parsed.pathname.startsWith('/live/') ||
    parsed.pathname.startsWith('/clip/')
  );
};

const getBrowserOperatorCompletionCheck = (
  task: BrowserOperatorTaskState,
  step: BrowserTaskRunStep | null,
): BrowserOperatorCompletionCheck | null => {
  if (!step?.verification) {
    return null;
  }

  const selectedResultLabel = getBrowserOperatorSelectedResultLabel(task);
  const selectedLabel = selectedResultLabel
    ? quoteBrowserOperatorLabel(selectedResultLabel)
    : '"the selected result"';
  const fallbackStepKey = step.fallbackStepKey ?? null;
  const retryLimit =
    typeof step.maxAttempts === 'number' && Number.isFinite(step.maxAttempts)
      ? Math.max(1, Math.floor(step.maxAttempts))
      : typeof (step.params as { retryLimit?: unknown }).retryLimit === 'number'
        ? Math.max(1, Math.floor((step.params as { retryLimit: number }).retryLimit))
        : 1;
  const expectedDomain =
    step.verification.kind === 'page-cues' && typeof step.verification.expectedDomain === 'string'
      ? step.verification.expectedDomain.trim().toLowerCase()
      : '';

  return {
    verification: step.verification,
    checkLabel: `Checking ${step.label.toLowerCase()}.`,
    successLabel:
      step.kind === 'navigate' && expectedDomain
        ? `Confirmed the browser is on ${expectedDomain}.`
        : step.kind === 'verify-page' || step.kind === 'verify-result'
          ? `Confirmed ${selectedLabel} is open.`
          : step.successCriteria,
    failureLabel:
      step.kind === 'navigate' && expectedDomain
        ? `I could not verify that the browser reached ${expectedDomain}.`
        : step.kind === 'verify-page' || step.kind === 'verify-result'
          ? `I could not verify that ${selectedLabel} is open.`
          : `I could not verify ${step.label.toLowerCase()}.`,
    fallbackStepKey,
    retryLimit,
  };
};

const evaluateBrowserOperatorExpectation = (
  verification: BrowserOperatorCompletionCheck['verification'],
  observation: BrowserOperatorObservation | null,
  previousObservation: BrowserOperatorObservation | null,
  stepOutput: BrowserTaskRunStep['output'] = null,
) => {
  if (!verification) {
    return { success: true, note: 'No verification required.' };
  }

  if (verification.kind === 'structured-output') {
    const minimumItems =
      typeof verification.minimumItems === 'number' && Number.isFinite(verification.minimumItems)
        ? Math.max(1, Math.floor(verification.minimumItems))
        : 1;

    switch (verification.outputType) {
      case 'ranked-selection':
        return {
          success:
            Boolean((stepOutput as { selectedResultText?: unknown } | null)?.selectedResultText) &&
            Boolean((stepOutput as { selectedResultReason?: unknown } | null)?.selectedResultReason),
          note: 'Ranked selection output is present.',
        };
      case 'extracted-info': {
        const itemCount =
          Array.isArray((stepOutput as { items?: unknown[] } | null)?.items)
            ? ((stepOutput as { items: unknown[] }).items.length ?? 0)
            : typeof (stepOutput as { summary?: unknown } | null)?.summary === 'string'
              ? 1
              : 0;
        return {
          success: itemCount >= minimumItems,
          note: itemCount >= minimumItems ? 'Extracted info output is present.' : 'Extracted info output is missing.',
        };
      }
      case 'compared-options': {
        const itemCount =
          Array.isArray((stepOutput as { shortlist?: unknown[] } | null)?.shortlist)
            ? ((stepOutput as { shortlist: unknown[] }).shortlist.length ?? 0)
            : 0;
        return {
          success:
            itemCount >= minimumItems ||
            Boolean((stepOutput as { selectedResultText?: unknown } | null)?.selectedResultText),
          note: 'Compared options output is present.',
        };
      }
      case 'captured-artifact':
        return {
          success: (stepOutput as { kind?: unknown } | null)?.kind === 'browser-captured-result',
          note: 'Captured artifact output is present.',
        };
      default:
        return { success: false, note: 'Unsupported structured verification output.' };
    }
  }

  const currentUrl = String(observation?.url || '');
  const currentTitle = String(observation?.title || '');
  const currentText = String(observation?.text || '');
  const previousUrl = String(previousObservation?.url || '');
  const normalizedCurrentUrl = normalizeComparableBrowserOperatorUrl(currentUrl);
  const normalizedPreviousUrl = normalizeComparableBrowserOperatorUrl(previousUrl);
  const expectedDomain = String(verification.expectedDomain || '').toLowerCase();
  const urlIncludes = Array.isArray(verification.urlIncludes) ? verification.urlIncludes : [];
  const urlExcludes = Array.isArray(verification.urlExcludes) ? verification.urlExcludes : [];
  const titleIncludes = Array.isArray(verification.titleIncludes) ? verification.titleIncludes : [];
  const textIncludes = Array.isArray(verification.textIncludes) ? verification.textIncludes : [];
  const hasTitleSnapshot = currentTitle.trim().length > 0;
  const hasTextSnapshot = currentText.trim().length > 0;
  const hasExpectedDomain =
    !expectedDomain ||
    (() => {
      const parsed = tryParseBrowserOperatorUrl(currentUrl);
      return parsed ? parsed.hostname.replace(/^www\./i, '').toLowerCase().endsWith(expectedDomain) : false;
    })();
  const matchesRequiredUrlCues =
    urlIncludes.every((cue) => currentUrl.toLowerCase().includes(cue.toLowerCase())) &&
    urlExcludes.every((cue) => !currentUrl.toLowerCase().includes(cue.toLowerCase()));
  const titleCueMismatch =
    hasTitleSnapshot &&
    titleIncludes.length > 0 &&
    !titleIncludes.every((cue) => currentTitle.toLowerCase().includes(cue.toLowerCase()));
  const textCueMismatch =
    hasTextSnapshot &&
    textIncludes.length > 0 &&
    !textIncludes.every((cue) => currentText.toLowerCase().includes(cue.toLowerCase()));
  const missingIdentityCues =
    (titleIncludes.length > 0 && !hasTitleSnapshot) ||
    (textIncludes.length > 0 && !hasTextSnapshot);

  let success = false;
  let explicitNote: string | null = null;
  switch (verification.expectation) {
    case 'google-home':
      success =
        isGoogleHomeUrl(currentUrl) ||
        (isGoogleHost(currentUrl) && !isGoogleResultsUrl(currentUrl) && /\bgoogle\b/i.test(currentTitle));
      break;
    case 'google-results':
      success =
        isGoogleResultsUrl(currentUrl) ||
        (isGoogleHost(currentUrl) &&
          (/\bgoogle search\b/i.test(currentTitle) ||
            /\bsearch results\b/i.test(currentText) ||
            /\bpeople also ask\b/i.test(currentText)));
      break;
    case 'youtube-home':
      success =
        isYouTubeHomeUrl(currentUrl) ||
        (isYouTubeHost(currentUrl) &&
          !isYouTubeResultsUrl(currentUrl) &&
          !isYouTubeWatchLikeUrl(currentUrl) &&
          /\byoutube\b/i.test(currentTitle));
      break;
    case 'youtube-results':
      success =
        isYouTubeResultsUrl(currentUrl) ||
        (isYouTubeHost(currentUrl) && /\bfilters\b/i.test(currentText) && /\byoutube\b/i.test(currentTitle));
      break;
    case 'youtube-watch-page':
      success =
        isYouTubeWatchLikeUrl(currentUrl) ||
        (isYouTubeHost(currentUrl) && /watch|pause|video/i.test(`${currentTitle}\n${currentText}`));
      break;
    case 'shopping-results':
      success =
        hasExpectedDomain &&
        (/\/s\?/i.test(currentUrl) || /\bresults\b/i.test(currentTitle) || /\bresults\b/i.test(currentText));
      break;
    case 'shopping-product-page':
      success =
        hasExpectedDomain &&
        normalizedCurrentUrl !== normalizedPreviousUrl &&
        !isLikelyShoppingResultsOrNavigationUrl(currentUrl) &&
        (isLikelyShoppingProductDetailUrl(currentUrl) ||
          /\b(add to cart|buy now)\b/i.test(`${currentTitle}\n${currentText}`) ||
          (/\bprice\b/i.test(`${currentTitle}\n${currentText}`) &&
            /\b(delivery|prime|in stock|returns?)\b/i.test(`${currentTitle}\n${currentText}`)));
      break;
    case 'target-domain-page':
      success = hasExpectedDomain && !isGoogleResultsUrl(currentUrl);
      break;
    case 'opened-result':
      success =
        Boolean(currentUrl) &&
        !isGoogleResultsUrl(currentUrl) &&
        !isYouTubeResultsUrl(currentUrl);
      break;
    case 'side-effect-result':
      if (hasExpectedDomain) {
        const combinedCurrentText = `${currentTitle}\n${currentText}`;
        const currentCartSignals = getBrowserOperatorCartSignalState(currentTitle, currentText);
        const previousCartSignals = previousObservation
          ? getBrowserOperatorCartSignalState(previousObservation.title || '', previousObservation.text || '')
          : null;
        const currentPurchaseState = buildShoppingPurchaseStateSnapshot(observation);
        const previousPurchaseState = buildShoppingPurchaseStateSnapshot(previousObservation);
        const hasFreshCartSignals = hasFreshBrowserOperatorCartSignals(currentCartSignals, previousCartSignals);
        const hasCartCountIncrease =
          typeof currentPurchaseState?.cartCount === 'number' &&
          typeof previousPurchaseState?.cartCount === 'number'
            ? currentPurchaseState.cartCount > previousPurchaseState.cartCount
            : typeof currentPurchaseState?.cartCount === 'number' && currentPurchaseState.cartCount > 0;
        const hasPostClickActionShift =
          Boolean(
            currentPurchaseState?.actionKinds.some((kind) => kind === 'go_to_cart' || kind === 'checkout') &&
              !previousPurchaseState?.actionKinds.some((kind) => kind === 'go_to_cart' || kind === 'checkout'),
          );
        const hasDedicatedCartSurface =
          /\bshopping cart\b/i.test(combinedCurrentText) ||
          /\bcheckout\b/i.test(currentTitle) ||
          /\bproceed to checkout\b/i.test(currentText);
        const navigationSuccess =
          (isLikelyShoppingCartOrCheckoutUrl(currentUrl) && hasDedicatedCartSurface) ||
          (normalizedCurrentUrl !== normalizedPreviousUrl &&
            !isLikelyShoppingProductDetailUrl(currentUrl) &&
            hasDedicatedCartSurface);
        const hasProductPageContext =
          !isLikelyShoppingResultsOrNavigationUrl(currentUrl) &&
          (isLikelyShoppingProductDetailUrl(currentUrl) ||
            /\b(add to cart|buy now)\b/i.test(combinedCurrentText) ||
            (/\bprice\b/i.test(combinedCurrentText) &&
              /\b(delivery|prime|in stock|returns?)\b/i.test(combinedCurrentText)));
        const inlineSuccess =
          hasProductPageContext &&
          currentCartSignals.primaryCueCount >= 1 &&
          currentCartSignals.cues.length >= 2 &&
          (hasFreshCartSignals || hasCartCountIncrease || hasPostClickActionShift || !previousObservation);

        success = navigationSuccess || inlineSuccess;

        if (navigationSuccess) {
          explicitNote = expectedDomain
            ? `Confirmed cart or checkout opened on ${expectedDomain}.`
            : 'Confirmed cart or checkout opened after the approved action.';
        } else if (inlineSuccess) {
          const evidenceParts = [
            formatBrowserOperatorCartCueList(currentCartSignals.cues),
            hasCartCountIncrease ? 'cart count changed' : null,
            hasPostClickActionShift ? 'purchase controls shifted toward cart or checkout' : null,
          ].filter(Boolean);
          explicitNote = `Confirmed add-to-cart succeeded on the product page via inline cart cues: ${evidenceParts.join(', ')}.`;
        } else if (
          hasProductPageContext &&
          (currentCartSignals.cues.length >= 2 || hasPostClickActionShift || hasCartCountIncrease) &&
          !hasFreshCartSignals &&
          !hasPostClickActionShift &&
          !hasCartCountIncrease
        ) {
          explicitNote = 'Cart-like cues are present on the product page, but no fresh cart-state change was detected after approval.';
        } else if (hasProductPageContext) {
          explicitNote = 'Still on the product page without strong cart-success cues after the approved action.';
        }
      }
      break;
    default:
      success = false;
  }

  const hasUrlChange = normalizedCurrentUrl !== normalizedPreviousUrl;
  const finalSuccess =
    success &&
    matchesRequiredUrlCues &&
    !titleCueMismatch &&
    !textCueMismatch &&
    (!verification.requireUrlChange || hasUrlChange);

  let note = finalSuccess ? 'Expected page cues are present.' : 'Expected page cues are missing.';
  if (explicitNote) {
    note = explicitNote;
  } else if (finalSuccess && expectedDomain) {
    note = `Confirmed the browser is on ${expectedDomain}.`;
  } else if (!matchesRequiredUrlCues) {
    note = 'Current page URL does not match the expected URL constraints.';
  } else if (verification.requireUrlChange && !hasUrlChange) {
    note = 'The browser has not moved to a new page yet.';
  } else if (expectedDomain && !hasExpectedDomain) {
    note = `Current page is not on ${expectedDomain}.`;
  } else if (titleCueMismatch || textCueMismatch) {
    note = 'Available page identity cues do not match the expected page.';
  } else if (missingIdentityCues && Boolean(currentUrl || currentTitle)) {
    note = 'Page metadata is still settling; a short read-back check may confirm the page.';
  } else if (!currentUrl && expectedDomain) {
    note = 'Page metadata is incomplete; rechecking the current page may confirm the navigation.';
  }

  return {
    success: finalSuccess,
    note,
  };
};

const buildBrowserOperatorFallbackPlan = (
  task: BrowserOperatorTaskState,
  step: BrowserTaskRunStep,
): BrowserOperatorActionPlan | null => {
  if (
    step.verification?.kind === 'page-cues' &&
    (step.kind === 'navigate' || step.kind === 'search-query' || step.kind === 'open-result')
  ) {
    return {
      stepKey: step.key,
      type: 'browser-read-page',
      payload: {},
      progressLabel:
        step.kind === 'navigate'
          ? 'Rechecking page after navigation.'
          : step.kind === 'search-query'
            ? 'Rechecking page after search.'
            : 'Rechecking page after opening the result.',
      completedLabel: step.successCriteria,
      failureLabel: `I could not verify ${step.label.toLowerCase()}.`,
      effectType: step.effectType || classifyBrowserStepEffect(step),
      actionSpec: buildInitialBrowserActionSpec(
        {
          targetDomain: task.targetDomain,
          sourceSite: task.sourceSite,
          selectedResultTarget: task.selectedResultTarget,
          selectedResultText: task.selectedResultText,
        },
        step,
        step.effectType || classifyBrowserStepEffect(step),
        {},
      ),
      preconditions: buildDefaultBrowserActionPreconditions(step, step.effectType || classifyBrowserStepEffect(step)),
      postconditions: buildDefaultBrowserActionPostconditions(step, step.effectType || classifyBrowserStepEffect(step)),
      suppressReadFollowUp: true,
    };
  }

  const plan = buildBrowserActionForStep(task, step);
  if (!plan) {
    return null;
  }

  return {
    ...plan,
    progressLabel: `Retrying: ${plan.progressLabel}`,
  };
};

const isRecoverableBrowserReadLoadingError = (error: string | null | undefined) =>
  typeof error === 'string' &&
  /failed to establish live content context|still loading|timed out waiting for a live content context/i.test(error);

const buildBrowserOperatorReadPageRetryPlan = (
  step: BrowserTaskRunStep,
): BrowserOperatorActionPlan => ({
  stepKey: step.key,
  type: 'browser-read-page',
  payload: {},
  progressLabel: 'Re-reading the page after the browser finishes loading.',
  completedLabel: step.successCriteria || `${step.label} completed.`,
  failureLabel: `Failed while ${step.label.toLowerCase()}.`,
  effectType: step.effectType || classifyBrowserStepEffect(step),
  actionSpec: buildInitialBrowserActionSpec(
    {
      targetDomain: null,
      sourceSite: null,
      selectedResultTarget: null,
      selectedResultText: null,
    },
    step,
    step.effectType || classifyBrowserStepEffect(step),
    {},
  ),
  preconditions: buildDefaultBrowserActionPreconditions(step, step.effectType || classifyBrowserStepEffect(step)),
  postconditions: buildDefaultBrowserActionPostconditions(step, step.effectType || classifyBrowserStepEffect(step)),
  suppressReadFollowUp: true,
});

const buildBrowserTaskStepOutput = (
  step: BrowserTaskRunStep,
  task: BrowserOperatorTaskState,
  observation: BrowserOperatorObservation | null,
): BrowserTaskRunStep['output'] => {
  switch (step.kind) {
    case 'navigate':
    case 'search-query':
      return {
        observedUrl: observation?.url ?? null,
        observedTitle: observation?.title ?? null,
      };
    case 'extract-results':
    case 'inspect-page':
    case 'verify-result':
    case 'verify-page':
      return task.lastObservation ? { ...task.lastObservation } : null;
    case 'rank-results':
      return normalizeRankedBrowserTaskSelection(step.output);
    case 'select-result': {
      const rankedSelection = normalizeRankedBrowserTaskSelection(step.output);
      return rankedSelection
        ? {
            selectedResultText: rankedSelection.selectedResultText,
            selectedResultReason: rankedSelection.selectedResultReason,
            selectedResultTarget: rankedSelection.selectedResultTarget,
          }
        : null;
    }
    case 'open-result':
      return getBrowserOperatorSelectedResultLabel(task)
        ? {
            selectedResultText: getBrowserOperatorSelectedResultLabel(task),
            selectedResultTarget: task.selectedResultTarget,
          }
        : null;
    case 'prepare-side-effect':
      return {
        pendingActionSummary: task.pendingActionSummary,
        pendingApprovalAction: task.pendingApprovalAction,
        resolvedProductAction: task.pendingApprovalAction?.resolvedProductAction ?? null,
        validationPassed: task.pendingApprovalAction?.validationPassed ?? null,
        validationReason: task.pendingApprovalAction?.validationReason ?? null,
        validationCategory: task.pendingApprovalAction?.validationCategory ?? null,
        purchaseStateBefore: task.pendingApprovalAction?.purchaseStateBefore ?? null,
      };
    case 'capture-structured-output':
      return task.capturedArtifact;
    default:
      return null;
  }
};

const getCompletedBrowserTaskStepOutput = (run: Pick<BrowserTaskRun, 'steps'>, kind: BrowserTaskStepKind) =>
  [...run.steps].reverse().find((step) => step.kind === kind && step.status === 'completed')?.output ?? null;

const advanceBrowserTaskAfterInternalStep = (
  task: BrowserOperatorTaskState,
  run: BrowserTaskRun,
  workspaceId: string | null,
  projectExamples: ProjectExampleRecord[] = [],
): { task: BrowserOperatorTaskState; run: BrowserTaskRun; nextPlan: BrowserOperatorActionPlan | null; error: string | null } => {
  let nextTask = task;
  let nextRun = run;

  while (true) {
    const nextStep = getCurrentBrowserTaskStep(nextRun);
    if (!nextStep) {
      return { task: nextTask, run: nextRun, nextPlan: null, error: null };
    }

    if (
      nextStep.kind !== 'rank-results' &&
      nextStep.kind !== 'select-result' &&
      nextStep.kind !== 'extract-info' &&
      nextStep.kind !== 'compare-options' &&
      nextStep.kind !== 'capture-structured-output'
    ) {
      if (
        nextStep.kind === 'open-result' &&
        nextStep.params.site === 'shopping' &&
        !isSafeShoppingResultTarget(nextTask.selectedResultTarget)
      ) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            'I could not identify a reliable product result to open safely from the current shopping page.',
          ),
          nextPlan: null,
          error: 'I could not identify a reliable product result to open safely from the current shopping page.',
        };
      }

      if (nextStep.kind === 'prepare-side-effect' && nextTask.sourceSite === 'shopping') {
        const resolvedTarget = resolveShoppingProductPageActionTarget(
          nextTask,
          nextStep as Extract<BrowserTaskRunStep, { kind: 'prepare-side-effect' }>,
        );
        if (!resolvedTarget.validationPassed) {
          nextTask = {
            ...nextTask,
            taskIR: setBrowserTaskIROverallStatus(
              updateBrowserTaskIRStep(
                transitionBrowserTaskIRCommitState(
                  nextTask.taskIR,
                  nextStep.key,
                  'failed',
                  resolvedTarget.validationReason,
                ),
                nextStep.key,
                (step) => ({
                  ...step,
                  failureCategory: resolvedTarget.validationCategory ?? 'precondition_failed',
                  verificationState: 'failed',
                  preconditions: buildResolvedShoppingCommitPreconditions(nextTask, resolvedTarget),
                  postconditions: buildResolvedShoppingCommitPostconditions().map((condition) => ({
                    ...condition,
                    status: 'failed',
                    reason: resolvedTarget.validationReason,
                  })),
                  notes: [...step.notes, resolvedTarget.validationReason],
                }),
              ),
              'blocked',
            ),
          };
          const blockedRun = markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            resolvedTarget.validationReason,
          );
          return {
            task: nextTask,
            run: {
              ...blockedRun,
              steps: updateBrowserTaskRunStep(blockedRun.steps, nextStep.key, (step) => ({
                ...step,
                output: {
                  ...(step.output && typeof step.output === 'object' ? step.output : {}),
                  resolvedProductAction: resolvedTarget.candidate,
                  validationPassed: resolvedTarget.validationPassed,
                  validationReason: resolvedTarget.validationReason,
                  validationCategory: resolvedTarget.validationCategory,
                  purchaseStateBefore: resolvedTarget.purchaseStateBefore,
                },
              })),
            },
            nextPlan: null,
            error: resolvedTarget.validationReason,
          };
        }
      }

      const nextPlan = buildBrowserActionForStep(nextTask, nextStep);
      if (!nextPlan) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            `I could not resolve a safe browser action for ${nextStep.label.toLowerCase()}.`,
          ),
          nextPlan: null,
          error: `I could not resolve a safe browser action for ${nextStep.label.toLowerCase()}.`,
        };
      }

      return {
        task: nextTask,
        run: nextRun,
        nextPlan,
        error: null,
      };
    }

    if (nextStep.kind === 'rank-results') {
      const resolvedRetrievedProjectExamples = resolveRetrievedProjectExamples(
        nextTask.retrievedProjectExamples,
        projectExamples,
      );
      const candidate = selectBestVisibleResult(
        nextStep.params.selectionContext || nextTask.selectionContext || nextTask.query,
        String(nextTask.lastObservation?.text || ''),
        resolvedRetrievedProjectExamples,
      );

      if (!candidate) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            'I could not pick a reliable visible result to open safely.',
          ),
          nextPlan: null,
          error: `I reviewed the visible YouTube results but could not pick a reliable match for ${quoteBrowserOperatorLabel(nextTask.query)}.`,
        };
      }

      nextRun = markBrowserTaskRunCompleted(nextRun, nextTask, nextStep.key, {
        selectedResultText: candidate.text,
        selectedResultReason: candidate.reason,
        candidateCount: candidate.candidateCount,
      }, candidate.reason);
      continue;
    }

    if (nextStep.kind === 'select-result') {
      const rankedSelection = normalizeRankedBrowserTaskSelection(
        getCompletedBrowserTaskStepOutput(nextRun, 'rank-results'),
      );
      if (!rankedSelection) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            'I could not recover a ranked result from the current checkpoint.',
          ),
          nextPlan: null,
          error: 'This browser task needs a restart because the ranked result checkpoint is incomplete.',
        };
      }

      nextTask = {
        ...nextTask,
        selectedResultText: rankedSelection.selectedResultText,
        selectedResultReason: rankedSelection.selectedResultReason,
        selectedResultTarget: rankedSelection.selectedResultTarget,
      };
      nextRun = markBrowserTaskRunCompleted(nextRun, nextTask, nextStep.key, {
        selectedResultText: rankedSelection.selectedResultText,
        selectedResultReason: rankedSelection.selectedResultReason,
        selectedResultTarget: rankedSelection.selectedResultTarget,
      }, rankedSelection.selectedResultReason);
      continue;
    }

    if (nextStep.kind === 'extract-info') {
      if (nextStep.params.extraction === 'option-list') {
        const options = parseVisibleShoppingOptions(nextTask.query, nextTask.lastObservation);
        if (!options.length) {
          return {
            task: nextTask,
            run: markBrowserTaskRunBlocked(
              nextRun,
              nextTask,
              nextStep.key,
              'I could not extract reliable product options from the current shopping results page.',
            ),
            nextPlan: null,
            error: 'I could not extract reliable product options from the current shopping results page.',
          };
        }

        nextRun = markBrowserTaskRunCompleted(
          nextRun,
          nextTask,
          nextStep.key,
          { items: options },
          `Extracted ${options.length} visible options from the current page.`,
        );
        continue;
      }

      const extractedInfo = extractTargetedPageInfo(nextTask.query, nextTask.lastObservation);
      if (!extractedInfo.summary) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            'I could not extract the requested information from the current page.',
          ),
          nextPlan: null,
          error: 'I could not extract the requested information from the current page.',
        };
      }

      nextTask = {
        ...nextTask,
        finalSummary: extractedInfo.summary,
      };
      nextRun = markBrowserTaskRunCompleted(
        nextRun,
        nextTask,
        nextStep.key,
        extractedInfo,
        'Extracted the requested information from the current page.',
      );
      continue;
    }

    if (nextStep.kind === 'compare-options') {
      const extractedOptions = getCompletedBrowserTaskStepOutput(nextRun, 'extract-info');
      const optionList = Array.isArray((extractedOptions as { items?: unknown[] } | null)?.items)
        ? ((extractedOptions as {
            items: BrowserShoppingOption[];
          }).items ?? [])
        : [];

      if (!optionList.length) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            'I could not compare options because the extracted option list is missing.',
          ),
          nextPlan: null,
          error: 'This browser task needs a restart because the extracted shopping options are missing.',
        };
      }

      let compared;

      if (nextTask.shoppingIntent) {
        const scorableCandidates = optionList.map((opt) => ({
          title: opt.title,
          priceUsd: opt.priceValue,
          subtitle: opt.context,
          url: opt.target && 'href' in opt.target ? String((opt.target as any).href) : null,
          _raw: opt,
        }));

        const ranked = rankShoppingCandidates(nextTask.shoppingIntent, scorableCandidates);
        const bestCandidate = ranked.bestCandidate as typeof scorableCandidates[0] | null;
        const bestScore = ranked.scores[0];

        if (bestCandidate && bestScore) {
          const rawBest = bestCandidate._raw;
          const reasonStr = [
            `Score: ${Math.round(bestScore.finalScore)}`,
            bestScore.priceConstraintScore > 0 ? 'meets budget' : '',
            bestScore.compatibilityScore > 0 ? 'meets required model' : '',
            bestScore.categoryMatchScore > 0 ? 'matches desired category' : '',
            ...bestScore.confidenceNotes,
          ].filter(Boolean).join(', ');

          compared = {
            shortlist: [rawBest],
            selectedResultText: rawBest.title,
            selectedResultReason: reasonStr || 'Best match among valid candidates',
            selectedResultTarget: rawBest.target
              ? { ...rawBest.target, reason: reasonStr || 'Best match' }
              : null,
          };
        } else {
          compared = {
            shortlist: [],
            selectedResultText: null,
            selectedResultReason: null,
            selectedResultTarget: null,
          };
        }
      } else {
        compared = compareVisibleShoppingOptions(
          nextTask.query,
          optionList,
          nextStep.params.priceCeilingUsd,
          nextStep.params.requiredKeywords,
          nextStep.params.preferredKeywords,
        );
      }

      if (!compared.selectedResultText || !compared.selectedResultReason || !compared.selectedResultTarget) {
        return {
          task: nextTask,
          run: markBrowserTaskRunBlocked(
            nextRun,
            nextTask,
            nextStep.key,
            'I could not identify a reliable option that matches the stated shopping constraints.',
          ),
          nextPlan: null,
          error: 'I could not identify a reliable option that matches the stated shopping constraints.',
        };
      }

      nextTask = {
        ...nextTask,
        selectedResultText: compared.selectedResultText,
        selectedResultReason: compared.selectedResultReason,
        selectedResultTarget: compared.selectedResultTarget,
        pendingActionSummary:
          nextTask.sourceGoal === 'compare_options'
            ? `Ready to continue with ${quoteBrowserOperatorLabel(compared.selectedResultText)}${nextStep.params.priceCeilingUsd !== null ? ` under $${nextStep.params.priceCeilingUsd}` : ''}.`
            : nextTask.pendingActionSummary,
      };
      nextRun = markBrowserTaskRunCompleted(
        nextRun,
        nextTask,
        nextStep.key,
        {
          shortlist: compared.shortlist,
          selectedResultText: compared.selectedResultText,
          selectedResultReason: compared.selectedResultReason,
          selectedResultTarget: compared.selectedResultTarget,
        },
        compared.selectedResultReason,
      );
      continue;
    }

    const capturedArtifact = buildBrowserTaskCapturedArtifact(nextTask, workspaceId);
    if (!capturedArtifact) {
      return {
        task: nextTask,
        run: markBrowserTaskRunBlocked(
          nextRun,
          nextTask,
          nextStep.key,
          'I could not capture a reusable summary from the current browser checkpoint.',
        ),
        nextPlan: null,
        error: 'This browser task opened the result, but the current checkpoint was too incomplete to save a structured summary.',
      };
    }

    nextTask = {
      ...nextTask,
      capturedArtifact,
      finalSummary: capturedArtifact.selectedTitle,
    };
    nextRun = markBrowserTaskRunCompleted(
      nextRun,
      nextTask,
      nextStep.key,
      capturedArtifact,
      `Captured a reusable summary for ${quoteBrowserOperatorLabel(capturedArtifact.selectedTitle)}.`,
    );
  }
};

const createBrowserOperatorRunAction = (
  task: BrowserOperatorTaskState,
  prompt: string,
  plan: BrowserOperatorActionPlan,
): RunAction => ({
  id: createId('action'),
  type: plan.type,
  payload: {
    ...plan.payload,
    _compiledFromNaturalLanguage: true,
    _compiledPrompt: prompt,
    _compiledCommands: task.previewCommands,
    _operatorTaskId: task.id,
    _operatorStepKey: plan.stepKey,
    _operatorProgressLabel: plan.progressLabel,
    _operatorCompletedLabel: plan.completedLabel,
    _operatorFailureLabel: plan.failureLabel,
    _operatorEffectType: plan.effectType,
    ...(plan.actionSpec ? { _operatorActionSpecSummary: buildBrowserActionSpecSummary(plan.actionSpec) } : {}),
    ...(plan.requiresApproval ? { _operatorForceApproval: true } : {}),
    ...(plan.approvalReason ? { _operatorApprovalReason: plan.approvalReason } : {}),
    ...(plan.pendingActionSummary ? { _operatorPendingActionSummary: plan.pendingActionSummary } : {}),
    ...(plan.suppressReadFollowUp ? { _operatorSuppressReadFollowUp: true } : {}),
  },
  status: 'Requested',
  requestedAt: nowIso(),
});

const buildNormalizedBrowserOperatorSelectionContext = (
  prompt: string,
  task: NormalizedBrowserIntentTask,
) =>
  cleanBrowserOperatorText(
    [prompt, task.query, task.audience === 'beginner' ? 'beginner' : '', ...task.intentTags].filter(Boolean).join(' '),
  );

const buildBrowserIntentNormalizationActivityEntry = (
  assistantId: string,
  outcome: BrowserIntentNormalizationOutcome,
): Omit<ActivityEntry, 'id' | 'timestamp'> => ({
  assistantId,
  category: 'Run',
  title: outcome.status === 'accepted' ? 'Browser intent normalized' : 'Browser intent normalization fallback',
  summary:
    outcome.status === 'accepted'
      ? 'A high-level prompt was normalized into a supported browser task.'
      : 'A high-level prompt did not produce a usable normalized browser task, so existing routing will continue.',
  level: outcome.status === 'accepted' ? 'Info' : outcome.status === 'error' ? 'Warning' : 'Info',
  detail: [
    'normalizer.transport=backend-relay',
    `normalizer.status=${outcome.status}`,
    ...(outcome.provider ? [`normalizer.provider=${outcome.provider}`] : []),
    ...(outcome.model ? [`normalizer.model=${outcome.model}`] : []),
    ...(outcome.reason ? [`normalizer.reason=${outcome.reason}`] : []),
    ...(outcome.task
      ? [
          `normalizer.site=${outcome.task.site}`,
          `normalizer.goal=${outcome.task.goal}`,
          `normalizer.query=${outcome.task.query}`,
          `normalizer.confidence=${outcome.task.confidence}`,
        ]
      : []),
  ],
});

const clearBrowserOperatorTask = (
  tasks: Record<string, BrowserOperatorTaskState>,
  taskId: string,
) => {
  if (!tasks[taskId]) {
    return tasks;
  }
  const nextTasks = { ...tasks };
  delete nextTasks[taskId];
  return nextTasks;
};

const clearBrowserOperatorTasksForAssistant = (
  tasks: Record<string, BrowserOperatorTaskState>,
  assistantId: string,
) =>
  Object.fromEntries(
    Object.entries(tasks).filter(([, task]) => task.assistantId !== assistantId),
  );

const appendConversationMessage = (
  assistants: AssistantRecord[],
  assistantId: string,
  message: RunMessage,
) =>
  updateAssistantById(assistants, assistantId, (assistant) => ({
    ...assistant,
    runtime: {
      ...assistant.runtime,
      conversation: [...assistant.runtime.conversation, message],
    },
  }));

const requiredCapabilityLevelForAction = (
  configuration: AssistantConfiguration,
  actionType: ActionType,
): CapabilityLevel => {
  const capMap = new Map(configuration.capabilities.map((capability) => [capability.id, capability.level]));

  if (actionType === 'open-file' || actionType === 'open-folder' || actionType === 'read-file') {
    return capMap.get('fs-read') || 'Ask first';
  }
  if (actionType === 'write-file') {
    return capMap.get('fs-write') || 'Ask first';
  }
  if (actionType === 'open-url' || isBrowserBridgeAction(actionType)) {
    return capMap.get('connectors') || 'Ask first';
  }
  if (actionType === 'run-command') {
    return capMap.get('shell-run') || 'Ask first';
  }
  return 'Ask first';
};

const prepareRunActionForExecution = (
  configuration: AssistantConfiguration,
  actionRequest: RunAction,
) => {
  const requiredLevel = requiredCapabilityLevelForAction(configuration, actionRequest.type);
  const operatingMode = configuration.operatingMode || 'guarded';
  const nextAction = { ...actionRequest };
  const compiledCommands = Array.isArray(nextAction.payload?._compiledCommands)
    ? (nextAction.payload._compiledCommands as string[])
    : [];
  const compiledFromNaturalLanguage = Boolean(nextAction.payload?._compiledFromNaturalLanguage);
  const forceApproval = Boolean(nextAction.payload?._operatorForceApproval);

  if (requiredLevel === 'Off') {
    nextAction.status = 'Denied';
    nextAction.completedAt = nowIso();
    nextAction.error = 'Blocked by active capability policy.';
  } else if (operatingMode === 'full-control' && !forceApproval) {
    nextAction.status = 'Approved';
  }

  return {
    action: nextAction,
    requiredLevel,
    operatingMode,
    compiledCommands,
    compiledFromNaturalLanguage,
  };
};

const readOperatorLabel = (payload: any, key: string) => {
  const value = payload?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
};

const buildPreparedActionMessage = (
  configuration: AssistantConfiguration,
  action: RunAction,
  compiledCommands: string[],
  compiledFromNaturalLanguage: boolean,
) => {
  if (action.status === 'Denied') {
    return `${configuration.name} cannot perform this action because it violates the active permission policy.`;
  }

  const operatorProgressLabel = readOperatorLabel(action.payload, '_operatorProgressLabel');
  if (operatorProgressLabel) {
    return operatorProgressLabel;
  }

  if (compiledFromNaturalLanguage) {
    return `${configuration.name} compiled your browser request into deterministic browser command${compiledCommands.length === 1 ? '' : 's'}.`;
  }

  return `${configuration.name} has prepared an action.`;
};

const buildRunningActionMessage = (action: RunAction) =>
  readOperatorLabel(action.payload, '_operatorProgressLabel') || `Executing ${action.type}...`;

const buildCompletedActionMessage = (action: RunAction, result: { success: boolean; data?: string }) =>
  readOperatorLabel(action.payload, '_operatorCompletedLabel') ||
  (action.type === 'open-url'
    ? 'Opened in your default browser.'
    : action.type === 'browser-read-page'
      ? 'Read the current connected browser page.'
      : `Successfully executed ${action.type} on your device.`);

const buildFailedActionMessage = (action: RunAction) =>
  readOperatorLabel(action.payload, '_operatorFailureLabel') || `Failed to execute ${action.type}.`;

const isBrowserBridgeAction = (type: ActionType) =>
  type === 'browser-reset' ||
  type === 'connect-browser' ||
  type === 'browser-navigate' ||
  type === 'browser-read-page' ||
  type === 'browser-refresh' ||
  type === 'browser-back' ||
  type === 'browser-click' ||
  type === 'browser-type' ||
  type === 'browser-press-key' ||
  type === 'browser-wait-for-selector' ||
  type === 'browser-wait-for-text' ||
  type === 'browser-wait-for-url' ||
  type === 'browser-assert-selector' ||
  type === 'browser-get-element-text' ||
  type === 'browser-clear-field' ||
  type === 'browser-screenshot' ||
  type === 'browser-list-tabs' ||
  type === 'browser-switch-tab' ||
  type === 'browser-close-tab' ||
  type === 'browser-new-tab' ||
  type === 'browser-go-to-url' ||
  type === 'browser-run-sequence';

const applyBrowserBridgeMeta = (
  session: BrowserSession,
  meta: BrowserBridgeMeta,
  preferredBridgeModeOverride?: BrowserSession['preferredBridgeMode'],
): BrowserSession => ({
  ...session,
  preferredBridgeMode:
    preferredBridgeModeOverride ??
    (meta.mode === 'browser-extension' ? 'browser-extension' : session.preferredBridgeMode),
  bridgeStatus: meta.status,
  bridgeKind: meta.kind,
  bridgeMode: meta.mode,
  sessionId: meta.sessionId,
  targetId: meta.targetId,
  title: meta.pageTitle || session.title,
  url: meta.pageUrl || session.url,
  lastReadAt: meta.lastReadAt ?? session.lastReadAt,
  lastError: meta.lastError,
  isManagedSession: meta.isManagedSession,
  contextLabel: meta.contextLabel,
  usedFallback: meta.usedFallback,
  diagnostics: meta.diagnostics ?? session.diagnostics,
  profileName: meta.profileName ?? session.profileName,
  profileDirectory: meta.profileDirectory ?? session.profileDirectory,
  isLoading: meta.status === 'launching' ? true : session.isLoading,
  lastNavigatedAt: meta.pageUrl ? nowIso() : session.lastNavigatedAt,
  history:
    meta.pageUrl && meta.pageUrl !== session.history[session.history.length - 1]
      ? [...session.history.slice(-19), meta.pageUrl]
      : session.history,
});

const legacyDefaultSettings: AppSettings = {
  appearance: 'Graphite',
  updateChannel: 'Preview',
  privacyMode: 'Local only',
  commandHints: true,
  launchToRun: true,
};

const defaultSettings: AppSettings = {
  ...legacyDefaultSettings,
  privacyMode: 'Connected later',
};

const shouldPromoteLegacyPrivacyDefault = (settings?: Partial<AppSettings> | null) => {
  const candidate = {
    appearance: settings?.appearance ?? legacyDefaultSettings.appearance,
    updateChannel: settings?.updateChannel ?? legacyDefaultSettings.updateChannel,
    privacyMode: settings?.privacyMode ?? legacyDefaultSettings.privacyMode,
    commandHints: settings?.commandHints ?? legacyDefaultSettings.commandHints,
    launchToRun: settings?.launchToRun ?? legacyDefaultSettings.launchToRun,
  };

  return (
    candidate.appearance === legacyDefaultSettings.appearance &&
    candidate.updateChannel === legacyDefaultSettings.updateChannel &&
    candidate.privacyMode === legacyDefaultSettings.privacyMode &&
    candidate.commandHints === legacyDefaultSettings.commandHints &&
    candidate.launchToRun === legacyDefaultSettings.launchToRun
  );
};

const normalizeAppSettings = (settings?: Partial<AppSettings> | null): AppSettings => {
  const normalized: AppSettings = {
    ...defaultSettings,
    ...settings,
  };

  if (shouldPromoteLegacyPrivacyDefault(settings)) {
    return {
      ...normalized,
      privacyMode: 'Connected later',
    };
  }

  return normalized;
};

const capabilityTemplates: AssistantCapabilityChoice[] = capabilities.map((capability) => ({
  id: capability.id,
  name: capability.name,
  group: capability.category,
  summary: capability.summary,
  level:
    capability.permission === 'Full'
      ? 'Enabled'
      : capability.permission === 'Review'
        ? 'Review'
        : capability.permission === 'Restricted'
          ? 'Ask first'
          : 'Off',
}));

const cloneKnowledge = (knowledge: AssistantKnowledgeSource[]) =>
  knowledge.map((source) => ({ ...source }));

const cloneCapabilities = (capabilitiesInput: AssistantCapabilityChoice[]) =>
  capabilitiesInput.map((capability) => ({ ...capability }));

const cloneConfiguration = (configuration: AssistantConfiguration): AssistantConfiguration => ({
  ...configuration,
  knowledge: cloneKnowledge(configuration.knowledge),
  capabilities: cloneCapabilities(configuration.capabilities),
});

const formatBytes = (bytes: number | null) => {
  if (bytes === null || bytes <= 0) {
    return 'No imported sources yet';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const formatted = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
  return `${formatted} ${units[unitIndex]} managed sources`;
};

const storageUsedFromSources = (sources: WorkspaceSourceRecord[]) =>
  formatBytes(
    sources.reduce((total, source) => total + (source.sizeBytes ?? 0), 0),
  );

const toKnowledgeSource = (source: WorkspaceSourceRecord): AssistantKnowledgeSource => ({
  id: source.id,
  sourceId: source.id,
  name: source.displayName,
  type: source.category,
  summary:
    source.kind === 'folder'
      ? `${source.itemCount} imported files are available from this folder source.`
      : 'Imported into the local workspace source library.',
  status: source.status === 'Ready' ? 'Ready' : 'Needs review',
  sourceCount: source.itemCount,
  updatedAt: source.modifiedAt ?? source.importedAt,
});

const upsertSources = (
  existing: WorkspaceSourceRecord[],
  incoming: WorkspaceSourceRecord[],
) => {
  const next = new Map(existing.map((source) => [source.id, source]));

  incoming.forEach((source) => {
    next.set(source.id, source);
  });

  return [...next.values()].sort((left, right) => right.importedAt.localeCompare(left.importedAt));
};

const deriveSourcesFromAssistants = (
  assistants: AssistantRecord[],
  workspacePath: string,
): WorkspaceSourceRecord[] => {
  const byId = new Map<string, WorkspaceSourceRecord>();

  const registerKnowledge = (knowledge: AssistantKnowledgeSource) => {
    if (byId.has(knowledge.sourceId)) {
      return;
    }

    byId.set(knowledge.sourceId, {
      id: knowledge.sourceId,
      displayName: knowledge.name,
      kind: knowledge.sourceCount > 1 ? 'folder' : 'file',
      category: knowledge.type,
      originalPath: knowledge.name,
      storedPath: `${workspacePath}/.forge/sources/${knowledge.sourceId}`,
      importMode: 'Copied',
      importedAt: knowledge.updatedAt,
      modifiedAt: knowledge.updatedAt,
      sizeBytes: null,
      itemCount: knowledge.sourceCount,
      status: knowledge.status === 'Ready' ? 'Ready' : 'Needs review',
      prepStatus: knowledge.prepStatus || 'Pending',
    });
  };

  assistants.forEach((assistant) => {
    assistant.draft.configuration.knowledge.forEach(registerKnowledge);
    assistant.versions.forEach((version) => version.configuration.knowledge.forEach(registerKnowledge));
  });

  return [...byId.values()];
};

const normalizeForCompare = (configuration: AssistantConfiguration) =>
  JSON.stringify({
    name: configuration.name,
    purpose: configuration.purpose,
    domain: configuration.domain,
    mission: configuration.mission,
    tone: configuration.tone,
    summary: configuration.summary,
    modelMode: configuration.modelMode,
    advancedMode: configuration.advancedMode,
    knowledge: configuration.knowledge
      .map((source) => ({
        sourceId: source.sourceId,
        name: source.name,
        type: source.type,
        summary: source.summary,
        status: source.status,
        sourceCount: source.sourceCount,
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    capabilities: configuration.capabilities
      .map((capability) => ({
        id: capability.id,
        level: capability.level,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  });

const createRuntimeGreeting = (configuration: AssistantConfiguration, versionLabel?: string): RunMessage[] => [
  {
    id: createId('message'),
    role: 'assistant',
    content: versionLabel
      ? `${configuration.name} ${versionLabel} is live in ForgeLLM Desktop. Start a task when ready.`
      : `${configuration.name} is not active yet. Finish Build and activate this assistant before using Run.`,
    timestamp: nowIso(),
  },
];

const getUnsupportedLocalIntentMessage = (prompt: string) => {
  const normalized = prompt.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return null;
  }

  if (/^open\s+.+\bfolder\b/i.test(normalized)) {
    return 'Opening folders from Run is not available yet. ForgeLLM Desktop currently supports browser tasks here, not local file or shell actions.';
  }

  if (/^read\s+file\b/i.test(normalized)) {
    return 'Reading files from Run is not available yet. ForgeLLM Desktop currently supports browser tasks here, not local file or shell actions.';
  }

  if (/^(?:write|create)\s+(?:a\s+)?file\b/i.test(normalized) || /^save\s+note\b/i.test(normalized)) {
    return 'Writing files from Run is not available yet. ForgeLLM Desktop currently supports browser tasks here, not local file or shell actions.';
  }

  if (/^run\s+command\b/i.test(normalized) || /^run\s+(?!a\b|an\b|the\b|browser\b)(?:[a-z0-9._-]+)(?:\s+.*)?$/i.test(normalized)) {
    return 'Running shell commands from Run is not available yet. ForgeLLM Desktop currently supports browser tasks here, not local file or shell actions.';
  }

  return null;
};

const createRuntimeContextNotes = (configuration: AssistantConfiguration) =>
  [
    configuration.mission || configuration.purpose,
    configuration.knowledge.length
      ? `Grounded by ${configuration.knowledge.length} attached knowledge source${configuration.knowledge.length > 1 ? 's' : ''}.`
      : 'No knowledge sources are attached yet.',
    configuration.capabilities.some((capability) => capability.level !== 'Off')
      ? 'Runtime follows the current capability boundaries.'
      : 'No runtime capabilities are currently enabled.',
  ].filter(Boolean);

const buildChecks = (configuration: AssistantConfiguration, workspaceSources: WorkspaceSourceRecord[]): ValidationCheck[] => {
  const identityReady = Boolean(configuration.name && configuration.purpose && configuration.domain);
  const knowledgeReady = configuration.knowledge.length > 0;
  const modelReady = Boolean(configuration.modelMode);
  const capabilitiesReady = configuration.capabilities.some((capability) => capability.level !== 'Off');
  const safeKnowledge = configuration.knowledge.every((k) => {
    const ws = workspaceSources.find((s) => s.id === k.sourceId);
    return k.status !== 'Needs review' && ws?.prepStatus === 'Prepared';
  });

  return [
    {
      id: 'identity',
      label: 'Identity defined',
      detail: identityReady ? 'Name, purpose, and specialization are present.' : 'Define name, purpose, and domain before activation.',
      status: identityReady ? 'pass' : 'warn',
    },
    {
      id: 'knowledge',
      label: 'Knowledge attached',
      detail: knowledgeReady ? `${configuration.knowledge.length} sources are attached.` : 'Attach at least one knowledge source for MVP use.',
      status: knowledgeReady ? 'pass' : 'warn',
    },
    {
      id: 'model',
      label: 'Model path selected',
      detail: modelReady ? configuration.modelMode : 'Choose a model or build mode.',
      status: modelReady ? 'pass' : 'warn',
    },
    {
      id: 'capabilities',
      label: 'Capabilities bounded',
      detail: capabilitiesReady ? 'At least one capability path is configured.' : 'Set capability boundaries before activation.',
      status: capabilitiesReady ? 'pass' : 'warn',
    },
    {
      id: 'readiness',
      label: 'Knowledge readiness',
      detail: safeKnowledge ? 'All attached sources are prepared and usable.' : 'One or more sources are unprepared or need review.',
      status: safeKnowledge ? 'pass' : 'pending',
    },
  ];
};

const readinessFromChecks = (checks: ValidationCheck[]): ValidationReadiness => {
  if (!checks.some((check) => check.status !== 'pass')) {
    return 'Ready';
  }

  if (checks.some((check) => check.status === 'warn' || check.status === 'pending')) {
    return 'Needs attention';
  }

  return 'Not run';
};

const createDraftState = (
  configuration: AssistantConfiguration,
  basedOnVersionId: string | null,
  buildStep: BuildStep,
  lastRunAt: string | null = null,
  workspaceSources: WorkspaceSourceRecord[] = [],
): AssistantDraftState => {
  const checks = buildChecks(configuration, workspaceSources);

  return {
    configuration: cloneConfiguration(configuration),
    buildStep,
    validation: {
      readiness: lastRunAt ? readinessFromChecks(checks) : 'Not run',
      lastRunAt,
      checks,
    },
    basedOnVersionId,
    updatedAt: nowIso(),
  };
};

const createVersion = (
  configuration: AssistantConfiguration,
  label: string,
  summary: string,
  state: AssistantVersion['state'],
): AssistantVersion => ({
  id: createId('version'),
  label,
  createdAt: nowIso(),
  summary,
  state,
  configuration: cloneConfiguration(configuration),
});

const getActiveVersion = (assistant: AssistantRecord) =>
  assistant.versions.find((version) => version.id === assistant.activeVersionId) ?? null;

const hasPendingDraftChanges = (assistant: AssistantRecord) => {
  const activeVersion = getActiveVersion(assistant);
  if (!activeVersion) {
    return true;
  }

  return normalizeForCompare(assistant.draft.configuration) !== normalizeForCompare(activeVersion.configuration);
};

const nextVersionLabel = (assistant: AssistantRecord) => `v${assistant.versions.length + 1}.0`;

const createRuntimeState = (
  configuration: AssistantConfiguration | null,
  activeVersionId: string | null,
  versionLabel?: string,
  status: AssistantRecord['runtime']['status'] = 'Idle',
  artifacts: RunArtifact[] = [],
): AssistantRecord['runtime'] => ({
  status,
  lastRunAt: activeVersionId && status !== 'Idle' ? nowIso() : null,
  conversation: configuration
    ? createRuntimeGreeting(configuration, versionLabel)
    : createRuntimeGreeting({
      name: 'Assistant',
      purpose: '',
      domain: '',
      mission: '',
      tone: '',
      summary: '',
      modelMode: '',
      advancedMode: '',
      knowledge: [],
      capabilities: [],
    }),
  contextNotes: configuration ? createRuntimeContextNotes(configuration) : ['No active version is available yet.'],
  artifacts,
  activeVersionId,
});

const createConfigurationSeed = (projectIndex: number): AssistantConfiguration => {
  const project = projects[projectIndex];

  const knowledge =
    projectIndex === 0
      ? [
        {
          id: createId('source'),
          sourceId: createId('source-ref'),
          name: 'Claims policy library',
          type: 'Policy documents',
          summary: 'Canonical claim policy bundle with escalation rules and rider logic.',
          status: 'Ready' as const,
          sourceCount: 18,
          updatedAt: nowIso(),
        },
        {
          id: createId('source'),
          sourceId: createId('source-ref'),
          name: 'Claim intake examples',
          type: 'Case history',
          summary: 'Curated intake examples used to shape answer structure.',
          status: 'Ready' as const,
          sourceCount: 42,
          updatedAt: nowIso(),
        },
      ]
      : projectIndex === 1
        ? [
          {
            id: createId('source'),
            sourceId: createId('source-ref'),
            name: 'Warranty procedures',
            type: 'Policy documents',
            summary: 'Trusted service policy and warranty decision paths.',
            status: 'Ready' as const,
            sourceCount: 14,
            updatedAt: nowIso(),
          },
          {
            id: createId('source'),
            sourceId: createId('source-ref'),
            name: 'Technician tickets',
            type: 'Case history',
            summary: 'Resolved field incidents and escalation notes.',
            status: 'Indexing' as const,
            sourceCount: 324,
            updatedAt: nowIso(),
          },
        ]
        : [
          {
            id: createId('source'),
            sourceId: createId('source-ref'),
            name: 'Regulatory findings',
            type: 'Audit evidence',
            summary: 'Prior findings, exhibits, and closure memos.',
            status: 'Needs review' as const,
            sourceCount: 62,
            updatedAt: nowIso(),
          },
        ];

  const capabilitiesForSeed: AssistantCapabilityChoice[] =
    projectIndex === 2
      ? capabilityTemplates.map((capability) =>
        capability.id === 'jira'
          ? capability
          : {
            ...capability,
            level: (capability.id === 'fs-read' ? 'Enabled' : 'Review') as AssistantCapabilityChoice['level'],
          },
      )
      : capabilityTemplates.map((capability) =>
        capability.id === 'jira'
          ? capability
          : {
            ...capability,
            level: (capability.id === 'fs-write' ? 'Review' : 'Enabled') as AssistantCapabilityChoice['level'],
          },
      );

  return {
    name: project.name,
    purpose:
      projectIndex === 0
        ? 'Guide claim intake review and escalate edge cases using trusted policy context.'
        : projectIndex === 1
          ? 'Help technicians resolve service incidents using grounded troubleshooting guidance.'
          : 'Review draft submissions against internal controls and prior findings.',
    domain: project.domain,
    mission:
      projectIndex === 0
        ? 'Shape a high-trust operations assistant for intake and escalation work.'
        : projectIndex === 1
          ? 'Create a field-ready assistant with strong retrieval and bounded actions.'
          : 'Create a cautious reviewer for regulated evidence workflows.',
    tone:
      projectIndex === 0
        ? 'Structured, procedural, and calm'
        : projectIndex === 1
          ? 'Technical, direct, and safety-aware'
          : 'Careful, evidence-first, and precise',
    summary: project.description,
    modelMode:
      projectIndex === 0
        ? 'Balanced knowledge build'
        : projectIndex === 1
          ? 'Fast domain assistant'
          : 'Review and grounding mode',
    advancedMode:
      projectIndex === 0
        ? 'No advanced tuning selected'
        : projectIndex === 1
          ? 'Optional behavior refinement enabled'
          : 'Future tuning lane reserved',
    knowledge,
    capabilities: capabilitiesForSeed,
  };
};

const createSeedAssistant = (projectIndex: number): AssistantRecord => {
  const configuration = createConfigurationSeed(projectIndex);
  const createdAt = nowIso();

  if (projectIndex === 0) {
    const activeVersion = createVersion(configuration, 'v1.2', 'Current live version in Run.', 'Active');
    const archivedVersion = createVersion(configuration, 'v1.1', 'Previous live version.', 'Archived');
    const draftConfiguration = cloneConfiguration(configuration);
    draftConfiguration.advancedMode = 'Optional behavior refinement enabled';
    draftConfiguration.knowledge = [
      ...draftConfiguration.knowledge,
      {
        id: createId('source'),
        sourceId: createId('source-ref'),
        name: 'March rider addendum',
        type: 'Policy update',
        summary: 'Recent rider clarifications prepared for the next live promotion.',
        status: 'Ready',
        sourceCount: 4,
        updatedAt: nowIso(),
      },
    ];

    return {
      id: projects[projectIndex].id,
      createdAt,
      activeVersionId: activeVersion.id,
      draft: createDraftState(draftConfiguration, activeVersion.id, 'activate', nowIso()),
      versions: [activeVersion, archivedVersion],
      projectData: createAssistantProjectDataState(),
      runtime: {
        ...createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Running'),
        artifacts: [
          {
            id: createId('artifact'),
            kind: 'generic',
            label: 'Escalation packet draft',
            summary: 'Prepared from the current live runtime session.',
            status: 'Ready',
            createdAt: nowIso(),
          },
        ],
      },
    };
  }

  if (projectIndex === 1) {
    const activeVersion = createVersion(configuration, 'v1.0', 'Field-ready live version.', 'Active');

    return {
      id: projects[projectIndex].id,
      createdAt,
      activeVersionId: activeVersion.id,
      draft: createDraftState(configuration, activeVersion.id, 'activate', nowIso()),
      versions: [activeVersion],
      projectData: createAssistantProjectDataState(),
      runtime: createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Idle'),
    };
  }

  return {
    id: projects[projectIndex].id,
    createdAt,
    activeVersionId: null,
    draft: createDraftState(configuration, null, 'knowledge'),
    versions: [],
    projectData: createAssistantProjectDataState(),
    runtime: {
      status: 'Idle',
      lastRunAt: null,
      conversation: createRuntimeGreeting(configuration),
      contextNotes: ['Activate the first version before using Run.'],
      artifacts: [],
      activeVersionId: null,
    },
  };
};

const createInitialWorkspace = (): WorkspaceConfig => ({
  id: workspaceSummary.id,
  name: workspaceSummary.name,
  path: workspaceSummary.path,
  summary: workspaceSummary.summary,
  storageUsed: workspaceSummary.storageUsed,
  builderStyle: 'operator',
});

const createDefaultConfiguration = (name: string, style: BuilderStyle): AssistantConfiguration => ({
  name,
  purpose: '',
  domain: style === 'evaluator' ? 'Evaluation workflow' : style === 'platform' ? 'Internal platform' : 'General operations',
  mission: '',
  tone: 'Clear, calm, and grounded',
  summary: 'New assistant draft ready for identity, knowledge, and activation setup.',
  modelMode: 'Balanced knowledge build',
  advancedMode: 'No advanced tuning selected',
  knowledge: [],
  capabilities: cloneCapabilities(capabilityTemplates),
  operatingMode: 'guarded',
});

const initialAssistants: AssistantRecord[] = [];

const initialSources = deriveSourcesFromAssistants(initialAssistants, createInitialWorkspace().path);

const initialActivity: ActivityEntry[] = [];

const addActivityEntry = (
  state: ForgeState,
  entry: Omit<ActivityEntry, 'id' | 'timestamp'>,
): ActivityEntry[] => [
  {
    id: createId('activity'),
    timestamp: nowIso(),
    ...entry,
  },
  ...state.activity,
].slice(0, 60);

const updateAssistantById = (
  assistants: AssistantRecord[],
  assistantId: string,
  updater: (assistant: AssistantRecord) => AssistantRecord,
) =>
  assistants.map((assistant) => (assistant.id === assistantId ? updater(assistant) : assistant));

const composeGroundedResponse = async (
  configuration: AssistantConfiguration,
  prompt: string,
  workspace: WorkspaceConfig,
): Promise<{ content: string; sources: Array<{ sourceId: string; sourceName: string; snippet: string; score: number }> }> => {
  const knowledgeSources = configuration.knowledge;

  if (!knowledgeSources.length) {
    return {
      content: `${configuration.name} has no knowledge sources attached. Attach and prepare sources in Build, then activate before using Run.`,
      sources: [],
    };
  }

  // Load prepared chunks for all attached knowledge sources
  const allSources: SourceChunks[] = [];

  for (const ks of knowledgeSources) {
    try {
      const prepared = await workspaceEnvironment.readPreparedSource(workspace, ks.sourceId);
      if (prepared && prepared.chunks.length > 0) {
        allSources.push({
          sourceId: ks.sourceId,
          sourceName: ks.name,
          chunks: prepared.chunks,
        });
      }
    } catch {
      // Skip sources that fail to load
    }
  }

  if (!allSources.length) {
    return {
      content: `${configuration.name} could not load any prepared knowledge. Make sure sources are prepared in the Knowledge step and the assistant is re-activated.`,
      sources: [],
    };
  }

  // Retrieve relevant chunks
  const ranked = retrieveChunks(prompt, allSources, { topK: 5, minScore: 0.05 });

  // Synthesize response from evidence
  return synthesizeResponse(prompt, ranked, configuration.name);
};

const updateDraftConfiguration = (
  assistant: AssistantRecord,
  updater: (configuration: AssistantConfiguration) => AssistantConfiguration,
) => {
  const nextConfiguration = updater(cloneConfiguration(assistant.draft.configuration));

  return {
    ...assistant,
    draft: {
      ...createDraftState(
        nextConfiguration,
        assistant.draft.basedOnVersionId,
        assistant.draft.buildStep,
        null,
      ),
      updatedAt: nowIso(),
    },
  };
};

const normalizeKnowledgeAttachments = (
  knowledge: AssistantKnowledgeSource[],
): AssistantKnowledgeSource[] =>
  knowledge.map((source) => ({
    ...source,
    id: source.id ?? createId('source'),
    sourceId: source.sourceId ?? source.id ?? createId('source-ref'),
  }));

type PersistedLegacyAssistant = Record<string, unknown>;

const normalizeAssistant = (candidate: PersistedLegacyAssistant | AssistantRecord): AssistantRecord => {
  if (candidate.draft && typeof candidate.draft === 'object') {
    const normalized = candidate as unknown as AssistantRecord;
    const normalizedRuntime = normalized.runtime ?? createRuntimeState(null, null);
    const normalizedProjectData = normalizeAssistantProjectData(
      (normalized as { projectData?: unknown }).projectData,
      normalized.id,
      null,
    );

    return {
      ...normalized,
      draft: {
        ...normalized.draft,
        configuration: {
          ...normalized.draft.configuration,
          knowledge: normalizeKnowledgeAttachments(normalized.draft.configuration.knowledge),
        },
      },
      versions: normalized.versions.map((version) => ({
        ...version,
        configuration: {
          ...version.configuration,
          knowledge: normalizeKnowledgeAttachments(version.configuration.knowledge),
        },
      })),
      runtime: {
        ...normalizedRuntime,
        artifacts: normalizeRunArtifacts(normalizedRuntime.artifacts, {
          assistantId: normalized.id,
          workspaceId: null,
        }),
      },
      projectData: normalizedProjectData,
    };
  }

  const legacy = candidate as PersistedLegacyAssistant;

  const configuration: AssistantConfiguration = {
    name: String(legacy.name ?? 'Assistant'),
    purpose: String(legacy.purpose ?? ''),
    domain: String(legacy.domain ?? ''),
    mission: String(legacy.mission ?? ''),
    tone: String(legacy.tone ?? ''),
    summary: String(legacy.summary ?? ''),
    modelMode: String(legacy.modelMode ?? 'Balanced knowledge build'),
    advancedMode: String(legacy.advancedMode ?? 'No advanced tuning selected'),
    knowledge: Array.isArray(legacy.knowledge)
      ? normalizeKnowledgeAttachments(legacy.knowledge as AssistantKnowledgeSource[])
      : [],
    capabilities: Array.isArray(legacy.capabilities)
      ? (legacy.capabilities as AssistantCapabilityChoice[])
      : cloneCapabilities(capabilityTemplates),
  };

  const activationState = String(legacy.activationState ?? 'Draft');
  const buildStep = (legacy.buildStep as BuildStep | undefined) ?? 'identity';
  const createdAt = String(legacy.updatedAt ?? nowIso());
  const normalizedAssistantId = String(legacy.id ?? createId('assistant'));

  if (activationState === 'Active') {
    const activeVersion = createVersion(configuration, 'v1.0', 'Migrated active version.', 'Active');
    const runtimeCandidate = legacy.runtime as Partial<AssistantRecord['runtime']> | undefined;

    return {
      id: normalizedAssistantId,
      createdAt,
      activeVersionId: activeVersion.id,
      draft: createDraftState(configuration, activeVersion.id, buildStep, createdAt),
      versions: [activeVersion],
      projectData: normalizeAssistantProjectData(
        (legacy as { projectData?: unknown }).projectData,
        normalizedAssistantId,
        null,
      ),
      runtime: {
        ...createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Idle'),
        ...runtimeCandidate,
        artifacts: normalizeRunArtifacts(runtimeCandidate?.artifacts, {
          assistantId: normalizedAssistantId,
          workspaceId: null,
        }),
        activeVersionId: activeVersion.id,
      },
    };
  }

  const legacyRuntime = legacy.runtime as Partial<AssistantRecord['runtime']> | undefined;
  return {
    id: normalizedAssistantId,
    createdAt,
    activeVersionId: null,
    draft: createDraftState(configuration, null, buildStep),
    versions: [],
    projectData: normalizeAssistantProjectData(
      (legacy as { projectData?: unknown }).projectData,
      normalizedAssistantId,
      null,
    ),
    runtime: {
      status: 'Idle',
      lastRunAt: null,
      conversation: createRuntimeGreeting(configuration),
      contextNotes: ['Activate the first version before using Run.'],
      artifacts: normalizeRunArtifacts(legacyRuntime?.artifacts, {
        assistantId: normalizedAssistantId,
        workspaceId: null,
      }),
      activeVersionId: null,
    },
  };
};

interface ForgeState {
  workspace: WorkspaceConfig;
  builderStyle: BuilderStyle;
  hasCompletedOnboarding: boolean;
  onboardingStep: number;
  hasPersistedStoreHydrated: boolean;
  assistants: AssistantRecord[];
  sources: WorkspaceSourceRecord[];
  selectedAssistantId: string | null;
  lastRoute: string;
  activity: ActivityEntry[];
  settings: AppSettings;
  browserSession: BrowserSession;
  lastBrowserIntentNormalizationOutcome: BrowserIntentNormalizationOutcome | null;
  browserOperatorTasks: Record<string, BrowserOperatorTaskState>;
  browserTaskRuns: Record<string, BrowserTaskRun>;
  hydrateWorkspaceSnapshot: (snapshot: WorkspaceSnapshot) => void;
  setPersistedStoreHydrated: (hydrated: boolean) => void;
  recordActivity: (entry: Omit<ActivityEntry, 'id' | 'timestamp'>) => void;
  completeOnboarding: () => void;
  setOnboardingStep: (step: number) => void;
  updateWorkspace: (patch: Partial<WorkspaceConfig>) => void;
  setBuilderStyle: (style: BuilderStyle) => void;
  createAssistant: (name: string) => string;
  selectAssistant: (assistantId: string) => void;
  setLastRoute: (route: string) => void;
  setBuildStep: (assistantId: string, step: BuildStep) => void;
  updateAssistantIdentity: (
    assistantId: string,
    patch: Partial<Pick<AssistantConfiguration, 'name' | 'purpose' | 'domain' | 'mission' | 'tone'>>,
  ) => void;
  importWorkspaceSources: (sources: WorkspaceSourceRecord[]) => void;
  registerUploadedProjectSources: (assistantId: string, sources: WorkspaceSourceRecord[]) => Promise<void>;
  parseUploadedProjectSources: (assistantId: string) => Promise<void>;
  prepareWorkspaceSource: (sourceId: string) => Promise<void>;
  attachWorkspaceSource: (assistantId: string, sourceId: string) => void;
  detachWorkspaceSource: (assistantId: string, sourceId: string) => void;
  setModelMode: (assistantId: string, modelMode: string, advancedMode?: string) => void;
  setCapabilityLevel: (assistantId: string, capabilityId: string, level: AssistantCapabilityChoice['level']) => void;
  setOperatingMode: (assistantId: string, mode: OperatingMode) => void;
  runValidation: (assistantId: string) => ValidationReadiness;
  activateAssistant: (assistantId: string) => boolean;
  resetDraftToActive: (assistantId: string) => boolean;
  appendRunMessage: (assistantId: string, prompt: string) => void;
  updateRunMessage: (assistantId: string, messageId: string, patch: Partial<RunMessage>) => void;
  resolveRunAction: (assistantId: string, messageId: string, approved: boolean) => void;
  promoteBrowserArtifactToProjectExample: (assistantId: string, artifactId: string) => void;
  promoteParsedProjectSourceToProjectExample: (assistantId: string, sourceId: string) => void;
  addProjectExampleToDefaultDataset: (assistantId: string, exampleId: string) => void;
  prepareDefaultDatasetExport: (assistantId: string) => Promise<void>;
  createTrainingDraftFromDefaultDatasetExport: (assistantId: string) => Promise<void>;
  verifyTrainingDraftManifest: (assistantId: string, trainingDraftId: string) => Promise<void>;
  createInstalledAssistantPackageFromAssistant: (assistantId: string) => Promise<void>;
  verifyInstalledAssistantPackageManifest: (assistantId: string, packageId: string) => Promise<void>;
  compileBrowserRunToSkill: (assistantId: string, runId: string) => Promise<void>;
  runBrowserSkillHealthCheck: (
    assistantId: string,
    skillId: string,
    options?: {
      checkMode?: BrowserSkillHealthCheckMode;
      trialCount?: number;
    },
  ) => Promise<BrowserSkillHealthReport | null>;
  generateBrowserSkillPatchProposal: (assistantId: string, skillId: string, report: BrowserSkillHealthReport) => Promise<void>;
  acceptBrowserSkillPatch: (assistantId: string, skillId: string, patchId: string) => Promise<void>;
  rejectBrowserSkillPatch: (assistantId: string, skillId: string, patchId: string) => Promise<void>;
  setBrowserSkillAutoUseEnabled: (assistantId: string, skillId: string, enabled: boolean) => Promise<void>;
  resumeBrowserTaskRun: (assistantId: string, runId: string) => void;
  restartBrowserTaskRun: (assistantId: string, runId: string) => void;
  setRuntimeStatus: (assistantId: string, status: AssistantRecord['runtime']['status']) => void;
  resetRunSession: (assistantId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  navigateBrowser: (url: string) => void;
  updateBrowserSession: (patch: Partial<BrowserSession>) => void;
}

const buildWorkspaceSnapshotFromState = (
  state: Pick<
    ForgeState,
    | 'workspace'
    | 'builderStyle'
    | 'assistants'
    | 'sources'
    | 'selectedAssistantId'
    | 'lastRoute'
    | 'activity'
    | 'settings'
  >,
): WorkspaceSnapshot => ({
  version: 1,
  updatedAt: nowIso(),
  workspace: state.workspace,
  builderStyle: state.builderStyle,
  assistants: state.assistants,
  sources: state.sources,
  selectedAssistantId: state.selectedAssistantId,
  lastRoute: state.lastRoute,
  activity: state.activity,
  settings: state.settings,
});

const deriveBrowserRunFailureSubcategory = (
  run: BrowserTaskRun,
  failedStep: BrowserTaskRunStep,
): BrowserRunFailureSubcategory | null => {
  const indicatesNoVerifiedPurchaseStateChange = (value: string) =>
    /no fresh cart-state change|no state change|still on (?:the )?product page|cart-success cues|cart-like cues|inline cart cues|approved action/i.test(
      value,
    );

  const failedIRStep = run.taskIR?.steps.find((step) => step.stepKey === failedStep.key) ?? null;
  if (failedIRStep?.failureCategory) {
    return failedIRStep.failureCategory;
  }

  const committedIRStep =
    failedStep.key === 'verify-result-purchase'
      ? run.taskIR?.steps.find((step) => step.stepKey === 'prepare-side-effect') ?? null
      : null;
  if (committedIRStep?.failureCategory) {
    return committedIRStep.failureCategory;
  }

  const stepOutput = failedStep.output as
    | {
        validationCategory?: BrowserPurchaseFailureCategory | null;
      }
    | null;
  if (stepOutput?.validationCategory) {
    return stepOutput.validationCategory;
  }

  const reason = `${failedStep.error || ''}\n${failedStep.verificationNote || ''}\n${run.lastError || ''}`.toLowerCase();
  if (failedStep.kind === 'prepare-side-effect' && /denied|approval/.test(reason)) {
    return 'approval_denied';
  }
  if (/blocked by active capability policy|blocked by the current approval policy|policy/.test(reason)) {
    return 'policy_blocked';
  }
  if (/still loading|failed to establish live content context/.test(reason)) {
    return 'live_content_context_failure';
  }
  if (/could not confirm that the trusted product-page purchase control is still available|assertion failed: selector/i.test(reason)) {
    return 'purchase_control_found_but_not_visible';
  }
  if (/variant|size|color|configuration|disabled/.test(reason)) {
    return /select|choose|size|color|configuration|option/.test(reason)
      ? 'variant_or_option_required'
      : 'purchase_control_found_but_disabled';
  }
  if (/no product-page purchase controls/.test(reason)) {
    return 'no_purchase_control_candidates';
  }
  if (/only related-item|bundle|add-all purchase controls/.test(reason)) {
    return 'only_related_item_controls_found';
  }
  if (/could not map it confidently to add to cart/.test(reason)) {
    return 'primary_control_missing_kind_mapping';
  }
  if (/did not expose a selector stable enough to click safely/.test(reason)) {
    return 'candidate_rejected_no_href_but_button_like';
  }
  if (/none were clearly a trusted primary buy-box target/.test(reason)) {
    return 'found_candidates_but_none_primary';
  }
  if (/trusted product-page purchase control|target was not found|selector/.test(reason)) {
    return failedStep.kind === 'prepare-side-effect' ? 'action_target_not_found' : 'action_target_not_trusted';
  }
  if (failedStep.key === 'verify-result-purchase') {
    return indicatesNoVerifiedPurchaseStateChange(reason)
      ? 'commit_dispatched_no_state_change'
      : 'postcondition_failed';
  }

  return failedStep.kind === 'prepare-side-effect' ? 'unknown_purchase_action_failure' : null;
};

const buildBrowserSkillHealthSummary = (
  computedStatus: BrowserSkillHealthComputedStatus,
  trialCount: number,
  passCount: number,
  recentFailureCategories: BrowserSkillFailureTriageCategory[],
  latestHealthReportPath: string | null,
  healthReasonSummary: string,
  autoUseEnabled = true,
  lastCheckedAt: string | null = nowIso(),
  lastHealthyAt: string | null = computedStatus === 'healthy' ? lastCheckedAt : null,
): BrowserSkillHealthSummary => {
  const effectiveStatus: BrowserSkillHealthStatus = autoUseEnabled ? computedStatus : 'disabled';
  return createDefaultBrowserSkillHealthSummary({
    computedStatus,
    effectiveStatus,
    autoUseEnabled,
    trialCount,
    passCount,
    passRate: trialCount > 0 ? Math.round((passCount / trialCount) * 100) / 100 : null,
    lastCheckedAt,
    lastHealthyAt,
    dominantFailureCategory: recentFailureCategories[0] ?? null,
    recentFailureCategories,
    healthReasonSummary,
    latestHealthReportPath,
  });
};

const inferBrowserSkillHealthComputedStatus = (
  trialCount: number,
  passCount: number,
  failureCategories: BrowserSkillFailureTriageCategory[],
): BrowserSkillHealthComputedStatus => {
  if (trialCount <= 0) {
    return 'unknown';
  }

  const passRate = passCount / trialCount;
  if (passRate >= 1) {
    return 'healthy';
  }
  if (passRate >= 0.5) {
    return 'flaky';
  }
  if (passCount === 0) {
    return uniqueStrings(failureCategories).length <= 1 ? 'broken' : 'degraded';
  }
  return 'degraded';
};

const categorizeBrowserSkillTriage = (
  skill: BrowserSkillPackage,
  run: BrowserTaskRun,
): BrowserSkillFailureTriage => {
  const reason = cleanBrowserOperatorText(
    [
      run.failureAttribution?.reason,
      run.lastError,
      run.lastObservation?.url,
      run.lastObservation?.title,
      run.lastObservation?.text,
      ...run.steps.map((step) => step.error || step.verificationNote || ''),
      run.skillExecution?.fallbackReason,
    ]
      .filter(Boolean)
      .join(' '),
  ).toLowerCase();
  const firstFailedStep = run.failureAttribution?.firstFailedStepKey
    ? getBrowserTaskStepByKey(run, run.failureAttribution.firstFailedStepKey)
    : [...run.steps].find((step) => step.status === 'failed' || step.status === 'blocked') ?? null;
  const failedIRStep = firstFailedStep
    ? run.taskIR?.steps.find((step) => step.stepKey === firstFailedStep.key) ?? null
    : null;
  const fixedSelector = failedIRStep?.actionSpec?.selector ?? null;
  const fixedUrl = failedIRStep?.actionSpec?.url ?? null;
  const evidenceRefs = uniqueStrings([
    run.evidenceBundlePath,
    run.outcomeSummaryPath,
    run.failureAttribution?.evidenceRefs?.[0] ?? null,
  ]);

  const signal = (
    kind: BrowserSkillDriftSignal['kind'],
    severity: BrowserSkillDriftSignal['severity'],
    signalReason: string,
    beforeValue: string | null = null,
    afterValue: string | null = null,
  ) => ({
    kind,
    severity,
    observedAt: nowIso(),
    stepKey: firstFailedStep?.key ?? null,
    reason: signalReason,
    evidenceRef: evidenceRefs[0] ?? null,
    beforeValue,
    afterValue,
  });

  if (run.skillExecution?.fallbackReason === 'skill_contract_not_applicable') {
    return {
      category: 'fallback_before_dispatch',
      reason: 'Compiled skill preflight contract no longer applies cleanly before dispatch.',
      firstFailedStepKey: null,
      evidenceRefs,
      driftSignals: [signal('runtime_fallback_used', 'warning', 'Compiled skill fell back before dispatch.')],
    };
  }

  if (
    /captcha|robot check|unusual traffic|rate limit|temporarily blocked|verify you are human/.test(reason)
  ) {
    return {
      category: 'anti_bot_or_rate_limit',
      reason: 'The site showed anti-bot or traffic-throttling friction during the health check.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [signal('anti_bot_trigger', 'critical', 'Anti-bot or rate-limit signal detected.')],
    };
  }

  if (/sign in|signin|log in|login|account|session expired|verify your identity/.test(reason)) {
    return {
      category: 'auth_or_session_variance',
      reason: 'The skill encountered login, session, or account-state variance.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [signal('auth_flow_variance', 'critical', 'Auth or session flow changed.')],
    };
  }

  if (/bridge|content context|extension|managed browser|browser session|transport/i.test(reason)) {
    return {
      category: 'infrastructure_error',
      reason: 'The skill failed because the browser bridge or runtime transport was unavailable.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [signal('infrastructure_error', 'critical', 'Browser infrastructure error detected.')],
    };
  }

  if (
    run.failureAttribution?.subcategory === 'approval_denied' ||
    /approval denied|user denied|policy blocked|commit not allowed|blocked by policy/.test(reason)
  ) {
    return {
      category: 'policy_or_approval_block',
      reason: 'The run was blocked by approval or commit policy rather than page drift.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [signal('runtime_fallback_used', 'warning', 'Approval or policy blocked the health-check run.')],
    };
  }

  if (
    run.verifierResults.some((item) => item.status === 'failed') &&
    !/selector|anchor|layout|sign in|captcha|robot check/.test(reason)
  ) {
    return {
      category: 'verifier_gap',
      reason: 'Execution progressed, but verifier or contract cues no longer matched the expected success surface.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [
        signal(
          'verifier_contract_mismatch',
          'warning',
          'Verifier or contract cues diverged from the source run.',
          fixedSelector ?? fixedUrl,
          run.lastObservation?.url ?? null,
        ),
      ],
    };
  }

  if (fixedSelector && /selector|not visible|not found|missing|assertion failed/.test(reason)) {
    return {
      category: 'selector_drift',
      reason: 'A fixed or trusted selector from the compiled skill no longer resolved during execution.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [signal('selector_missing', 'critical', 'Selector drift detected.', fixedSelector, null)],
    };
  }

  if (/anchor|result|candidate|target/.test(reason)) {
    return {
      category: 'anchor_drift',
      reason: 'The stable selection anchor used by the compiled skill no longer resolved consistently.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [signal('anchor_mismatch', 'warning', 'Stable anchor mismatch detected.')],
    };
  }

  if (/region|layout|modal|sticky|wrong page|redirect|domain/.test(reason)) {
    return {
      category: 'layout_or_dom_shift',
      reason: 'The page structure changed enough that the compiled skill landed in the wrong DOM region.',
      firstFailedStepKey: firstFailedStep?.key ?? null,
      evidenceRefs,
      driftSignals: [
        signal(
          fixedUrl ? 'domain_redirect_variance' : 'layout_shift',
          'warning',
          'Layout or DOM region changed from the source run.',
          fixedUrl,
          run.lastObservation?.url ?? null,
        ),
      ],
    };
  }

  return {
    category: 'unknown',
    reason:
      skill.skillKind === 'shopping_add_to_cart'
        ? 'The compiled shopping skill failed, but the current evidence did not isolate a single drift class.'
        : 'The compiled skill failed, but the current evidence did not isolate a single drift class.',
    firstFailedStepKey: firstFailedStep?.key ?? null,
    evidenceRefs,
    driftSignals: [signal('unknown', 'warning', 'Health check failed without a more specific drift signature.')],
  };
};

const serializeProductPageActionCandidateForEvidence = (
  candidate: BrowserTaskProductPageActionCandidate | null,
  selectorOverride: string | null = null,
) => {
  if (!candidate) {
    return null;
  }

  return {
    kind: candidate.kind,
    selector: selectorOverride ?? candidate.selector ?? null,
    href: candidate.href,
    visibleText: candidate.visibleText,
    containerHint: candidate.containerHint,
    region: candidate.buyBoxRegion,
    confidence: candidate.confidence,
    disabled: candidate.disabled,
    blockedReason: candidate.blockedReason,
    controlType: candidate.controlType,
    sourcePass: candidate.sourcePass,
    buyBoxSignals: candidate.buyBoxSignals,
  };
};

const selectTopRejectedProductPageActionCandidate = (run: BrowserTaskRun) => {
  const candidates = run.lastObservation?.productPageActionCandidates ?? [];
  return [...candidates]
    .filter((candidate) => candidate.buyBoxRegion !== 'related_item')
    .sort((left, right) => rankTrustedProductPageActionCandidate(right) - rankTrustedProductPageActionCandidate(left))[0] ?? null;
};

const buildPurchaseEvidenceRefs = (run: BrowserTaskRun) => {
  const refs: Record<string, string> = {};
  const prepareSideEffectStep = [...run.steps].reverse().find((step) => step.key === 'prepare-side-effect') ?? null;
  const purchaseVerificationStep = [...run.steps].reverse().find((step) => step.key === 'verify-result-purchase') ?? null;
  const prepareOutput = prepareSideEffectStep?.output as
    | {
        selector?: string | null;
        resolvedProductAction?: BrowserTaskProductPageActionCandidate | null;
        validationPassed?: boolean | null;
        validationReason?: string | null;
        validationCategory?: BrowserPurchaseFailureCategory | null;
        purchaseStateBefore?: BrowserTaskPurchaseStateSnapshot | null;
      }
    | null;
  const purchaseStateAfter = buildShoppingPurchaseStateSnapshot(run.lastObservation);

  if (prepareOutput?.resolvedProductAction) {
    refs.purchaseActionTarget = JSON.stringify(
      serializeProductPageActionCandidateForEvidence(
        prepareOutput.resolvedProductAction,
        prepareOutput.selector ?? prepareOutput.resolvedProductAction.selector ?? null,
      ),
    );
  }

  if (
    prepareOutput?.validationPassed !== undefined ||
    prepareOutput?.validationReason ||
    prepareOutput?.validationCategory
  ) {
    refs.purchaseActionValidation = JSON.stringify({
      passed: prepareOutput?.validationPassed ?? null,
      reason: prepareOutput?.validationReason ?? null,
      category: prepareOutput?.validationCategory ?? null,
    });
  }

  if (!prepareOutput?.resolvedProductAction) {
    const rejectedCandidate = selectTopRejectedProductPageActionCandidate(run);
    if (rejectedCandidate) {
      refs.purchaseRejectedActionTarget = JSON.stringify(
        serializeProductPageActionCandidateForEvidence(rejectedCandidate),
      );
    }
  }

  if (prepareOutput?.purchaseStateBefore) {
    refs.purchaseStateBefore = JSON.stringify(prepareOutput.purchaseStateBefore);
  }

  if (purchaseStateAfter) {
    refs.purchaseStateAfter = JSON.stringify(purchaseStateAfter);
  }

  if (purchaseVerificationStep?.verificationNote || purchaseVerificationStep?.error) {
    refs.purchaseVerification = JSON.stringify({
      status: purchaseVerificationStep.status,
      note: purchaseVerificationStep.verificationNote ?? null,
      error: purchaseVerificationStep.error ?? null,
    });
  }

  if (run.failureAttribution?.subcategory) {
    refs.purchaseFailureCategory = run.failureAttribution.subcategory;
  }

  return refs;
};

const enrichTerminalBrowserTaskRun = (
  workspace: WorkspaceConfig,
  taskDef: BrowserOperatorTaskState,
  run: BrowserTaskRun,
): BrowserTaskRun => {
  let failureAttribution: BrowserRunFailureAttribution | undefined = undefined;
  if (run.status === 'failed' || run.status === 'blocked') {
    const failedStep = run.steps.find((s) => s.status === 'failed' || s.status === 'blocked');
    if (failedStep) {
      const failureReason = failedStep.error || run.lastError || 'Unknown error';
      const approvalBlocked =
        failedStep.kind === 'prepare-side-effect' && run.status === 'blocked' && /approval|denied/i.test(failureReason);
      const failureCategory: BrowserRunFailureAttribution['category'] =
        failedStep.kind === 'navigate' || failedStep.kind === 'search-query' || failedStep.kind === 'open-result'
          ? 'navigation'
          : failedStep.kind === 'extract-results' ||
              failedStep.kind === 'rank-results' ||
              failedStep.kind === 'select-result' ||
              failedStep.kind === 'inspect-page' ||
              failedStep.kind === 'extract-info' ||
              failedStep.kind === 'compare-options' ||
              failedStep.kind === 'capture-structured-output'
            ? 'extraction'
            : failedStep.kind === 'verify-result' || failedStep.kind === 'verify-page'
              ? 'verification'
              : approvalBlocked
                ? 'approval'
                : 'execution';
      const purchaseSubcategory = deriveBrowserRunFailureSubcategory(run, failedStep);
      failureAttribution = {
        firstFailedStepKey: failedStep.key,
        category: failureCategory,
        subcategory: purchaseSubcategory,
        reason: failureReason,
        evidenceRefs: purchaseSubcategory ? [`purchaseFailureCategory=${purchaseSubcategory}`] : [],
      };
    }
  }

  const enrichedRun = {
    ...run,
    taskIR:
      setBrowserTaskIROverallStatus(
        taskDef.taskIR ?? run.taskIR ?? buildBrowserTaskIR(taskDef, workspace.id),
        mapRunStatusToBrowserTaskIROverallStatus(run.status),
      ),
    failureAttribution: failureAttribution ?? null,
  };
  const verifiers = runBrowserVerifiers(enrichedRun);
  const outcomeSummary = generateOutcomeSummary(enrichedRun, verifiers);
  const bundleEvidenceRefs = buildPurchaseEvidenceRefs(enrichedRun);
  const taskIRSummary = buildBrowserTaskIRSummary(enrichedRun.taskIR);
  const commitTransitions = enrichedRun.taskIR?.commitTransitions ?? [];
  const preconditionResults = collectBrowserTaskIRConditionResults(enrichedRun.taskIR, 'pre');
  const postconditionResults = collectBrowserTaskIRConditionResults(enrichedRun.taskIR, 'post');

  const bundle: BrowserRunEvidenceBundle = {
    id: `evidence-${run.id}`,
    runId: run.id,
    workspaceId: workspace.id,
    assistantId: run.assistantId,
    schemaVersion: 'v1',
    createdAt: run.createdAt,
    updatedAt: nowIso(),
    goal: taskDef.sourceGoal || taskDef.prompt,
    normalizedGoal: taskDef.normalizedGoal || taskDef.prompt,
    sourcePrompt: taskDef.prompt,
    runStatus: run.status,
    completionStatus: run.status === 'completed' ? 'success' : run.status,
    firstFailureStepKey: failureAttribution?.firstFailedStepKey ?? null,
    firstFailureReason: failureAttribution?.reason ?? null,
    outcomeSummary,
    verifierResults: verifiers,
    executedSteps: run.steps.map((s) => ({
      stepKey: s.key,
      status: s.status,
      error: s.error,
      effect: s.effectType || classifyBrowserStepEffect(s),
      commitState: enrichedRun.taskIR?.steps.find((step) => step.stepKey === s.key)?.commitState ?? null,
      verificationState: enrichedRun.taskIR?.steps.find((step) => step.stepKey === s.key)?.verificationState ?? null,
    })),
    sideEffectSummary: outcomeSummary.sideEffectsPerformed,
    evidenceRefs: bundleEvidenceRefs,
    effectSummary: run.steps.map((s) => s.effectType || classifyBrowserStepEffect(s)),
    taskIRSummary,
    commitTransitions,
    preconditionResults,
    postconditionResults,
    skillExecutionSummary: run.skillExecution,
    skillId: run.skillExecution?.skillId ?? null,
    sourceSkillVersion: run.skillExecution?.sourceSkillVersion ?? null,
    contractSatisfied: run.skillExecution?.contractSatisfied ?? null,
    fallbackReason: run.skillExecution?.fallbackReason ?? null,
    skillHealthCheckContext: run.skillHealthCheckContext,
    provenance: {
      buyBoxActionResolver: 'v0',
      purchaseFailureCategory: enrichedRun.failureAttribution?.subcategory ?? null,
      browserTaskIR: enrichedRun.taskIR ? 'v1' : null,
      browserSkillExecutionMode: run.skillExecution?.mode ?? null,
    },
    shoppingIntent: run.shoppingIntent,
    selectedResultReason: run.selectedResultReason,
  };

  void workspaceEnvironment.writeBrowserRunEvidenceBundle(workspace, bundle).catch(() => undefined);

  return {
    ...run,
    verifierResults: verifiers,
    outcomeSummary,
    failureAttribution: enrichedRun.failureAttribution,
    evidenceBundlePath: `.forge/browser-runs/${run.id}/evidence.json`,
    skillExecution: run.skillExecution,
    skillHealthCheckContext: run.skillHealthCheckContext,
  };
};

export const useForgeStore = create<ForgeState>()(
  persist(
    (set, get) => ({
      workspace: {
        ...createInitialWorkspace(),
        storageUsed: storageUsedFromSources(initialSources),
      },
      builderStyle: 'operator',
      hasCompletedOnboarding: false,
      onboardingStep: 0,
      hasPersistedStoreHydrated: false,
      assistants: initialAssistants,
      sources: initialSources,
      selectedAssistantId: null,
      lastRoute: '/home',
      activity: initialActivity,
      settings: defaultSettings,
      browserSession: {
        id: createId('browser'),
        url: '',
        title: '',
        isLoading: false,
        lastNavigatedAt: null,
        history: [],
        bridgeStatus: 'disconnected',
        bridgeKind: 'chrome',
        bridgeMode: 'managed-browser',
        preferredBridgeMode: 'browser-extension',
        isManagedSession: true,
        contextLabel: 'Managed browser session',
        usedFallback: false,
        diagnostics: [],
        profileName: null,
        profileDirectory: null,
        sessionId: null,
        targetId: null,
        lastReadAt: null,
        lastError: null,
      },
      lastBrowserIntentNormalizationOutcome: null,
      browserOperatorTasks: {},
      browserTaskRuns: {},
      hydrateWorkspaceSnapshot: (snapshot) =>
        set((state) => ({
          workspace: {
            ...snapshot.workspace,
            storageUsed: storageUsedFromSources(snapshot.sources),
          },
          builderStyle: snapshot.builderStyle,
          assistants: snapshot.assistants.map((assistant) => normalizeAssistant(assistant)),
          sources: upsertSources([], snapshot.sources),
          selectedAssistantId:
            snapshot.selectedAssistantId ??
            snapshot.assistants[0]?.id ??
            null,
          lastRoute: snapshot.lastRoute,
          activity: snapshot.activity,
          settings: normalizeAppSettings(snapshot.settings),
        })),
      setPersistedStoreHydrated: (hydrated) => set({ hasPersistedStoreHydrated: hydrated }),
      recordActivity: (entry) =>
        set((state) => ({
          activity: addActivityEntry(state, entry),
        })),
      completeOnboarding: () => set({ hasCompletedOnboarding: true, onboardingStep: 3 }),
      setOnboardingStep: (step) => set({ onboardingStep: step }),
      updateWorkspace: (patch) =>
        set((state) => ({
          workspace: {
            ...state.workspace,
            ...patch,
          },
        })),
      setBuilderStyle: (style) =>
        set((state) => ({
          builderStyle: style,
          workspace: {
            ...state.workspace,
            builderStyle: style,
          },
        })),
      createAssistant: (name) => {
        const configuration = createDefaultConfiguration(name, get().builderStyle);
        const assistant: AssistantRecord = {
          id: createId('assistant'),
          createdAt: nowIso(),
          activeVersionId: null,
          draft: createDraftState(configuration, null, 'identity'),
          versions: [],
          projectData: createAssistantProjectDataState(),
          runtime: {
            status: 'Idle',
            lastRunAt: null,
            conversation: createRuntimeGreeting(configuration),
            contextNotes: ['Activate the first version before using Run.'],
            artifacts: [],
            activeVersionId: null,
          },
        };

        set((state) => ({
          assistants: [assistant, ...state.assistants],
          selectedAssistantId: assistant.id,
          activity: addActivityEntry(state, {
            assistantId: assistant.id,
            category: 'Assistant',
            title: `${assistant.draft.configuration.name} created`,
            summary: 'A new draft assistant is ready for Build.',
            level: 'Info',
            detail: ['draft.state=created', `assistant.name=${assistant.draft.configuration.name}`],
          }),
        }));

        return assistant.id;
      },
      selectAssistant: (assistantId) => set({ selectedAssistantId: assistantId }),
      setLastRoute: (route) => set({ lastRoute: route }),
      setBuildStep: (assistantId, step) =>
        set((state) => ({
          assistants: state.assistants.map((a) => {
            if (a.id !== assistantId) return a;
            return {
              ...a,
              draft: {
                ...a.draft,
                buildStep: step,
                updatedAt: nowIso(),
              },
            };
          }),
        })),
      updateAssistantIdentity: (assistantId, patch) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) =>
            updateDraftConfiguration(assistant, (configuration) => ({
              ...configuration,
              ...patch,
              summary: patch.purpose ? patch.purpose : configuration.summary,
            })),
          ),
        })),
      importWorkspaceSources: (importedSources) =>
        set((state) => {
          const sources = upsertSources(state.sources, importedSources);
          const workspace = {
            ...state.workspace,
            storageUsed: storageUsedFromSources(sources),
          };

          return {
            workspace,
            sources,
            activity: importedSources.reduce<ActivityEntry[]>(
              (entries, source) =>
                [
                  {
                    id: createId('activity'),
                    timestamp: nowIso(),
                    assistantId: null,
                    category: 'Knowledge',
                    title: source.kind === 'folder' ? 'Folder imported' : 'Source imported',
                    summary: `${source.displayName} was added to the workspace source library.`,
                    level: 'Info',
                    detail: [
                      `source.id=${source.id}`,
                      `source.kind=${source.kind}`,
                      `source.path=${source.originalPath}`,
                      `source.items=${source.itemCount}`,
                    ],
                  },
                  ...entries,
                ],
              state.activity,
            ).slice(0, 60),
          };
        }),
      registerUploadedProjectSources: async (assistantId, importedSources) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const fileSources = importedSources.filter((source) => source.kind === 'file');
        if (!fileSources.length) {
          return;
        }

        const workspacePath = get().workspace.path;
        const records = fileSources.map((source) =>
          buildProjectSourceRecord(assistantId, get().workspace.id, workspacePath, source),
        );

        const existingSources = assistant.projectData.sources;
        const nextSources = records.reduce(upsertAssistantProjectSource, existingSources);
        const addedSources = records.filter(
          (record) =>
            !existingSources.some(
              (existing) =>
                existing.workspaceSourceId === record.workspaceSourceId || existing.dedupeKey === record.dedupeKey,
            ),
        );

        if (!addedSources.length) {
          return;
        }

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              sources: nextSources,
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: addedSources.length === 1 ? 'Project source uploaded' : 'Project sources uploaded',
            summary:
              addedSources.length === 1
                ? `${quoteBrowserOperatorLabel(addedSources[0].originalFilename)} was added as a raw project source.`
                : `${addedSources.length} raw project sources were added for future parsing and curation.`,
            level: 'Info',
            detail: addedSources.map((source) => `projectSource.id=${source.id}`),
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      parseUploadedProjectSources: async (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant || !assistant.projectData.sources.length) {
          return;
        }

        const workspace = get().workspace;
        const workspaceSources = get().sources;
        const parsedSources = await Promise.all(
          assistant.projectData.sources.map(async (source) => {
            const fileExtension = getProjectSourceExtension(source.originalFilename);
            const mimeType = inferProjectSourceMimeType(source.originalFilename);
            const contentCategory = inferProjectSourceContentCategory(source.originalFilename);
            const parserKind = inferProjectSourceParserKind(source.originalFilename, mimeType);
            const normalizedSource: ProjectSourceRecord = {
              ...source,
              fileExtension,
              mimeType,
              contentCategory,
            };
            const workspaceSource =
              workspaceSources.find((item) => item.id === normalizedSource.workspaceSourceId) ?? null;

            if (!workspaceSource) {
              return {
                ...normalizedSource,
                parse: buildFailedProjectSourceParse(
                  normalizedSource,
                  parserKind,
                  contentCategory,
                  'Workspace source is missing and could not be parsed.',
                ),
              };
            }

            if (parserKind === 'none') {
              return {
                ...normalizedSource,
                parse: buildClassifiedOnlyProjectSourceParse(normalizedSource, contentCategory, parserKind),
              };
            }

            let readResult: WorkspaceSourceTextReadResult | null = null;
            try {
              readResult = await workspaceEnvironment.readSourceText(workspace, workspaceSource);
            } catch {
              return {
                ...normalizedSource,
                parse: buildFailedProjectSourceParse(
                  normalizedSource,
                  parserKind,
                  contentCategory,
                  `Could not read text for the ${describeProjectSourceParserKind(parserKind)} source.`,
                ),
              };
            }

            if (!readResult || typeof readResult.content !== 'string') {
              return {
                ...normalizedSource,
                parse: buildFailedProjectSourceParse(
                  normalizedSource,
                  parserKind,
                  contentCategory,
                  `Could not read text for the ${describeProjectSourceParserKind(parserKind)} source.`,
                ),
              };
            }

            try {
              return {
                ...normalizedSource,
                parse: buildParsedProjectSourceParse(
                  normalizedSource,
                  parserKind,
                  contentCategory,
                  readResult.content,
                ),
              };
            } catch {
              return {
                ...normalizedSource,
                parse: buildFailedProjectSourceParse(
                  normalizedSource,
                  parserKind,
                  contentCategory,
                  `Could not parse the ${describeProjectSourceParserKind(parserKind)} source.`,
                  nowIso(),
                  {
                    textPreview:
                      parserKind === 'markdown'
                        ? toCompactProjectSourceText(stripMarkdownForPreview(readResult.content))
                        : toCompactProjectSourceText(readResult.content),
                    lineCount: countProjectSourceLines(readResult.content),
                    characterCount: readResult.content.length,
                  },
                ),
              };
            }
          }),
        );

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              sources: parsedSources,
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: 'Project source summaries refreshed',
            summary: `${parsedSources.length} uploaded source${parsedSources.length === 1 ? '' : 's'} were classified or parsed.`,
            level: 'Info',
            detail: parsedSources.map((source) => `projectSource.id=${source.id}`),
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      prepareWorkspaceSource: async (sourceId) => {
        const source = get().sources.find((item) => item.id === sourceId);
        if (!source || source.prepStatus === 'Prepared') return;

        const updateData = await workspaceEnvironment.prepareSource(get().workspace, source);

        set((state) => {
          const nextSources = state.sources.map((item) =>
            item.id === sourceId ? { ...item, ...updateData } : item,
          );

          // If the source is attached to any drafts, they also need to reflect the new state.
          const nextAssistants = state.assistants.map((assistant) => {
            const hasSource = assistant.draft.configuration.knowledge.some((k) => k.sourceId === sourceId);
            if (!hasSource) return assistant;

            return updateDraftConfiguration(assistant, (config) => ({
              ...config,
              knowledge: config.knowledge.map((k) =>
                k.sourceId === sourceId ? { ...k, prepStatus: updateData.prepStatus } : k,
              ),
            }));
          });

          const isFailed = updateData.prepStatus === 'Failed' || updateData.prepStatus === 'Unsupported';

          return {
            sources: nextSources,
            assistants: nextAssistants,
            activity: addActivityEntry(state, {
              assistantId: null,
              category: 'Knowledge',
              title: isFailed ? 'Source preparation failed' : 'Source prepared',
              summary: isFailed
                ? `${source.displayName} could not be fully prepared for retrieval.`
                : `${source.displayName} is prepared and ready for assistant context.`,
              level: updateData.prepStatus === 'Failed' ? 'Error' : updateData.prepStatus === 'Unsupported' ? 'Warning' : 'Info',
              detail: [
                `source.id=${source.id}`,
                `prep.status=${updateData.prepStatus}`,
                ...(updateData.chunkCount ? [`prep.chunks=${updateData.chunkCount}`] : []),
                ...(updateData.errorReason ? [`error=${updateData.errorReason}`] : []),
              ],
            }),
          };
        });
      },
      attachWorkspaceSource: (assistantId, sourceId) =>
        set((state) => {
          const source = state.sources.find((item) => item.id === sourceId);
          if (!source) {
            return state;
          }

          const assistant = state.assistants.find((item) => item.id === assistantId);
          if (assistant?.draft.configuration.knowledge.some((item) => item.sourceId === sourceId)) {
            return state;
          }

          return {
            assistants: updateAssistantById(state.assistants, assistantId, (assistant) => {
              return updateDraftConfiguration(assistant, (configuration) => ({
                ...configuration,
                knowledge: [...configuration.knowledge, toKnowledgeSource(source)],
              }));
            }),
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Knowledge',
              title: `${source.displayName} attached to draft`,
              summary: 'A workspace source was attached to the current assistant draft.',
              level: source.status === 'Ready' ? 'Info' : 'Warning',
              detail: [`source.id=${source.id}`, `source.kind=${source.kind}`],
            }),
          };
        }),
      detachWorkspaceSource: (assistantId, sourceId) =>
        set((state) => {
          const source = state.sources.find((item) => item.id === sourceId);
          const assistant = state.assistants.find((item) => item.id === assistantId);

          if (!assistant?.draft.configuration.knowledge.some((item) => item.sourceId === sourceId)) {
            return state;
          }

          return {
            assistants: updateAssistantById(state.assistants, assistantId, (assistant) =>
              updateDraftConfiguration(assistant, (configuration) => ({
                ...configuration,
                knowledge: configuration.knowledge.filter((item) => item.sourceId !== sourceId),
              })),
            ),
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Knowledge',
              title: source ? `${source.displayName} detached from draft` : 'Draft knowledge source detached',
              summary: 'A workspace source was removed from the current assistant draft.',
              level: 'Warning',
              detail: [`source.id=${sourceId}`],
            }),
          };
        }),
      setModelMode: (assistantId, modelMode, advancedMode) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) =>
            updateDraftConfiguration(assistant, (configuration) => ({
              ...configuration,
              modelMode,
              advancedMode: advancedMode ?? configuration.advancedMode,
            })),
          ),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Model',
            title: 'Draft model path updated',
            summary: `Draft mode set to ${modelMode}.`,
            level: 'Info',
            detail: [`model.mode=${modelMode}`],
          }),
        })),
      setCapabilityLevel: (assistantId, capabilityId, level) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) =>
            updateDraftConfiguration(assistant, (configuration) => ({
              ...configuration,
              capabilities: configuration.capabilities.map((capability) =>
                capability.id === capabilityId ? { ...capability, level } : capability,
              ),
            })),
          ),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Capabilities',
            title: 'Draft capability boundary updated',
            summary: `Capability ${capabilityId} is now ${level}.`,
            level: level === 'Off' ? 'Warning' : 'Info',
            detail: [`capability.id=${capabilityId}`, `capability.level=${level}`],
          }),
        })),
      setOperatingMode: (assistantId, mode) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) =>
            updateDraftConfiguration(assistant, (configuration) => ({
              ...configuration,
              operatingMode: mode,
            })),
          ),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Capabilities',
            title: 'Draft operating mode updated',
            summary: `Operating mode set to ${mode}.`,
            level: 'Info',
            detail: [`mode=${mode}`],
          }),
        })),
      runValidation: (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return 'Not run';
        }

        const checks = buildChecks(assistant.draft.configuration, get().sources);
        const readiness = readinessFromChecks(checks);

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            draft: {
              ...currentAssistant.draft,
              buildStep: 'validate',
              validation: {
                readiness,
                lastRunAt: nowIso(),
                checks,
              },
              updatedAt: nowIso(),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Validate',
            title: readiness === 'Ready' ? 'Draft validation passed' : 'Draft validation needs attention',
            summary:
              readiness === 'Ready'
                ? 'The draft is ready for activation.'
                : 'The draft still has unresolved build inputs.',
            level: readiness === 'Ready' ? 'Info' : 'Warning',
            detail: checks.map((check) => `${check.id}=${check.status}`),
          }),
        }));

        return readiness;
      },
      activateAssistant: (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return false;
        }

        if (assistant.activeVersionId && !hasPendingDraftChanges(assistant)) {
          return false;
        }

        if (assistant.draft.validation.readiness !== 'Ready' || !assistant.draft.validation.lastRunAt) {
          return false;
        }

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => {
            const label = nextVersionLabel(currentAssistant);
            const newVersion = createVersion(
              currentAssistant.draft.configuration,
              label,
              currentAssistant.activeVersionId
                ? 'Promoted from the pending draft into the live runtime.'
                : 'Activated as the first live version inside ForgeLLM Desktop.',
              'Active',
            );

            return {
              ...currentAssistant,
              activeVersionId: newVersion.id,
              draft: {
                ...createDraftState(newVersion.configuration, newVersion.id, 'activate', nowIso()),
                updatedAt: nowIso(),
              },
              versions: [
                newVersion,
                ...currentAssistant.versions.map((version) => ({
                  ...version,
                  state: 'Archived' as const,
                })),
              ],
              runtime: createRuntimeState(
                newVersion.configuration,
                newVersion.id,
                newVersion.label,
                'Idle',
                currentAssistant.runtime.artifacts,
              ),
            };
          }),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Activate',
            title: 'Draft promoted to live version',
            summary: 'The active runtime now uses the newly activated version.',
            level: 'Info',
            detail: ['draft.state=promoted', 'runtime.surface=Run'],
          }),
        }));

        return true;
      },
      resetDraftToActive: (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const activeVersion = assistant ? getActiveVersion(assistant) : null;

        if (!assistant || !activeVersion || !hasPendingDraftChanges(assistant)) {
          return false;
        }

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            draft: {
              ...createDraftState(activeVersion.configuration, activeVersion.id, 'activate', nowIso()),
              updatedAt: nowIso(),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Draft',
            title: 'Draft reset to live version',
            summary: `Draft changes were discarded and ${activeVersion.label} remains live.`,
            level: 'Warning',
            detail: [`live.version=${activeVersion.label}`, 'draft.state=reset'],
          }),
        }));

        return true;
      },
      appendRunMessage: (assistantId, prompt) => {
        const assistant = get().assistants.find((a) => a.id === assistantId);
        const activeVersion = assistant ? getActiveVersion(assistant) : null;
        if (!assistant || !activeVersion) return;

        const userMessage: RunMessage = {
          id: createId('message'),
          role: 'user',
          content: prompt,
          timestamp: nowIso(),
        };

        const placeholderId = createId('message');
        const placeholderMessage: RunMessage = {
          id: placeholderId,
          role: 'assistant',
          content: 'Searching attached knowledge…',
          timestamp: nowIso(),
          isLoading: true,
        };

        // Optimistic: immediately show user message + loading placeholder
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (a) => ({
            ...a,
            runtime: {
              ...a.runtime,
              status: 'Running',
              lastRunAt: nowIso(),
              conversation: [...a.runtime.conversation, userMessage, placeholderMessage],
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Live runtime updated',
            summary: 'A new task was sent to the active assistant version inside Run.',
            level: 'Info',
            detail: [`prompt.length=${prompt.length}`],
          }),
        }));

        // Intent detection for actions
        const lowerPrompt = prompt.toLowerCase();
        let actionRequest: RunAction | null = null;
        let actionParseError: string | null = null;
        let browserOperatorTask: BrowserOperatorTaskState | null = null;
        let browserTaskRun: BrowserTaskRun | null = null;

        const finalizeActionRequest = (
          nextActionRequest: RunAction,
          nextBrowserOperatorTask: BrowserOperatorTaskState | null,
          nextBrowserTaskRun: BrowserTaskRun | null = null,
          extraDetail: string[] = [],
        ) => {
          const preparedAction = prepareRunActionForExecution(activeVersion.configuration, nextActionRequest);
          const nextAction = preparedAction.action;
          const operatorStepKey =
            typeof nextAction.payload?._operatorStepKey === 'string' ? nextAction.payload._operatorStepKey : null;
          const operatorStep =
            operatorStepKey && nextBrowserTaskRun ? getBrowserTaskStepByKey(nextBrowserTaskRun, operatorStepKey) : null;
          const requiresExplicitApproval = Boolean(nextAction.payload?._operatorForceApproval);
          const approvalReason =
            typeof nextAction.payload?._operatorApprovalReason === 'string'
              ? nextAction.payload._operatorApprovalReason
              : null;
          const pendingActionSummary =
            typeof nextAction.payload?._operatorPendingActionSummary === 'string'
              ? nextAction.payload._operatorPendingActionSummary
              : null;
          const pendingApprovalAction =
            requiresExplicitApproval && nextAction.status === 'Requested'
              ? buildBrowserTaskPendingApprovalAction(nextAction, placeholderId)
              : null;
          const taskIRWithPolicy =
            nextBrowserOperatorTask && operatorStepKey
              ? updateBrowserTaskIRPolicyPrecondition(
                  nextBrowserOperatorTask.taskIR,
                  operatorStepKey,
                  nextAction.status !== 'Denied',
                  nextAction.status === 'Denied'
                    ? 'Blocked by the current browser capability policy.'
                    : 'Commit policy permits the staged browser action.',
                )
              : nextBrowserOperatorTask?.taskIR ?? null;
          const contextualBrowserTask =
            nextBrowserOperatorTask && operatorStep
              ? {
                  ...nextBrowserOperatorTask,
                  currentSubgoal: operatorStep.label,
                  approvalReason,
                  pendingActionSummary,
                  pendingApprovalAction,
                  taskIR:
                    requiresExplicitApproval && nextAction.status === 'Requested'
                      ? setBrowserTaskIROverallStatus(
                          transitionBrowserTaskIRCommitState(taskIRWithPolicy, operatorStepKey, 'awaiting_approval', approvalReason),
                          'awaiting_commit',
                        )
                      : nextAction.status === 'Denied'
                        ? setBrowserTaskIROverallStatus(
                            updateBrowserTaskIRStep(taskIRWithPolicy, operatorStepKey, (step) => ({
                              ...step,
                              failureCategory: 'policy_blocked',
                              notes: [...step.notes, 'Blocked by the current browser capability policy.'],
                            })),
                            'blocked',
                          )
                        : setBrowserTaskIROverallStatus(taskIRWithPolicy, 'ready'),
                }
              : nextBrowserOperatorTask;

          get().updateRunMessage(assistantId, placeholderId, {
            content: buildPreparedActionMessage(
              activeVersion.configuration,
              nextAction,
              preparedAction.compiledCommands,
              preparedAction.compiledFromNaturalLanguage,
            ),
            isLoading: false,
            action: nextAction,
          });

          if (nextBrowserOperatorTask || nextBrowserTaskRun) {
            set((state) => {
              const nextBrowserTaskRuns =
                nextBrowserTaskRun && contextualBrowserTask && operatorStepKey
                  ? {
                      ...state.browserTaskRuns,
                      [nextBrowserTaskRun.id]:
                        nextAction.status === 'Denied'
                          ? (() => {
                              const terminalRun = markBrowserTaskRunBlocked(
                                nextBrowserTaskRun,
                                contextualBrowserTask,
                                operatorStepKey,
                                'This browser step is blocked by the current approval policy.',
                              );
                              return enrichTerminalBrowserTaskRun(get().workspace, contextualBrowserTask, terminalRun);
                            })()
                          : requiresExplicitApproval && nextAction.status === 'Requested'
                      ? markBrowserTaskRunAwaitingApproval(
                          nextBrowserTaskRun,
                          contextualBrowserTask,
                          operatorStepKey,
                          approvalReason,
                          pendingActionSummary,
                        )
                            : markBrowserTaskRunQueued(nextBrowserTaskRun, contextualBrowserTask, operatorStepKey),
                    }
                  : state.browserTaskRuns;

              return {
                browserOperatorTasks:
                  contextualBrowserTask && nextAction.status !== 'Denied'
                    ? {
                        ...state.browserOperatorTasks,
                        [contextualBrowserTask.id]: contextualBrowserTask,
                      }
                    : state.browserOperatorTasks,
                browserTaskRuns: nextBrowserTaskRuns,
              };
            });
          }

          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title: nextBrowserOperatorTask
                ? nextAction.status === 'Denied'
                  ? 'Browser task blocked'
                  : requiresExplicitApproval && nextAction.status === 'Requested'
                    ? 'Browser task awaiting approval'
                  : 'Browser task started'
                : 'Action Requested',
              summary: nextBrowserOperatorTask
                ? nextAction.status === 'Denied'
                  ? `Assistant could not start a browser task because ${nextAction.type} is blocked by policy.`
                  : requiresExplicitApproval && nextAction.status === 'Requested'
                    ? `Assistant prepared a browser side-effect step and is waiting for approval before ${nextAction.type}.`
                  : `Assistant started a browser task with ${nextAction.type}.`
                : `Assistant proposed an action: ${nextAction.type}`,
              level: nextAction.status === 'Denied' ? 'Warning' : 'Info',
              detail: [
                `policy=${preparedAction.requiredLevel}`,
                `mode=${preparedAction.operatingMode}`,
                ...(preparedAction.compiledFromNaturalLanguage ? ['compiledFromNaturalLanguage=true'] : []),
                ...(nextBrowserOperatorTask
                  ? [
                      ...(nextBrowserOperatorTask.sourceSite ? [`browserTask.site=${nextBrowserOperatorTask.sourceSite}`] : []),
                      ...(nextBrowserOperatorTask.sourceGoal ? [`browserTask.goal=${nextBrowserOperatorTask.sourceGoal}`] : []),
                      `browserTask.summary=${nextBrowserOperatorTask.summary}`,
                      `browserTask.query=${nextBrowserOperatorTask.query}`,
                    ]
                  : []),
                ...extraDetail,
                ...preparedAction.compiledCommands.map((command, index) => `compiledCommand${index + 1}=${command}`),
                ...(nextAction.type === 'connect-browser'
                  ? [
                      `attachOnly=${Boolean(nextAction.payload?.attachOnly)}`,
                      ...(nextAction.payload?.profileName ? [`profile=${nextAction.payload.profileName}`] : []),
                      `existingDebugOnly=${Boolean(nextAction.payload?.existingDebugOnly)}`,
                    ]
                  : []),
              ],
            }),
          }));

          if (nextAction.status === 'Approved') {
            void get().resolveRunAction(assistantId, placeholderId, true);
          }
        };

        const finalizeBlockedBrowserTask = (
          taskState: BrowserOperatorTaskState,
          taskRun: BrowserTaskRun,
          reason: string,
          extraDetail: string[] = [],
        ) => {
          const blockedTaskState: BrowserOperatorTaskState = {
            ...taskState,
            taskIR: setBrowserTaskIROverallStatus(taskState.taskIR, 'blocked'),
          };
          get().updateRunMessage(assistantId, placeholderId, {
            content: reason,
            isLoading: false,
            timestamp: nowIso(),
          });

          const terminalRun = enrichTerminalBrowserTaskRun(get().workspace, blockedTaskState, {
            ...taskRun,
            status: 'blocked' as const,
            lastError: reason,
            updatedAt: nowIso(),
            lastCheckpointAt: nowIso(),
            currentStepKey: taskRun.currentStepKey,
            taskIR: blockedTaskState.taskIR,
          });

          set((state) => ({
            browserTaskRuns: {
              ...state.browserTaskRuns,
              [taskRun.id]: terminalRun,
            },
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title: 'Browser task blocked',
              summary: reason,
              level: 'Warning',
              detail: [
                `browserTask.id=${taskRun.id}`,
                ...(blockedTaskState.sourceSite ? [`browserTask.site=${blockedTaskState.sourceSite}`] : []),
                ...(blockedTaskState.sourceGoal ? [`browserTask.goal=${blockedTaskState.sourceGoal}`] : []),
                ...extraDetail,
              ],
            }),
          }));
        };

        const runGroundedRetrievalFallback = () => {
          composeGroundedResponse(activeVersion.configuration, prompt, get().workspace)
            .then((result) => {
              get().updateRunMessage(assistantId, placeholderId, {
                content: result.content,
                sources: result.sources.length > 0 ? result.sources : undefined,
                isLoading: false,
                timestamp: nowIso(),
              });
            })
            .catch(() => {
              get().updateRunMessage(assistantId, placeholderId, {
                content: `${activeVersion.configuration.name} encountered an error while searching attached knowledge. Please try again.`,
                isLoading: false,
                timestamp: nowIso(),
              });
            });
        };

        const getCurrentAssistantProjectExamples = () =>
          get().assistants.find((item) => item.id === assistantId)?.projectData.examples ?? [];
        const getCurrentAssistantBrowserSkills = () =>
          get().assistants.find((item) => item.id === assistantId)?.projectData.browserSkills ?? [];

        const tryNormalizedBrowserTask = (outcome: BrowserIntentNormalizationOutcome) => {
          set((state) => ({
            activity: addActivityEntry(state, buildBrowserIntentNormalizationActivityEntry(assistantId, outcome)),
            lastBrowserIntentNormalizationOutcome: outcome,
          }));

          if (outcome.status !== 'accepted' || !outcome.task) {
            runGroundedRetrievalFallback();
            return;
          }

          const operatorTaskCompilation = compileNormalizedBrowserOperatorTask(
            outcome.task,
            buildNormalizedBrowserOperatorSelectionContext(prompt, outcome.task),
          );
          if (!operatorTaskCompilation) {
            runGroundedRetrievalFallback();
            return;
          }

          const retrievedProjectExamples = retrieveRelevantProjectExamples(
            prompt,
            operatorTaskCompilation,
            getCurrentAssistantProjectExamples(),
          );
          const taskState = createBrowserTaskExecutionState(
            assistantId,
            prompt,
            operatorTaskCompilation,
            get().workspace.id,
            retrievedProjectExamples,
            retrievedProjectExamples.length ? nowIso() : null,
          );
          const taskRun = createBrowserTaskRun(taskState, get().workspace.id);
          if (operatorTaskCompilation.blockedReason) {
            finalizeBlockedBrowserTask(taskState, taskRun, operatorTaskCompilation.blockedReason, [
              'normalizer.used=true',
              ...(outcome.provider ? [`normalizer.provider=${outcome.provider}`] : []),
              ...(outcome.model ? [`normalizer.model=${outcome.model}`] : []),
            ]);
            return;
          }
          const firstStep = getCurrentBrowserTaskStep(taskRun);
          const firstPlan = firstStep ? buildBrowserActionForStep(taskState, firstStep) : null;
          if (!firstPlan) {
            runGroundedRetrievalFallback();
            return;
          }

          const plannedTaskState = applyBrowserTaskPlanContext(taskState, firstStep, firstPlan);
          finalizeActionRequest(createBrowserOperatorRunAction(plannedTaskState, prompt, firstPlan), plannedTaskState, taskRun, [
            'normalizer.used=true',
            ...(outcome.provider ? [`normalizer.provider=${outcome.provider}`] : []),
            ...(outcome.model ? [`normalizer.model=${outcome.model}`] : []),
            `normalizer.site=${outcome.task.site}`,
            `normalizer.goal=${outcome.task.goal}`,
            `normalizer.confidence=${outcome.task.confidence}`,
          ]);
        };
        
        if (lowerPrompt.startsWith('connect browser') || lowerPrompt.startsWith('start browser session')) {
          const wantsExtension =
            lowerPrompt.includes('extension') ||
            lowerPrompt.includes('browser-extension') ||
            lowerPrompt.includes('chrome extension');
          const attachOnly = lowerPrompt.includes('attach-only') || lowerPrompt.includes('attach only');
          const existingDebugOnly =
            lowerPrompt.includes('existing-debug') ||
            lowerPrompt.includes('existing debug') ||
            lowerPrompt.includes('existingdebug');
          const wantsEdge = lowerPrompt.includes('edge');
          const profileMatch = prompt.match(
            /\bprofile\s+(.+?)(?:\s+existing-debug|\s+existing debug|\s+attach-only|\s+attach only)*\s*$/i,
          );
          const profileName = profileMatch?.[1]?.trim() || null;
          actionRequest = {
            id: createId('action'),
            type: 'connect-browser',
            payload: wantsExtension
              ? { bridgeMode: 'browser-extension' as const }
              : { browserKind: wantsEdge ? 'edge' : 'chrome', attachOnly, existingDebugOnly, profileName },
            status: 'Requested',
            requestedAt: nowIso(),
          };
        } else {
          const operatorTaskCompilation = compileBrowserOperatorTask(prompt);
          if (operatorTaskCompilation) {
            const skillSelection = selectMatchingBrowserSkill(
              getCurrentAssistantBrowserSkills(),
              operatorTaskCompilation,
            );
            const selectedSkill = skillSelection && 'bindings' in skillSelection ? skillSelection.skill : null;
            const skillBindings = skillSelection && 'bindings' in skillSelection ? skillSelection.bindings : {};
            const selectedSkillHealth = skillSelection && 'bindings' in skillSelection ? skillSelection.healthSummary : null;
            const effectiveCompilation = selectedSkill
              ? materializeBrowserSkillCompilation(selectedSkill, operatorTaskCompilation, skillBindings)
              : operatorTaskCompilation;
            const skillExecution = selectedSkill
              ? buildBrowserSkillExecutionSummary('compiled_skill', {
                  skillId: selectedSkill.id,
                  skillName: selectedSkill.name,
                  sourceSkillVersion: 'v1',
                  parameterBindings: Object.fromEntries(
                    Object.entries(skillBindings).map(([placeholder, value]) => [
                      placeholder.replace(/^\{\{|\}\}$/g, ''),
                      value,
                    ]),
                  ) as Record<string, string | number>,
                  contractSatisfied: true,
                  sourceRunId: selectedSkill.sourceRunIds[0] ?? null,
                  healthStatus: selectedSkillHealth?.effectiveStatus ?? null,
                  latestHealthReportPath: selectedSkillHealth?.latestHealthReportPath ?? null,
                  healthWarning: selectedSkillHealth ? getBrowserSkillHealthWarning(selectedSkillHealth) : null,
                })
              : skillSelection && 'failureReason' in skillSelection
                ? buildBrowserSkillExecutionSummary('normal_runtime', {
                    contractSatisfied: false,
                    fallbackReason: skillSelection.failureReason,
                    skillId: skillSelection.skill?.id ?? null,
                    skillName: skillSelection.skill?.name ?? null,
                    sourceSkillVersion: skillSelection.skill ? 'v1' : null,
                    sourceRunId: skillSelection.skill?.sourceRunIds[0] ?? null,
                    healthStatus: skillSelection.healthSummary?.effectiveStatus ?? null,
                    latestHealthReportPath: skillSelection.healthSummary?.latestHealthReportPath ?? null,
                  })
                : null;
            const retrievedProjectExamples = retrieveRelevantProjectExamples(
              prompt,
              effectiveCompilation,
              getCurrentAssistantProjectExamples(),
            );
            const taskState = createBrowserTaskExecutionState(
              assistantId,
              prompt,
              effectiveCompilation,
              get().workspace.id,
              retrievedProjectExamples,
              retrievedProjectExamples.length ? nowIso() : null,
              skillExecution,
            );
            const taskRun = createBrowserTaskRun(taskState, get().workspace.id);
            if (effectiveCompilation.blockedReason) {
              finalizeBlockedBrowserTask(taskState, taskRun, effectiveCompilation.blockedReason, [
                ...(effectiveCompilation.missingRequirements ?? []).map(
                  (requirement, index) => `missingRequirement${index + 1}=${requirement}`,
                ),
              ]);
              return;
            }
            const firstStep = getCurrentBrowserTaskStep(taskRun);
            const firstPlan = firstStep ? buildBrowserActionForStep(taskState, firstStep) : null;

            if (!firstPlan) {
              actionParseError = `Could not start browser task "${prompt.trim()}".`;
            } else {
              browserOperatorTask = applyBrowserTaskPlanContext(taskState, firstStep, firstPlan);
              browserTaskRun = taskRun;
              actionRequest = createBrowserOperatorRunAction(browserOperatorTask, prompt, firstPlan);
            }
          } else {
            const unsupportedLocalIntentMessage = getUnsupportedLocalIntentMessage(prompt);
            if (unsupportedLocalIntentMessage) {
              actionParseError = unsupportedLocalIntentMessage;
            } else {
              const browserIntent = compileBrowserIntent(prompt);
              if (browserIntent?.kind === 'error') {
                actionParseError = browserIntent.error;
              } else if (browserIntent) {
                const payload = browserIntent.compiledFromNaturalLanguage
                  ? {
                      ...browserIntent.payload,
                      _compiledFromNaturalLanguage: true,
                      _compiledPrompt: prompt,
                      _compiledCommands: browserIntent.commands,
                    }
                  : browserIntent.payload;
                actionRequest = {
                  id: createId('action'),
                  type: browserIntent.actionType,
                  payload,
                  status: 'Requested',
                  requestedAt: nowIso(),
                };
              }
            }
          }
        }

        if (!actionRequest && !actionParseError && (lowerPrompt.startsWith('open url ') || lowerPrompt.startsWith('open website '))) {
          const url = prompt.replace(/^open (url|website) /i, '').trim();
          actionRequest = {
            id: createId('action'),
            type: 'open-url',
            payload: { url: url.startsWith('http') ? url : `https://${url}` },
            status: 'Requested',
            requestedAt: nowIso()
          };
        } else if (!actionRequest && !actionParseError && lowerPrompt.startsWith('open file ')) {
          const targetPath = prompt.replace(/^open file /i, '').trim();
          actionRequest = {
            id: createId('action'),
            type: 'open-file',
            payload: { path: targetPath },
            status: 'Requested',
            requestedAt: nowIso()
          };
        } else if (!actionRequest && !actionParseError) {
          const unsupportedLocalIntentMessage = getUnsupportedLocalIntentMessage(prompt);
          if (unsupportedLocalIntentMessage) {
            actionParseError = unsupportedLocalIntentMessage;
          }
        }

        if (actionParseError) {
          get().updateRunMessage(assistantId, placeholderId, {
            content: actionParseError,
            isLoading: false,
            timestamp: nowIso(),
          });
          return;
        }

        if (actionRequest) {
          finalizeActionRequest(actionRequest, browserOperatorTask, browserTaskRun);
          return;
        }

        const shouldAttemptNormalization =
          get().settings.privacyMode === 'Connected later' && isLikelyHighLevelBrowserTaskPrompt(prompt);

        if (shouldAttemptNormalization) {
          get().updateRunMessage(assistantId, placeholderId, {
            content: 'Interpreting browser task…',
            isLoading: true,
            timestamp: nowIso(),
          });

          void workspaceEnvironment
            .normalizeBrowserIntent(prompt)
            .then((outcome) => {
              tryNormalizedBrowserTask(outcome);
            })
            .catch(() => {
              const outcome: BrowserIntentNormalizationOutcome = {
                status: 'error',
                provider: null,
                model: null,
                reason: 'backend-unavailable',
              };
              tryNormalizedBrowserTask(outcome);
            });
          return;
        }

        runGroundedRetrievalFallback();
      },
      updateRunMessage: (assistantId, messageId, patch) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (a) => ({
            ...a,
            runtime: {
              ...a.runtime,
              conversation: a.runtime.conversation.map((msg) =>
                msg.id === messageId ? { ...msg, ...patch } : msg,
              ),
            },
          })),
        })),
      resolveRunAction: async (assistantId, messageId, approved) => {
        const assistant = get().assistants.find((a) => a.id === assistantId);
        const activeVersion = assistant ? getActiveVersion(assistant) : null;
        const msg = assistant?.runtime.conversation.find((m) => m.id === messageId);
        const action = msg?.action;
        if (!assistant || !activeVersion || !action || (action.status !== 'Requested' && action.status !== 'Approved')) return;

        const operatorTaskId =
          typeof action.payload?._operatorTaskId === 'string' && action.payload._operatorTaskId.trim().length > 0
            ? action.payload._operatorTaskId.trim()
            : null;
        const operatorStepKey =
          typeof action.payload?._operatorStepKey === 'string' && action.payload._operatorStepKey.trim().length > 0
            ? action.payload._operatorStepKey.trim()
            : null;
        const getBrowserTaskRun = () => (operatorTaskId ? get().browserTaskRuns[operatorTaskId] ?? null : null);
        const getBrowserTaskState = () => {
          if (operatorTaskId && get().browserOperatorTasks[operatorTaskId]) {
            return get().browserOperatorTasks[operatorTaskId];
          }

          const persistedRun = getBrowserTaskRun();
          return persistedRun ? buildBrowserOperatorTaskStateFromRun(persistedRun) : null;
        };
        const clearBrowserTaskApprovalContext = (taskState: BrowserOperatorTaskState): BrowserOperatorTaskState => ({
          ...taskState,
          approvalReason: null,
          pendingActionSummary: null,
          pendingApprovalAction: null,
        });
        const currentBrowserRun = operatorTaskId ? getBrowserTaskRun() : null;
        const currentBrowserTaskState = operatorTaskId ? getBrowserTaskState() : null;
        const currentBrowserStep =
          operatorStepKey && currentBrowserRun ? getBrowserTaskStepByKey(currentBrowserRun, operatorStepKey) : null;
        const matchesPendingApprovalAction = Boolean(
          !currentBrowserRun?.pendingApprovalAction ||
          (
            currentBrowserRun.pendingApprovalAction.actionId === action.id &&
            currentBrowserRun.pendingApprovalAction.stepKey === operatorStepKey &&
            (!currentBrowserRun.pendingApprovalAction.messageId || currentBrowserRun.pendingApprovalAction.messageId === messageId)
          ),
        );
        const isStagedBrowserApproval = Boolean(
          action.payload?._operatorForceApproval &&
          operatorTaskId &&
          operatorStepKey &&
          currentBrowserRun &&
          currentBrowserTaskState &&
          currentBrowserRun.status === 'awaiting_approval' &&
          currentBrowserStep?.kind === 'prepare-side-effect' &&
          matchesPendingApprovalAction,
        );

        const queueBrowserOperatorPlan = (
          taskState: BrowserOperatorTaskState,
          plan: BrowserOperatorActionPlan,
        ) => {
          const existingRun = get().browserTaskRuns[taskState.id] ?? null;
          const queueStep = existingRun ? getBrowserTaskStepByKey(existingRun, plan.stepKey) : null;
          const contextualTaskState = queueStep ? applyBrowserTaskPlanContext(taskState, queueStep, plan) : taskState;
          const nextActionRequest = createBrowserOperatorRunAction(contextualTaskState, contextualTaskState.prompt, plan);
          const preparedNextAction = prepareRunActionForExecution(activeVersion.configuration, nextActionRequest);
          const taskIRWithPolicy = updateBrowserTaskIRPolicyPrecondition(
            contextualTaskState.taskIR,
            plan.stepKey,
            preparedNextAction.action.status !== 'Denied',
            preparedNextAction.action.status === 'Denied' ? 'Blocked by the current browser capability policy.' : 'Commit policy permits the staged browser action.',
          );
          const requiresExplicitApproval = Boolean(preparedNextAction.action.payload?._operatorForceApproval);
          const approvalReason =
            typeof preparedNextAction.action.payload?._operatorApprovalReason === 'string'
              ? preparedNextAction.action.payload._operatorApprovalReason
              : null;
          const pendingActionSummary =
            typeof preparedNextAction.action.payload?._operatorPendingActionSummary === 'string'
              ? preparedNextAction.action.payload._operatorPendingActionSummary
              : null;
          const nextMessageId = createId('message');
          const pendingApprovalAction =
            requiresExplicitApproval && preparedNextAction.action.status === 'Requested'
              ? buildBrowserTaskPendingApprovalAction(preparedNextAction.action, nextMessageId)
              : null;
          const committedTaskState = {
            ...contextualTaskState,
            approvalReason,
            pendingActionSummary,
            pendingApprovalAction,
            taskIR:
              requiresExplicitApproval && preparedNextAction.action.status === 'Requested'
                ? setBrowserTaskIROverallStatus(
                    transitionBrowserTaskIRCommitState(taskIRWithPolicy, plan.stepKey, 'awaiting_approval', approvalReason),
                    'awaiting_commit',
                  )
                : preparedNextAction.action.status === 'Denied'
                  ? setBrowserTaskIROverallStatus(
                      updateBrowserTaskIRStep(taskIRWithPolicy, plan.stepKey, (step) => ({
                        ...step,
                        failureCategory: 'policy_blocked',
                        notes: [...step.notes, 'Blocked by the current browser capability policy.'],
                      })),
                      'blocked',
                    )
                  : setBrowserTaskIROverallStatus(taskIRWithPolicy, 'ready'),
          };
          const nextMessage: RunMessage = {
            id: nextMessageId,
            role: 'assistant',
            content: buildPreparedActionMessage(
              activeVersion.configuration,
              preparedNextAction.action,
              preparedNextAction.compiledCommands,
              preparedNextAction.compiledFromNaturalLanguage,
            ),
            timestamp: nowIso(),
            action: preparedNextAction.action,
          };

          set((state) => ({
            assistants: appendConversationMessage(state.assistants, assistantId, nextMessage),
            browserOperatorTasks:
              preparedNextAction.action.status === 'Denied'
                ? clearBrowserOperatorTask(state.browserOperatorTasks, contextualTaskState.id)
                : {
                    ...state.browserOperatorTasks,
                    [contextualTaskState.id]: committedTaskState,
                  },
            browserTaskRuns: (() => {
              const existingRun = state.browserTaskRuns[contextualTaskState.id];
              if (!existingRun) {
                return state.browserTaskRuns;
              }

              return {
                ...state.browserTaskRuns,
                [contextualTaskState.id]:
                  preparedNextAction.action.status === 'Denied'
                    ? (() => {
                        const terminalRun = markBrowserTaskRunBlocked(
                          existingRun,
                          committedTaskState,
                          plan.stepKey,
                          'This browser step is blocked by the current approval policy.',
                        );
                        return enrichTerminalBrowserTaskRun(get().workspace, committedTaskState, terminalRun);
                      })()
                    : requiresExplicitApproval && preparedNextAction.action.status === 'Requested'
                      ? markBrowserTaskRunAwaitingApproval(
                          existingRun,
                          committedTaskState,
                          plan.stepKey,
                          approvalReason,
                          pendingActionSummary,
                        )
                      : markBrowserTaskRunQueued(existingRun, committedTaskState, plan.stepKey),
              };
            })(),
            activity:
              preparedNextAction.action.status === 'Denied'
                ? addActivityEntry(state, {
                    assistantId,
                    category: 'Run',
                    title: 'Browser task blocked by policy',
                    summary: `Browser task could not continue with ${preparedNextAction.action.type}.`,
                    level: 'Warning',
                    detail: [
                      `browserTask.id=${taskState.id}`,
                      `policy=${preparedNextAction.requiredLevel}`,
                    ],
                  })
                : requiresExplicitApproval && preparedNextAction.action.status === 'Requested'
                  ? addActivityEntry(state, {
                      assistantId,
                      category: 'Run',
                      title: 'Browser task awaiting approval',
                      summary: `Browser task is paused before ${preparedNextAction.action.type}.`,
                      level: 'Info',
                      detail: [
                        `browserTask.id=${contextualTaskState.id}`,
                        ...(approvalReason ? [`approvalReason=${approvalReason}`] : []),
                      ],
                    })
                : state.activity,
          }));

          if (preparedNextAction.action.status === 'Approved') {
            void get().resolveRunAction(assistantId, nextMessageId, true);
          }

          return preparedNextAction.action.status !== 'Denied';
        };

        if (!approved) {
           get().updateRunMessage(assistantId, messageId, {
             content: 'Action was denied by user.',
             action: { ...action, status: 'Denied', completedAt: nowIso(), error: 'User explicitly denied the action.' }
           });
           set((state) => ({
             browserOperatorTasks: operatorTaskId
               ? clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId)
               : state.browserOperatorTasks,
             browserTaskRuns: (() => {
               if (operatorTaskId && operatorStepKey && state.browserTaskRuns[operatorTaskId]) {
                 const currentTaskStateBase =
                   currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId]);
                 const currentTaskState = {
                   ...clearBrowserTaskApprovalContext(currentTaskStateBase),
                   taskIR: setBrowserTaskIROverallStatus(
                     updateBrowserTaskIRStep(
                       transitionBrowserTaskIRCommitState(currentTaskStateBase.taskIR, operatorStepKey, 'denied', 'User denied the staged browser commit.'),
                       operatorStepKey,
                       (step) => ({
                         ...step,
                         failureCategory: 'approval_denied',
                         verificationState:
                           step.postconditions.length > 0 ? 'failed' : step.verificationState,
                       }),
                     ),
                     'blocked',
                   ),
                 };
                 const terminalRun = markBrowserTaskRunBlocked(
                   state.browserTaskRuns[operatorTaskId],
                   currentTaskState,
                   operatorStepKey,
                   'User explicitly denied the next browser step.',
                 );
                 return {
                   ...state.browserTaskRuns,
                   [operatorTaskId]: enrichTerminalBrowserTaskRun(get().workspace, currentTaskState, terminalRun),
                 };
               }
               return state.browserTaskRuns;
             })(),
             activity: addActivityEntry(state, {
                assistantId,
                category: 'Run',
                title: operatorTaskId ? 'Browser task paused by denial' : 'Action Denied',
                summary: `User denied execution of ${action.type}.`,
                level: 'Warning',
                detail: operatorTaskId ? [`browserTask.id=${operatorTaskId}`] : []
             })
           }));
           return;
        }

        const executionAction = isStagedBrowserApproval
          ? {
              ...action,
              payload: clearBrowserOperatorApprovalPayload(action.payload),
            }
          : action;

        if (isStagedBrowserApproval && executionAction.type === 'browser-click') {
          const stagedSelector =
            typeof currentBrowserRun?.pendingApprovalAction?.selector === 'string' &&
            currentBrowserRun.pendingApprovalAction.selector.trim().length > 0
              ? currentBrowserRun.pendingApprovalAction.selector.trim()
              : null;
          if (!stagedSelector) {
            const blockReason = 'I could not confirm a trusted product-page purchase control for the approved action.';
            get().updateRunMessage(assistantId, messageId, {
              content: blockReason,
              action: {
                ...action,
                status: 'Failed',
                completedAt: nowIso(),
                error: blockReason,
              },
            });
            set((state) => ({
              browserOperatorTasks: operatorTaskId
                ? clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId)
                : state.browserOperatorTasks,
              browserTaskRuns:
                operatorTaskId && operatorStepKey && state.browserTaskRuns[operatorTaskId]
                  ? {
                      ...state.browserTaskRuns,
                    [operatorTaskId]: enrichTerminalBrowserTaskRun(
                        get().workspace,
                        {
                          ...(currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId])),
                          taskIR: setBrowserTaskIROverallStatus(
                            updateBrowserTaskIRStep(
                              transitionBrowserTaskIRCommitState(
                                (currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId])).taskIR,
                                operatorStepKey,
                                'failed',
                                blockReason,
                              ),
                              operatorStepKey,
                              (step) => ({
                                ...step,
                                failureCategory: 'action_target_not_found',
                                verificationState: step.postconditions.length > 0 ? 'failed' : step.verificationState,
                              }),
                            ),
                            'blocked',
                          ),
                        },
                        (() => {
                          const blockedRun = markBrowserTaskRunBlocked(
                            state.browserTaskRuns[operatorTaskId],
                            clearBrowserTaskApprovalContext(
                              currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId]),
                            ),
                            operatorStepKey,
                            blockReason,
                          );
                          return {
                            ...blockedRun,
                            steps: updateBrowserTaskRunStep(blockedRun.steps, operatorStepKey, (step) => ({
                              ...step,
                              output: {
                                ...(step.output && typeof step.output === 'object' ? step.output : {}),
                                validationPassed: false,
                                validationReason: blockReason,
                                validationCategory: 'action_target_not_found',
                              },
                            })),
                          };
                        })(),
                      ),
                    }
                  : state.browserTaskRuns,
            }));
            return;
          }

          const workspace = get().workspace;
          let assertResult: { success: boolean; error?: string };
          try {
            const assertPayload = {
              selector: stagedSelector,
              _currentTargetMode: get().browserSession.bridgeMode,
              _preferredTargetMode: get().browserSession.preferredBridgeMode,
            };
            assertResult = await workspaceEnvironment.executeAction(workspace, 'browser-assert-selector', assertPayload);
          } catch (error: any) {
            assertResult = { success: false, error: error?.message || 'Unknown selector assertion failure.' };
          }

          if (!assertResult.success) {
            const blockReason =
              'I could not confirm that the trusted product-page purchase control is still available before clicking it.';
            get().updateRunMessage(assistantId, messageId, {
              content: blockReason,
              action: {
                ...action,
                status: 'Failed',
                completedAt: nowIso(),
                error: assertResult.error || blockReason,
              },
            });
            set((state) => ({
              browserOperatorTasks: operatorTaskId
                ? clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId)
                : state.browserOperatorTasks,
              browserTaskRuns:
                operatorTaskId && operatorStepKey && state.browserTaskRuns[operatorTaskId]
                  ? {
                      ...state.browserTaskRuns,
                    [operatorTaskId]: enrichTerminalBrowserTaskRun(
                        get().workspace,
                        {
                          ...(currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId])),
                          taskIR: setBrowserTaskIROverallStatus(
                            updateBrowserTaskIRStep(
                              transitionBrowserTaskIRCommitState(
                                (currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId])).taskIR,
                                operatorStepKey,
                                'failed',
                                assertResult.error || blockReason,
                              ),
                              operatorStepKey,
                              (step) => ({
                                ...step,
                                failureCategory: 'purchase_control_found_but_not_visible',
                                verificationState: step.postconditions.length > 0 ? 'failed' : step.verificationState,
                              }),
                            ),
                            'blocked',
                          ),
                        },
                        (() => {
                          const blockedRun = markBrowserTaskRunBlocked(
                            state.browserTaskRuns[operatorTaskId],
                            clearBrowserTaskApprovalContext(
                              currentBrowserTaskState ?? buildBrowserOperatorTaskStateFromRun(state.browserTaskRuns[operatorTaskId]),
                            ),
                            operatorStepKey,
                            assertResult.error || blockReason,
                          );
                          return {
                            ...blockedRun,
                            steps: updateBrowserTaskRunStep(blockedRun.steps, operatorStepKey, (step) => ({
                              ...step,
                              output: {
                                ...(step.output && typeof step.output === 'object' ? step.output : {}),
                                validationPassed: false,
                                validationReason: assertResult.error || blockReason,
                                validationCategory: 'purchase_control_found_but_not_visible',
                              },
                            })),
                          };
                        })(),
                      ),
                    }
                  : state.browserTaskRuns,
            }));
            return;
          }
        }

        if (operatorTaskId && operatorStepKey) {
          if (currentBrowserRun && currentBrowserTaskState) {
            const clearedTaskState = clearBrowserTaskApprovalContext(currentBrowserTaskState);
            const runningTaskState = {
              ...clearedTaskState,
              taskIR: setBrowserTaskIROverallStatus(
                isStagedBrowserApproval
                  ? transitionBrowserTaskIRCommitState(
                      clearedTaskState.taskIR,
                      operatorStepKey,
                      'approved',
                      'Approval granted for the staged browser commit.',
                    )
                  : clearedTaskState.taskIR,
                'running',
              ),
            };
            set((state) => ({
              browserOperatorTasks: state.browserOperatorTasks[operatorTaskId]
                ? {
                    ...state.browserOperatorTasks,
                    [operatorTaskId]: runningTaskState,
                  }
                : state.browserOperatorTasks,
              browserTaskRuns: {
                ...state.browserTaskRuns,
                [operatorTaskId]: markBrowserTaskRunRunning(currentBrowserRun, runningTaskState, operatorStepKey),
              },
            }));
          }
        }

        // Execute action
        get().updateRunMessage(assistantId, messageId, {
          content: buildRunningActionMessage(executionAction),
          action: { ...executionAction, status: 'Running' }
        });

        const workspace = get().workspace;
        let result: { success: boolean; error?: string; data?: string; meta?: any };

        // All actions execute on the user's real device via native bridge
        try {
          const actionPayloadWithContext = {
            ...(executionAction.payload || {}),
            _currentTargetMode: get().browserSession.bridgeMode,
            _preferredTargetMode: get().browserSession.preferredBridgeMode,
          };
          result = await workspaceEnvironment.executeAction(workspace, executionAction.type, actionPayloadWithContext);
        } catch (err: any) {
          result = { success: false, error: err.message };
        }

        if (result.meta?.browserBridge) {
          const preferredBridgeModeOverride =
            executionAction.type === 'connect-browser'
              ? executionAction.payload?.bridgeMode === 'browser-extension'
                ? 'browser-extension'
                : (result.meta.browserBridge.mode as BrowserSession['preferredBridgeMode'] | undefined)
              : undefined;
          set((state) => ({
            browserSession: applyBrowserBridgeMeta(
              state.browserSession,
              result.meta.browserBridge as BrowserBridgeMeta,
              preferredBridgeModeOverride,
            ),
          }));
        }

        const currentOperatorTask =
          operatorTaskId && get().browserOperatorTasks[operatorTaskId]
            ? get().browserOperatorTasks[operatorTaskId]
            : null;
        const currentRun = operatorTaskId ? get().browserTaskRuns[operatorTaskId] ?? null : null;
        const currentStep =
          operatorStepKey && currentRun ? getBrowserTaskStepByKey(currentRun, operatorStepKey) : null;
        const completionCheck =
          currentOperatorTask && currentStep && currentStep.kind !== 'prepare-side-effect'
            ? getBrowserOperatorCompletionCheck(currentOperatorTask, currentStep)
            : null;
        const finalStatus = result.success ? 'Completed' : 'Failed';
        get().updateRunMessage(assistantId, messageId, {
          content: result.success
            ? currentStep?.kind === 'prepare-side-effect'
              ? 'Approval granted. Executed the staged browser step.'
              : completionCheck
              ? completionCheck.checkLabel
              : buildCompletedActionMessage(executionAction, result)
            : buildFailedActionMessage(executionAction),
          action: {
            ...executionAction,
            status: finalStatus,
            completedAt: nowIso(),
            result: result.success ? (result.data || 'Success') : undefined,
            error: result.error,
          },
        });

        if (operatorTaskId) {
          const currentTask = get().browserOperatorTasks[operatorTaskId];

          if (currentTask && currentRun && currentStep) {
            if (!result.success) {
              if (
                action.type === 'browser-read-page' &&
                isRecoverableBrowserReadLoadingError(result.error) &&
                Number(currentTask.fallbackCounts[currentStep.key] || 0) < 1
              ) {
                const retryMessage = 'Live page content is still loading. Re-reading the page once.';
                const retryTaskState: BrowserOperatorTaskState = {
                  ...currentTask,
                  lastRecoveryNote: retryMessage,
                  fallbackCounts: {
                    ...currentTask.fallbackCounts,
                    [currentStep.key]: Number(currentTask.fallbackCounts[currentStep.key] || 0) + 1,
                  },
                };

                get().updateRunMessage(assistantId, messageId, {
                  content: retryMessage,
                });
                set((state) => ({
                  browserTaskRuns: {
                    ...state.browserTaskRuns,
                    [operatorTaskId]: markBrowserTaskRunForRetry(
                      state.browserTaskRuns[operatorTaskId],
                      retryTaskState,
                      currentStep.key,
                      currentStep.key,
                      retryMessage,
                    ),
                  },
                }));
                queueBrowserOperatorPlan(retryTaskState, buildBrowserOperatorReadPageRetryPlan(currentStep));
                return;
              }

              set((state) => ({
                browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId),
                browserTaskRuns: (() => {
                  const failedTaskState =
                    currentStep.kind === 'prepare-side-effect'
                      ? {
                          ...currentTask,
                          taskIR: setBrowserTaskIROverallStatus(
                            updateBrowserTaskIRStep(
                              transitionBrowserTaskIRCommitState(
                                currentTask.taskIR,
                                currentStep.key,
                                'failed',
                                result.error || `Failed while executing ${action.type}.`,
                              ),
                              currentStep.key,
                              (step) => ({
                                ...step,
                                failureCategory: 'commit_not_allowed',
                                verificationState: step.postconditions.length > 0 ? 'failed' : step.verificationState,
                              }),
                            ),
                            'failed',
                          ),
                        }
                      : currentTask;
                  const terminalRun = markBrowserTaskRunFailed(
                    state.browserTaskRuns[operatorTaskId],
                    failedTaskState,
                    currentStep.key,
                    result.error || `Failed while executing ${action.type}.`,
                  );
                  return {
                    ...state.browserTaskRuns,
                    [operatorTaskId]: enrichTerminalBrowserTaskRun(get().workspace, failedTaskState, terminalRun),
                  };
                })(),
                activity: addActivityEntry(state, {
                  assistantId,
                  category: 'Run',
                  title: 'Browser task failed',
                  summary: `Browser task stopped after ${action.type} failed.`,
                  level: 'Error',
                  detail: [
                    `browserTask.id=${operatorTaskId}`,
                    ...(currentTask.sourceSite ? [`browserTask.site=${currentTask.sourceSite}`] : []),
                    ...(currentTask.sourceGoal ? [`browserTask.goal=${currentTask.sourceGoal}`] : []),
                    ...(result.error ? [`error=${result.error}`] : []),
                  ],
                }),
              }));
            } else {
              const previousObservation = currentTask.lastObservation;
              const resultObservation = getBrowserOperatorResultObservation(result);
              let nextTaskState: BrowserOperatorTaskState =
                action.type === 'browser-read-page' && resultObservation
                  ? {
                      ...currentTask,
                      lastObservation: resultObservation,
                    }
                  : currentTask;

              let workingRun = currentRun;
              let shouldStopOperatorLoop = false;
              let completionSuccessNote: string | null = null;
              const stepOutput = buildBrowserTaskStepOutput(
                currentStep,
                nextTaskState,
                resultObservation ?? nextTaskState.lastObservation,
              );
              const completedStepOutput =
                currentStep.kind === 'prepare-side-effect'
                  ? {
                      actionType: executionAction.type,
                      selector:
                        typeof executionAction.payload?.selector === 'string'
                          ? executionAction.payload.selector
                          : null,
                      url:
                        typeof executionAction.payload?.url === 'string'
                          ? executionAction.payload.url
                          : null,
                      resolvedProductAction: currentBrowserRun?.pendingApprovalAction?.resolvedProductAction ?? null,
                      validationPassed: currentBrowserRun?.pendingApprovalAction?.validationPassed ?? null,
                      validationReason: currentBrowserRun?.pendingApprovalAction?.validationReason ?? null,
                      validationCategory: currentBrowserRun?.pendingApprovalAction?.validationCategory ?? null,
                      purchaseStateBefore: currentBrowserRun?.pendingApprovalAction?.purchaseStateBefore ?? null,
                    }
                  : stepOutput;

              if (completionCheck) {
                const observationForCheck =
                  action.type === 'browser-read-page'
                    ? nextTaskState.lastObservation
                    : resultObservation ?? nextTaskState.lastObservation;
                const evaluation = evaluateBrowserOperatorExpectation(
                  completionCheck.verification,
                  observationForCheck,
                  previousObservation,
                  stepOutput,
                );
                const verificationSuccessLabel = evaluation.note || completionCheck.successLabel;
                const verificationFailureLabel = evaluation.note || completionCheck.failureLabel;

                if (evaluation.success) {
                  completionSuccessNote = verificationSuccessLabel;
                  get().updateRunMessage(assistantId, messageId, {
                    content: verificationSuccessLabel,
                  });
                } else {
                  const fallbackStepKey = completionCheck.fallbackStepKey;
                  const fallbackCount = fallbackStepKey
                    ? Number(nextTaskState.fallbackCounts[fallbackStepKey] || 0)
                    : 0;
                  const fallbackStep =
                    fallbackStepKey ? getBrowserTaskStepByKey(currentRun, fallbackStepKey) : null;
                  const fallbackPlan =
                    fallbackStep && fallbackCount < completionCheck.retryLimit
                      ? buildBrowserOperatorFallbackPlan(nextTaskState, fallbackStep)
                      : null;

                  if (fallbackStepKey && fallbackPlan) {
                    nextTaskState = {
                      ...nextTaskState,
                      lastRecoveryNote: verificationFailureLabel,
                      fallbackCounts: {
                        ...nextTaskState.fallbackCounts,
                        [fallbackStepKey]: fallbackCount + 1,
                      },
                    };
                    get().updateRunMessage(assistantId, messageId, {
                      content: verificationFailureLabel,
                    });
                    set((state) => ({
                      browserTaskRuns: {
                        ...state.browserTaskRuns,
                        [operatorTaskId]: markBrowserTaskRunForRetry(
                          state.browserTaskRuns[operatorTaskId],
                          nextTaskState,
                          currentStep.key,
                          fallbackStepKey,
                          verificationFailureLabel,
                        ),
                      },
                    }));
                    queueBrowserOperatorPlan(nextTaskState, fallbackPlan);
                    shouldStopOperatorLoop = true;
                  } else {
                    const failedTaskState =
                      currentStep.key === 'verify-result-purchase'
                        ? {
                            ...nextTaskState,
                            taskIR: setBrowserTaskIROverallStatus(
                              updateBrowserTaskIRStep(
                                transitionBrowserTaskIRCommitState(
                                  nextTaskState.taskIR,
                                  'prepare-side-effect',
                                  'failed',
                                  verificationFailureLabel,
                                ),
                                'prepare-side-effect',
                                (step) => ({
                                  ...step,
                                  failureCategory:
                                    /no fresh cart-state change|no state change|still on (?:the )?product page|cart-success cues|cart-like cues|inline cart cues|approved action/i.test(
                                      verificationFailureLabel,
                                    )
                                      ? 'commit_dispatched_no_state_change'
                                      : 'postcondition_failed',
                                  verificationState: 'failed',
                                  postconditions: step.postconditions.map((condition) => ({
                                    ...condition,
                                    status: 'failed',
                                    reason: verificationFailureLabel,
                                  })),
                                  notes: [...step.notes, verificationFailureLabel],
                                }),
                              ),
                              'failed',
                            ),
                          }
                        : nextTaskState;
                    const failureMessage: RunMessage = {
                      id: createId('message'),
                      role: 'assistant',
                      content: verificationFailureLabel,
                      timestamp: nowIso(),
                    };

                    get().updateRunMessage(assistantId, messageId, {
                      content: verificationFailureLabel,
                    });
                    set((state) => ({
                      assistants: appendConversationMessage(state.assistants, assistantId, failureMessage),
                      browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId),
                      browserTaskRuns: (() => {
                        const terminalRun = markBrowserTaskRunFailed(
                          state.browserTaskRuns[operatorTaskId],
                          failedTaskState,
                          currentStep.key,
                          verificationFailureLabel,
                        );
                        return {
                          ...state.browserTaskRuns,
                          [operatorTaskId]: enrichTerminalBrowserTaskRun(get().workspace, failedTaskState, terminalRun),
                        };
                      })(),
                      activity: addActivityEntry(state, {
                        assistantId,
                        category: 'Run',
                        title: 'Browser task failed completion check',
                        summary: `Browser task stopped after ${currentStep.key} did not reach the expected page state.`,
                        level: 'Warning',
                        detail: [
                          `browserTask.id=${operatorTaskId}`,
                          ...(nextTaskState.sourceSite ? [`browserTask.site=${nextTaskState.sourceSite}`] : []),
                          ...(nextTaskState.sourceGoal ? [`browserTask.goal=${nextTaskState.sourceGoal}`] : []),
                          ...(observationForCheck?.url ? [`pageUrl=${observationForCheck.url}`] : []),
                        ],
                      }),
                    }));
                    shouldStopOperatorLoop = true;
                  }
                }
              }

              if (!shouldStopOperatorLoop && get().browserOperatorTasks[operatorTaskId]) {
                if (currentStep.kind === 'prepare-side-effect') {
                  nextTaskState = {
                    ...nextTaskState,
                    taskIR: setBrowserTaskIROverallStatus(
                      updateBrowserTaskIRStep(
                        transitionBrowserTaskIRCommitState(
                          nextTaskState.taskIR,
                          currentStep.key,
                          'committed',
                          'Committed the approved browser side effect.',
                        ),
                        currentStep.key,
                        (step) => ({
                          ...step,
                          verificationState: step.postconditions.length > 0 ? 'pending' : 'passed',
                          notes: [...step.notes, 'Committed the approved browser side effect.'],
                        }),
                      ),
                      'running',
                    ),
                  };
                } else if (currentStep.key === 'verify-result-purchase') {
                  const verificationNote =
                    completionSuccessNote ?? completionCheck?.successLabel ?? 'Verified the post-commit shopping state change.';
                  nextTaskState = {
                    ...nextTaskState,
                    taskIR: setBrowserTaskIROverallStatus(
                      updateBrowserTaskIRStep(
                        transitionBrowserTaskIRCommitState(
                          nextTaskState.taskIR,
                          'prepare-side-effect',
                          'verified',
                          verificationNote,
                        ),
                        'prepare-side-effect',
                        (step) => ({
                          ...step,
                          verificationState: 'passed',
                          postconditions: withBrowserActionPostconditionStatus(
                            withBrowserActionPostconditionStatus(
                              withBrowserActionPostconditionStatus(
                                withBrowserActionPostconditionStatus(
                                  step.postconditions,
                                  'cart_redirect_or_inline_success',
                                  'passed',
                                  verificationNote,
                                ),
                                'cart_state_changed',
                                'passed',
                                verificationNote,
                              ),
                              'verification_step_passed',
                              'passed',
                              verificationNote,
                            ),
                            'confirmation_surface_visible',
                            'passed',
                            verificationNote,
                          ),
                          notes: [...step.notes, verificationNote],
                          failureCategory: null,
                        }),
                      ),
                      'running',
                    ),
                  };
                }

                workingRun = markBrowserTaskRunCompleted(
                  workingRun,
                  nextTaskState,
                  currentStep.key,
                  completedStepOutput,
                  currentStep.kind === 'prepare-side-effect'
                    ? 'Approval granted for the staged browser action.'
                    : completionCheck
                      ? completionSuccessNote ?? completionCheck.successLabel
                      : null,
                );

                const advanced = advanceBrowserTaskAfterInternalStep(
                  nextTaskState,
                  workingRun,
                  get().workspace.id,
                  get().assistants.find((item) => item.id === assistantId)?.projectData.examples ?? [],
                );
                nextTaskState = advanced.task;
                workingRun = advanced.run;

                if (advanced.error) {
                  const blockedStep =
                    getCurrentBrowserTaskStep(advanced.run) ??
                    [...advanced.run.steps].reverse().find((step) => step.status === 'blocked') ??
                    null;
                  const failureMessage: RunMessage = {
                    id: createId('message'),
                    role: 'assistant',
                    content: advanced.error,
                    timestamp: nowIso(),
                  };

                  const terminalRun = enrichTerminalBrowserTaskRun(get().workspace, nextTaskState, advanced.run);

                  set((state) => ({
                    assistants: appendConversationMessage(state.assistants, assistantId, failureMessage),
                    browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId),
                    browserTaskRuns: {
                      ...state.browserTaskRuns,
                      [operatorTaskId]: terminalRun,
                    },
                    activity: addActivityEntry(state, {
                      assistantId,
                      category: 'Run',
                      title: 'Browser task blocked',
                      summary: blockedStep
                        ? `Browser task stopped during ${blockedStep.label.toLowerCase()}.`
                        : 'Browser task stopped during an internal checkpoint step.',
                      level: 'Warning',
                      detail: [
                        `browserTask.id=${operatorTaskId}`,
                        ...(blockedStep ? [`browserTask.step=${blockedStep.key}`] : []),
                        ...(nextTaskState.sourceSite ? [`browserTask.site=${nextTaskState.sourceSite}`] : []),
                        ...(nextTaskState.sourceGoal ? [`browserTask.goal=${nextTaskState.sourceGoal}`] : []),
                      ],
                    }),
                  }));
                } else if (!advanced.nextPlan) {
                  nextTaskState = {
                    ...nextTaskState,
                    finalSummary: buildBrowserTaskFinalSummary(nextTaskState, workingRun),
                  };
                  workingRun = enrichTerminalBrowserTaskRun(get().workspace, nextTaskState, {
                    ...workingRun,
                    finalSummary: nextTaskState.finalSummary,
                  });
                  set((state) => ({
                    assistants: nextTaskState.capturedArtifact
                      ? updateAssistantById(state.assistants, assistantId, (assistant) => ({
                          ...assistant,
                          runtime: {
                            ...assistant.runtime,
                            artifacts: upsertAssistantRunArtifact(
                              assistant.runtime.artifacts,
                              nextTaskState.capturedArtifact!,
                            ),
                          },
                        }))
                      : state.assistants,
                    browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, operatorTaskId),
                    browserTaskRuns: {
                      ...state.browserTaskRuns,
                      [operatorTaskId]: workingRun,
                    },
                    activity: addActivityEntry(state, {
                      assistantId,
                      category: 'Run',
                      title: 'Browser task completed',
                      summary: `Completed ${nextTaskState.summary.toLowerCase()}.`,
                      level: 'Info',
                      detail: [
                        `browserTask.id=${operatorTaskId}`,
                        ...(nextTaskState.sourceSite ? [`browserTask.site=${nextTaskState.sourceSite}`] : []),
                        ...(nextTaskState.sourceGoal ? [`browserTask.goal=${nextTaskState.sourceGoal}`] : []),
                        `browserTask.steps=${workingRun.steps.length}`,
                        ...(nextTaskState.selectedResultText
                          ? [`browserTask.selected=${nextTaskState.selectedResultText}`]
                          : []),
                        ...(nextTaskState.selectedResultReason
                          ? [`browserTask.selectionReason=${nextTaskState.selectedResultReason}`]
                          : []),
                        ...(nextTaskState.capturedArtifact
                          ? [`browserTask.capturedUrl=${nextTaskState.capturedArtifact.selectedUrl}`]
                          : []),
                      ],
                    }),
                  }));

                  if (nextTaskState.capturedArtifact && get().hasCompletedOnboarding) {
                    void workspaceEnvironment
                      .saveSnapshot(buildWorkspaceSnapshotFromState(get()))
                      .catch(() => undefined);
                  }
                } else {
                  set((state) => ({
                    browserTaskRuns: {
                      ...state.browserTaskRuns,
                      [operatorTaskId]: workingRun,
                    },
                  }));
                  queueBrowserOperatorPlan(nextTaskState, advanced.nextPlan);
                }
              }
            }
          }
        }

        // Post-execution loop closure for read-file
        if (result.success && action.type === 'read-file') {
          const followUpId = createId('message');
          set((state) => ({
            assistants: updateAssistantById(state.assistants, assistantId, (a) => ({
              ...a,
              runtime: {
                ...a.runtime,
                conversation: [
                  ...a.runtime.conversation,
                  {
                    id: followUpId,
                    role: 'assistant',
                    content: `I've successfully read \`${action.payload.path}\` (${result.data?.length ?? 0} characters).`,
                    timestamp: nowIso()
                  }
                ]
              }
            }))
          }));
        }

        // Post-execution for external URL open
        if (result.success && action.type === 'open-url' && action.payload.url) {
          const followUpId = createId('message');
          set((state) => ({
            assistants: updateAssistantById(state.assistants, assistantId, (a) => ({
              ...a,
              runtime: {
                ...a.runtime,
                conversation: [
                  ...a.runtime.conversation,
                  {
                    id: followUpId,
                    role: 'assistant',
                    content: `Opened **${action.payload.url}** in your default browser.`,
                    timestamp: nowIso()
                  }
                ]
              }
            }))
          }));
        }

        if (
          result.success &&
          action.type === 'browser-read-page' &&
          result.data &&
          !action.payload?._operatorSuppressReadFollowUp
        ) {
          const followUpId = createId('message');
          const readContent = result.data || 'No page content was returned by the browser bridge.';
          set((state) => ({
            assistants: updateAssistantById(state.assistants, assistantId, (a) => ({
              ...a,
              runtime: {
                ...a.runtime,
                conversation: [
                  ...a.runtime.conversation,
                  {
                    id: followUpId,
                    role: 'assistant',
                    content: readContent,
                    timestamp: nowIso(),
                  },
                ],
              },
            })),
          }));
        }

        set((state) => ({
           activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title: result.success ? 'Action Executed' : 'Action Failed',
              summary: `Execution of ${action.type} ${result.success ? 'succeeded' : 'failed'}.`,
              level: result.success ? 'Info' : 'Error',
              detail: result.error ? [`error=${result.error}`] : []
           })
        }));
      },
      promoteBrowserArtifactToProjectExample: (assistantId, artifactId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const artifact = assistant.runtime.artifacts.find(
          (item): item is BrowserTaskCapturedArtifact =>
            item.kind === 'browser-captured-result' && item.id === artifactId,
        );

        if (!artifact || artifact.assistantId !== assistantId) {
          return;
        }

        if (assistant.projectData.examples.some((example) => example.sourceArtifactId === artifact.id)) {
          return;
        }

        const projectExample = buildProjectExampleRecord(artifact);

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              examples: upsertAssistantProjectExample(currentAssistant.projectData.examples, projectExample),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: 'Browser artifact promoted',
            summary: `Saved ${quoteBrowserOperatorLabel(projectExample.title)} as a project example.`,
            level: 'Info',
            detail: [
              `artifact.id=${artifact.id}`,
              `projectExample.id=${projectExample.id}`,
              `projectExample.url=${projectExample.sourceUrl}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          void workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      promoteParsedProjectSourceToProjectExample: (assistantId, sourceId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const source = assistant.projectData.sources.find((item) => item.id === sourceId) ?? null;
        if (!source || source.assistantId !== assistantId || source.parse?.status !== 'parsed') {
          return;
        }
        const parsedSource = source as ProjectSourceRecord & { parse: ProjectSourceParse & { status: 'parsed' } };

        if (assistant.projectData.examples.some((example) => example.sourceId === source.id)) {
          return;
        }

        const projectExample = buildProjectExampleRecordFromSource(parsedSource);

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              examples: upsertAssistantProjectExample(currentAssistant.projectData.examples, projectExample),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: 'Uploaded source promoted',
            summary: `Saved ${quoteBrowserOperatorLabel(projectExample.title)} as a project example.`,
            level: 'Info',
            detail: [
              `projectSource.id=${source.id}`,
              `workspaceSource.id=${source.workspaceSourceId}`,
              `projectExample.id=${projectExample.id}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          void workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      addProjectExampleToDefaultDataset: (assistantId, exampleId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const projectExample =
          assistant.projectData.examples.find((example) => example.id === exampleId) ?? null;
        if (!projectExample || projectExample.assistantId !== assistantId) {
          return;
        }

        const existingDataset = getAssistantDefaultProjectDataset(assistant);
        if (existingDataset?.items.some((item) => item.sourceExampleId === projectExample.id)) {
          return;
        }

        const addedAt = nowIso();
        const defaultDataset =
          existingDataset ??
          buildDefaultProjectDataset(
            assistantId,
            projectExample.workspaceId,
            addedAt,
          );
        const datasetItem = buildProjectDatasetItemRecord(defaultDataset, projectExample, addedAt);
        const nextDataset = upsertProjectDatasetItem(defaultDataset, datasetItem);

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              datasets: upsertAssistantProjectDataset(currentAssistant.projectData.datasets, nextDataset),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: 'Project example added to dataset',
            summary: `Added ${quoteBrowserOperatorLabel(projectExample.title)} to ${quoteBrowserOperatorLabel(nextDataset.name)}.`,
            level: 'Info',
            detail: [
              `projectExample.id=${projectExample.id}`,
              `dataset.id=${nextDataset.id}`,
              `datasetItem.id=${datasetItem.id}`,
              ...(datasetItem.sourceUrl ? [`datasetItem.sourceUrl=${datasetItem.sourceUrl}`] : []),
              ...(datasetItem.sourcePath ? [`datasetItem.sourcePath=${datasetItem.sourcePath}`] : []),
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          void workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      prepareDefaultDatasetExport: async (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const defaultDataset = getAssistantDefaultProjectDataset(assistant);
        if (!defaultDataset || defaultDataset.items.length === 0) {
          return;
        }

        const existingExport = getAssistantProjectDatasetExport(assistant, defaultDataset.id);
        const exportedAt = nowIso();
        const exportId = existingExport?.id ?? buildProjectDatasetExportId(defaultDataset.id);
        const exportPayload = await buildPreparedDatasetExportPayload(
          get().workspace,
          defaultDataset,
          exportId,
          exportedAt,
          assistant.projectData.examples,
          assistant.projectData.sources,
          get().sources,
        );

        let exportResult: { exportedPath: string };
        try {
          exportResult = await workspaceEnvironment.writeDatasetExport(get().workspace, exportPayload);
        } catch (error) {
          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Knowledge',
              title: 'Dataset preparation failed',
              summary: `Could not prepare ${quoteBrowserOperatorLabel(defaultDataset.name)} for future training use.`,
              level: 'Error',
              detail: [
                `dataset.id=${defaultDataset.id}`,
                `error=${error instanceof Error ? error.message : String(error)}`,
              ],
            }),
          }));
          return;
        }

        const datasetExport = buildProjectDatasetExportRecord(
          defaultDataset,
          exportResult.exportedPath,
          {
            recordCount: exportPayload.recordCount,
            sourceItemCount: exportPayload.sourceItemCount,
            textReadyRecordCount: exportPayload.textReadyRecordCount,
          },
          exportedAt,
          existingExport,
        );

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              datasetExports: upsertAssistantProjectDatasetExport(
                currentAssistant.projectData.datasetExports,
                datasetExport,
              ),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: 'Dataset prepared',
            summary: `Prepared ${datasetExport.recordCount} curated records from ${quoteBrowserOperatorLabel(defaultDataset.name)} for future training or generation use.`,
            level: 'Info',
            detail: [
              `dataset.id=${defaultDataset.id}`,
              `datasetExport.id=${datasetExport.id}`,
              `datasetExport.recordCount=${datasetExport.recordCount}`,
              `datasetExport.textReadyRecordCount=${datasetExport.textReadyRecordCount}`,
              `datasetExport.exportedPath=${datasetExport.exportedPath}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      createTrainingDraftFromDefaultDatasetExport: async (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const defaultDataset = getAssistantDefaultProjectDataset(assistant);
        if (!defaultDataset) {
          return;
        }

        const datasetExport = getAssistantProjectDatasetExport(assistant, defaultDataset.id);
        if (!datasetExport) {
          return;
        }

        const existingDraft = getAssistantProjectTrainingDraft(assistant, datasetExport.id);
        const updatedAt = nowIso();
        const trainingDraftId = existingDraft?.id ?? buildProjectTrainingDraftId(datasetExport.id);
        const createdAt = existingDraft?.createdAt ?? updatedAt;
        const manifestPayload = buildProjectTrainingDraftManifestPayload(
          defaultDataset,
          datasetExport,
          trainingDraftId,
          createdAt,
          updatedAt,
        );

        let manifestResult: { manifestPath: string };
        try {
          manifestResult = await workspaceEnvironment.writeTrainingDraftManifest(get().workspace, manifestPayload);
        } catch (error) {
          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Knowledge',
              title: 'Training draft creation failed',
              summary: `Could not create a training draft for ${quoteBrowserOperatorLabel(defaultDataset.name)}.`,
              level: 'Error',
              detail: [
                `dataset.id=${defaultDataset.id}`,
                `datasetExport.id=${datasetExport.id}`,
                `error=${error instanceof Error ? error.message : String(error)}`,
              ],
            }),
          }));
          return;
        }

        let manifestExists: boolean | null = null;
        let manifestVerifiedAt: string | null = null;
        try {
          const verificationResult = await workspaceEnvironment.verifyTrainingDraftManifest(
            get().workspace,
            manifestResult.manifestPath,
          );
          manifestExists = verificationResult.exists;
          manifestVerifiedAt = nowIso();
        } catch {}

        const trainingDraft = buildProjectTrainingDraftRecord(
          defaultDataset,
          datasetExport,
          manifestResult.manifestPath,
          createdAt,
          updatedAt,
          existingDraft,
          {
            manifestExists,
            manifestVerifiedAt,
          },
        );

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              trainingDrafts: upsertAssistantProjectTrainingDraft(
                currentAssistant.projectData.trainingDrafts,
                trainingDraft,
              ),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Knowledge',
            title: existingDraft ? 'Training draft refreshed' : 'Training draft created',
            summary: `Created a future training package manifest for ${quoteBrowserOperatorLabel(defaultDataset.name)}.`,
            level: 'Info',
            detail: [
              `dataset.id=${defaultDataset.id}`,
              `datasetExport.id=${datasetExport.id}`,
              `trainingDraft.id=${trainingDraft.id}`,
              `trainingDraft.recordCount=${trainingDraft.recordCount}`,
              `trainingDraft.textReadyRecordCount=${trainingDraft.textReadyRecordCount}`,
              `trainingDraft.manifestPath=${trainingDraft.manifestPath}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      verifyTrainingDraftManifest: async (assistantId, trainingDraftId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const trainingDraft =
          assistant.projectData.trainingDrafts.find((candidate) => candidate.id === trainingDraftId) ?? null;
        if (!trainingDraft) {
          return;
        }

        const verificationResult = await workspaceEnvironment.verifyTrainingDraftManifest(
          get().workspace,
          trainingDraft.manifestPath,
        );
        const manifestVerifiedAt = nowIso();

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              trainingDrafts: upsertAssistantProjectTrainingDraft(currentAssistant.projectData.trainingDrafts, {
                ...trainingDraft,
                manifestExists: verificationResult.exists,
                manifestVerifiedAt,
              }),
            },
          })),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      createInstalledAssistantPackageFromAssistant: async (assistantId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const defaultDataset = getAssistantDefaultProjectDataset(assistant);
        const datasetExport = defaultDataset ? getAssistantProjectDatasetExport(assistant, defaultDataset.id) : null;
        const trainingDraft = datasetExport ? getAssistantProjectTrainingDraft(assistant, datasetExport.id) : null;
        const existingPackage = getAssistantInstalledProjectPackage(assistant);
        const updatedAt = nowIso();
        const packageId = existingPackage?.id ?? buildProjectAssistantPackageId(assistant.id);
        const createdAt = existingPackage?.createdAt ?? updatedAt;
        const workspaceId = get().workspace.id;
        const summary = buildProjectAssistantPackageSummary(assistant, Boolean(trainingDraft));
        const writePayload = buildProjectAssistantPackageWritePayload(
          assistant,
          workspaceId,
          summary,
          packageId,
          createdAt,
          updatedAt,
          datasetExport,
          trainingDraft,
        );

        let packageWriteResult: {
          packagePath: string;
          manifestPath: string;
          snapshotPath: string;
        };
        try {
          packageWriteResult = await workspaceEnvironment.writeInstalledAssistantPackage(get().workspace, writePayload);
        } catch (error) {
          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Activate',
              title: 'Installed package creation failed',
              summary: `Could not create a local installed package for ${quoteBrowserOperatorLabel(
                assistant.draft.configuration.name || assistant.id,
              )}.`,
              level: 'Error',
              detail: [
                `assistant.id=${assistant.id}`,
                `package.id=${packageId}`,
                `error=${error instanceof Error ? error.message : String(error)}`,
              ],
            }),
          }));
          return;
        }

        let manifestExists: boolean | null = null;
        let manifestVerifiedAt: string | null = null;
        try {
          const verificationResult = await workspaceEnvironment.verifyInstalledAssistantPackageManifest(
            get().workspace,
            packageWriteResult.manifestPath,
          );
          manifestExists = verificationResult.exists;
          manifestVerifiedAt = nowIso();
        } catch {}

        const installedPackage = buildProjectAssistantPackageRecord(
          assistant,
          workspaceId,
          packageWriteResult,
          createdAt,
          updatedAt,
          summary,
          datasetExport,
          trainingDraft,
          existingPackage,
          {
            manifestExists,
            manifestVerifiedAt,
          },
        );

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              installedPackages: upsertAssistantProjectInstalledPackage(
                currentAssistant.projectData.installedPackages,
                installedPackage,
              ),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Activate',
            title: existingPackage ? 'Installed package refreshed' : 'Installed package created',
            summary: `Created a local installed assistant package for ${quoteBrowserOperatorLabel(
              assistant.draft.configuration.name || assistant.id,
            )}.`,
            level: 'Info',
            detail: [
              `assistant.id=${assistant.id}`,
              `package.id=${installedPackage.id}`,
              `package.packagePath=${installedPackage.packagePath}`,
              `package.manifestPath=${installedPackage.manifestPath}`,
              `package.snapshotPath=${installedPackage.snapshotPath}`,
              `sourceTrainingDraftId=${installedPackage.sourceTrainingDraftId ?? 'null'}`,
              `sourceDatasetExportId=${installedPackage.sourceDatasetExportId ?? 'null'}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      verifyInstalledAssistantPackageManifest: async (assistantId, packageId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        if (!assistant) {
          return;
        }

        const installedPackage =
          assistant.projectData.installedPackages.find((candidate) => candidate.id === packageId) ?? null;
        if (!installedPackage) {
          return;
        }

        const verificationResult = await workspaceEnvironment.verifyInstalledAssistantPackageManifest(
          get().workspace,
          installedPackage.manifestPath,
        );
        const manifestVerifiedAt = nowIso();

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              installedPackages: upsertAssistantProjectInstalledPackage(currentAssistant.projectData.installedPackages, {
                ...installedPackage,
                manifestExists: verificationResult.exists,
                manifestVerifiedAt,
              }),
            },
          })),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      compileBrowserRunToSkill: async (assistantId, runId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const run = get().browserTaskRuns[runId];
        if (!assistant || !run || run.assistantId !== assistantId) {
          return;
        }

        if (!canCompileBrowserRunToSkill(run)) {
          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title: 'Browser skill compilation skipped',
              summary: 'Only verifier-backed successful browser runs can be promoted into compiled skills.',
              level: 'Warning',
              detail: [`browserTask.id=${runId}`],
            }),
          }));
          return;
        }

        const compiledSkill = buildBrowserSkillPackageFromRun(assistantId, get().workspace.id, run);
        if (!compiledSkill) {
          return;
        }

        let writeResult: Awaited<ReturnType<typeof workspaceEnvironment.writeBrowserSkillPackage>>;
        try {
          writeResult = await workspaceEnvironment.writeBrowserSkillPackage(get().workspace, {
            skillId: compiledSkill.id,
            manifest: buildBrowserSkillManifestPayload(compiledSkill),
            template: compiledSkill.template,
            contract: compiledSkill.contract,
          });
        } catch (error) {
          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title: 'Browser skill compilation failed',
              summary: `Could not persist a compiled skill for ${quoteBrowserOperatorLabel(run.summary)}.`,
              level: 'Error',
              detail: [
                `browserTask.id=${runId}`,
                `browserSkill.id=${compiledSkill.id}`,
                `error=${error instanceof Error ? error.message : String(error)}`,
              ],
            }),
          }));
          return;
        }

        let validation: BrowserSkillPackage['validation'] = {
          manifestExists: null,
          templateExists: null,
          contractExists: null,
          verifiedAt: null,
        };
        try {
          const verificationResult = await workspaceEnvironment.verifyBrowserSkillPackageFiles(
            get().workspace,
            writeResult.manifestPath,
          );
          validation = {
            manifestExists: verificationResult.manifestExists,
            templateExists: verificationResult.templateExists,
            contractExists: verificationResult.contractExists,
            verifiedAt: nowIso(),
          };
        } catch {}

        const allFilesPresent =
          validation.manifestExists === true && validation.templateExists === true && validation.contractExists === true;
        const persistedSkill: BrowserSkillPackage = {
          ...compiledSkill,
          updatedAt: nowIso(),
          status: allFilesPresent ? 'ready' : 'failed_validation',
          artifactPaths: {
            manifestPath: writeResult.manifestPath,
            templatePath: writeResult.templatePath,
            contractPath: writeResult.contractPath,
          },
          validation,
        };

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              browserSkills: upsertAssistantProjectBrowserSkill(currentAssistant.projectData.browserSkills, persistedSkill),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: allFilesPresent ? 'Browser skill compiled' : 'Browser skill compiled with validation issues',
            summary: `${quoteBrowserOperatorLabel(persistedSkill.name)} was promoted from a verified browser run into a reusable workspace skill.`,
            level: allFilesPresent ? 'Info' : 'Warning',
            detail: [
              `browserTask.id=${runId}`,
              `browserSkill.id=${persistedSkill.id}`,
              `browserSkill.kind=${persistedSkill.skillKind}`,
              `browserSkill.manifestPath=${persistedSkill.artifactPaths.manifestPath}`,
              `browserSkill.templatePath=${persistedSkill.artifactPaths.templatePath}`,
              `browserSkill.contractPath=${persistedSkill.artifactPaths.contractPath}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      runBrowserSkillHealthCheck: async (assistantId, skillId, options) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const activeVersion = assistant ? getActiveVersion(assistant) : null;
        const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.id === skillId) ?? null;
        const workspace = get().workspace;
        if (!assistant || !activeVersion || !skill) {
          return null;
        }

        const sourceRun = skill.sourceRunIds.map((runId) => get().browserTaskRuns[runId]).find(Boolean) ?? null;
        const baseCompilation =
          (sourceRun ? compileBrowserOperatorTask(sourceRun.prompt) : null) ??
          (sourceRun && sourceRun.sourceSite && sourceRun.sourceGoal
            ? buildPersistedBrowserTaskCompilation(
                sourceRun.sourceSite,
                sourceRun.sourceGoal,
                sourceRun.query,
                sourceRun.selectionContext,
                sourceRun.targetDomain,
              )
            : null);
        const checkMode = isBrowserSkillHealthCheckMode(options?.checkMode) ? options!.checkMode : 'manual';
        const commitManaged =
          skill.effectSummary.some(
            (effect) => effect === 'RemoteWrite' || effect === 'CredentialUse' || effect === 'FinancialOrPurchase',
          ) || skill.contract.approvalRequirements.length > 0;
        const trialCount =
          typeof options?.trialCount === 'number' && Number.isFinite(options.trialCount)
            ? Math.max(1, Math.floor(options.trialCount))
            : checkMode === 'smoke'
              ? 3
              : commitManaged
                ? 1
                : 3;
        const existingHealth = getBrowserSkillHealthSummary(skill);
        const reportId = createId('browser-skill-health-report');
        const reportStartedAt = nowIso();
        const historyKey = reportStartedAt.replace(/[:.]/g, '-');
        const sanitizedSkillId = skill.id.replace(/[^A-Za-z0-9._-]/g, '-');
        const predictedLatestPath = `.forge/browser-skill-health/${sanitizedSkillId}/latest.json`;
        const predictedHistoryPath = `.forge/browser-skill-health/${sanitizedSkillId}/history/${historyKey}.json`;
        const stopAtApproval = commitManaged && checkMode !== 'smoke';

        const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        const getLatestRequestedAction = (runId: string) => {
          const currentAssistant = get().assistants.find((item) => item.id === assistantId);
          const conversation = currentAssistant?.runtime.conversation ?? [];
          return [...conversation].reverse().find(
            (message) =>
              message.action?.status === 'Requested' &&
              message.action?.payload?._operatorTaskId === runId,
          ) ?? null;
        };
        const clearHealthCheckConversation = (runId: string) => {
          set((state) => ({
            assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
              ...currentAssistant,
              runtime: {
                ...currentAssistant.runtime,
                conversation: currentAssistant.runtime.conversation.filter(
                  (message) => message.action?.payload?._operatorTaskId !== runId,
                ),
              },
            })),
          }));
        };
        const stageInitialTrialAction = (
          taskState: BrowserOperatorTaskState,
          taskRun: BrowserTaskRun,
          firstPlan: BrowserOperatorActionPlan,
        ) => {
          const nextActionRequest = createBrowserOperatorRunAction(taskState, taskState.prompt, firstPlan);
          const preparedAction = prepareRunActionForExecution(activeVersion.configuration, nextActionRequest);
          const nextAction = preparedAction.action;
          const operatorStepKey =
            typeof nextAction.payload?._operatorStepKey === 'string' ? nextAction.payload._operatorStepKey : null;
          const operatorStep =
            operatorStepKey && taskRun ? getBrowserTaskStepByKey(taskRun, operatorStepKey) : null;
          const requiresExplicitApproval = Boolean(nextAction.payload?._operatorForceApproval);
          const approvalReason =
            typeof nextAction.payload?._operatorApprovalReason === 'string'
              ? nextAction.payload._operatorApprovalReason
              : null;
          const pendingActionSummary =
            typeof nextAction.payload?._operatorPendingActionSummary === 'string'
              ? nextAction.payload._operatorPendingActionSummary
              : null;
          const messageId = createId('message');
          const pendingApprovalAction =
            requiresExplicitApproval && nextAction.status === 'Requested'
              ? buildBrowserTaskPendingApprovalAction(nextAction, messageId)
              : null;
          const taskIRWithPolicy =
            operatorStepKey && taskState.taskIR
              ? updateBrowserTaskIRPolicyPrecondition(
                  taskState.taskIR,
                  operatorStepKey,
                  nextAction.status !== 'Denied',
                  nextAction.status === 'Denied'
                    ? 'Blocked by the current browser capability policy.'
                    : 'Commit policy permits the staged browser action.',
                )
              : taskState.taskIR;
          const contextualTaskState =
            operatorStepKey && operatorStep
              ? {
                  ...taskState,
                  currentSubgoal: operatorStep.label,
                  approvalReason,
                  pendingActionSummary,
                  pendingApprovalAction,
                  taskIR:
                    requiresExplicitApproval && nextAction.status === 'Requested'
                      ? setBrowserTaskIROverallStatus(
                          transitionBrowserTaskIRCommitState(taskIRWithPolicy, operatorStepKey, 'awaiting_approval', approvalReason),
                          'awaiting_commit',
                        )
                      : nextAction.status === 'Denied'
                        ? setBrowserTaskIROverallStatus(
                            updateBrowserTaskIRStep(taskIRWithPolicy, operatorStepKey, (step) => ({
                              ...step,
                              failureCategory: 'policy_blocked',
                              notes: [...step.notes, 'Blocked by the current browser capability policy.'],
                            })),
                            'blocked',
                          )
                        : setBrowserTaskIROverallStatus(taskIRWithPolicy, 'ready'),
                }
              : taskState;
          const nextMessage: RunMessage = {
            id: messageId,
            role: 'assistant',
            content: buildPreparedActionMessage(
              activeVersion.configuration,
              nextAction,
              preparedAction.compiledCommands,
              preparedAction.compiledFromNaturalLanguage,
            ),
            timestamp: nowIso(),
            action: nextAction,
          };

          set((state) => ({
            assistants: appendConversationMessage(state.assistants, assistantId, nextMessage),
            browserOperatorTasks:
              nextAction.status === 'Denied'
                ? clearBrowserOperatorTask(state.browserOperatorTasks, taskState.id)
                : {
                    ...state.browserOperatorTasks,
                    [contextualTaskState.id]: contextualTaskState,
                  },
            browserTaskRuns: {
              ...state.browserTaskRuns,
              [taskRun.id]:
                nextAction.status === 'Denied'
                  ? enrichTerminalBrowserTaskRun(
                      workspace,
                      contextualTaskState,
                      markBrowserTaskRunBlocked(
                        taskRun,
                        contextualTaskState,
                        operatorStepKey ?? taskRun.currentStepKey ?? taskRun.steps[0]?.key ?? 'navigate',
                        'This browser step is blocked by the current approval policy.',
                      ),
                    )
                  : requiresExplicitApproval && nextAction.status === 'Requested'
                    ? markBrowserTaskRunAwaitingApproval(
                        taskRun,
                        contextualTaskState,
                        operatorStepKey ?? taskRun.currentStepKey ?? taskRun.steps[0]?.key ?? 'navigate',
                        approvalReason,
                        pendingActionSummary,
                      )
                    : markBrowserTaskRunQueued(
                        taskRun,
                        contextualTaskState,
                        operatorStepKey ?? taskRun.currentStepKey ?? taskRun.steps[0]?.key ?? 'navigate',
                      ),
            },
          }));

          if (nextAction.status === 'Approved') {
            void get().resolveRunAction(assistantId, messageId, true);
          }
        };

        const buildTrialResultFromRun = (
          trialIndex: number,
          run: BrowserTaskRun,
          stoppedAtApproval: boolean,
        ): { checkRun: BrowserSkillHealthCheckRun; triage: BrowserSkillFailureTriage | null } => {
          const verifiedSuccess =
            run.status === 'completed' &&
            run.outcomeSummary?.outcomeStatus === 'verified_success' &&
            run.skillExecution?.mode === 'compiled_skill';
          const success = verifiedSuccess || stoppedAtApproval;
          const triage = success ? null : categorizeBrowserSkillTriage(skill, run);
          return {
            checkRun: {
              trialIndex,
              runId: run.id,
              runStatus: stoppedAtApproval ? 'stopped_at_approval' : run.status,
              success,
              startedAt: run.createdAt,
              completedAt: nowIso(),
              stoppedAtApproval,
              outcomeStatus: run.outcomeSummary?.outcomeStatus ?? null,
              failureCategory: triage?.category ?? null,
              failureReason: triage?.reason ?? null,
              firstFailedStepKey: triage?.firstFailedStepKey ?? run.failureAttribution?.firstFailedStepKey ?? null,
              evidenceBundlePath: run.evidenceBundlePath,
              outcomeSummaryPath: run.outcomeSummaryPath,
              fallbackReason: run.skillExecution?.fallbackReason ?? null,
              verifierResults: run.verifierResults.map((item) => ({
                id: item.id,
                status: item.status,
                reason: item.reason,
              })),
            },
            triage,
          };
        };

        const buildSyntheticTrialFailure = (
          trialIndex: number,
          category: BrowserSkillFailureTriageCategory,
          reason: string,
        ): { checkRun: BrowserSkillHealthCheckRun; triage: BrowserSkillFailureTriage } => ({
          checkRun: {
            trialIndex,
            runId: null,
            runStatus: 'selection_failed',
            success: false,
            startedAt: nowIso(),
            completedAt: nowIso(),
            stoppedAtApproval: false,
            outcomeStatus: null,
            failureCategory: category,
            failureReason: reason,
            firstFailedStepKey: null,
            evidenceBundlePath: null,
            outcomeSummaryPath: null,
            fallbackReason: category === 'fallback_before_dispatch' ? 'skill_contract_not_applicable' : null,
            verifierResults: [],
          },
          triage: {
            category,
            reason,
            firstFailedStepKey: null,
            evidenceRefs: [],
            driftSignals: [],
          },
        });

        const checkRuns: BrowserSkillHealthCheckRun[] = [];
        const triages: BrowserSkillFailureTriage[] = [];

        for (let trialIndex = 1; trialIndex <= trialCount; trialIndex += 1) {
          if (!sourceRun || !baseCompilation) {
            const failure = buildSyntheticTrialFailure(
              trialIndex,
              'infrastructure_error',
              'The compiled skill has no compatible source run or base compilation for a health check.',
            );
            checkRuns.push(failure.checkRun);
            triages.push(failure.triage);
            continue;
          }

          const bindingOutcome = bindBrowserSkillParameters(skill, baseCompilation);
          if (bindingOutcome.failureReason) {
            const failure = buildSyntheticTrialFailure(
              trialIndex,
              'fallback_before_dispatch',
              `The compiled skill could not bind required parameters for this health check (${bindingOutcome.failureReason}).`,
            );
            checkRuns.push(failure.checkRun);
            triages.push(failure.triage);
            continue;
          }

          const materializedCompilation = materializeBrowserSkillCompilation(skill, baseCompilation, bindingOutcome.bindings);
          const parameterBindings = Object.fromEntries(
            Object.entries(bindingOutcome.bindings).map(([placeholder, value]) => [
              placeholder.replace(/^\{\{|\}\}$/g, ''),
              value,
            ]),
          );
          const skillExecution = buildBrowserSkillExecutionSummary('compiled_skill', {
            skillId: skill.id,
            skillName: skill.name,
            sourceSkillVersion: 'v1',
            parameterBindings,
            contractSatisfied: true,
            sourceRunId: skill.sourceRunIds[0] ?? null,
            healthStatus: existingHealth.effectiveStatus,
            latestHealthReportPath: existingHealth.latestHealthReportPath,
            healthWarning: getBrowserSkillHealthWarning(existingHealth),
          });
          const healthCheckContext: BrowserSkillHealthCheckContext = {
            skillId: skill.id,
            checkMode,
            reportId,
            trialIndex,
            stoppedAtApproval: false,
          };
          const retrievedProjectExamples = retrieveRelevantProjectExamples(
            sourceRun.prompt,
            materializedCompilation,
            assistant.projectData.examples,
          );
          let taskState = createBrowserTaskExecutionState(
            assistantId,
            sourceRun.prompt,
            materializedCompilation,
            workspace.id,
            retrievedProjectExamples,
            retrievedProjectExamples.length ? nowIso() : null,
            skillExecution,
            healthCheckContext,
          );
          let taskRun = createBrowserTaskRun(taskState, workspace.id);

          if (materializedCompilation.blockedReason) {
            const blockedRun = enrichTerminalBrowserTaskRun(
              workspace,
              taskState,
              markBrowserTaskRunBlocked(
                taskRun,
                taskState,
                taskRun.currentStepKey ?? taskRun.steps[0]?.key ?? 'navigate',
                materializedCompilation.blockedReason,
              ),
            );
            set((state) => ({
              browserTaskRuns: {
                ...state.browserTaskRuns,
                [blockedRun.id]: blockedRun,
              },
            }));
            const trialResult = buildTrialResultFromRun(trialIndex, blockedRun, false);
            checkRuns.push(trialResult.checkRun);
            if (trialResult.triage) {
              triages.push(trialResult.triage);
            }
            continue;
          }

          const firstStep = getCurrentBrowserTaskStep(taskRun);
          const firstPlan = firstStep ? buildBrowserActionForStep(taskState, firstStep) : null;
          if (!firstPlan) {
            const failure = buildSyntheticTrialFailure(
              trialIndex,
              'fallback_before_dispatch',
              'The compiled skill could not stage its first constrained browser action.',
            );
            checkRuns.push(failure.checkRun);
            triages.push(failure.triage);
            continue;
          }

          taskState = applyBrowserTaskPlanContext(taskState, firstStep!, firstPlan);
          taskRun = createBrowserTaskRun(taskState, workspace.id);
          stageInitialTrialAction(taskState, taskRun, firstPlan);

          const deadline = Date.now() + 30000;
          const seenMessageIds = new Set<string>();
          let finalRun: BrowserTaskRun | null = null;
          let stoppedAtApprovalForTrial = false;

          while (Date.now() < deadline) {
            const currentRun = get().browserTaskRuns[taskState.id] ?? null;
            if (!currentRun) {
              break;
            }

            if (
              currentRun.status === 'completed' ||
              currentRun.status === 'failed' ||
              currentRun.status === 'blocked' ||
              currentRun.status === 'cancelled'
            ) {
              finalRun = currentRun;
              break;
            }

            if (currentRun.status === 'awaiting_approval' && stopAtApproval) {
              const stoppedContext: BrowserSkillHealthCheckContext = {
                ...healthCheckContext,
                stoppedAtApproval: true,
              };
              const cancelledRun = {
                ...markBrowserTaskRunCancelled(currentRun),
                skillHealthCheckContext: stoppedContext,
              };
              set((state) => ({
                browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, currentRun.id),
                browserTaskRuns: {
                  ...state.browserTaskRuns,
                  [currentRun.id]: cancelledRun,
                },
              }));
              finalRun = cancelledRun;
              stoppedAtApprovalForTrial = true;
              break;
            }

            const pendingMessage = getLatestRequestedAction(taskState.id);
            if (pendingMessage && !seenMessageIds.has(pendingMessage.id)) {
              seenMessageIds.add(pendingMessage.id);
              await get().resolveRunAction(assistantId, pendingMessage.id, true);
              await sleep(50);
              continue;
            }

            await sleep(50);
          }

          if (!finalRun) {
            const currentRun = get().browserTaskRuns[taskState.id] ?? null;
            const timeoutReason = 'The compiled skill health check timed out before reaching a terminal state.';
            if (currentRun) {
              const timeoutRun = enrichTerminalBrowserTaskRun(
                workspace,
                buildBrowserOperatorTaskStateFromRun(currentRun),
                markBrowserTaskRunFailed(
                  currentRun,
                  buildBrowserOperatorTaskStateFromRun(currentRun),
                  currentRun.currentStepKey ?? currentRun.steps.find((step) => step.status === 'running')?.key ?? currentRun.steps[0]?.key ?? 'navigate',
                  timeoutReason,
                ),
              );
              set((state) => ({
                browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, currentRun.id),
                browserTaskRuns: {
                  ...state.browserTaskRuns,
                  [currentRun.id]: timeoutRun,
                },
              }));
              finalRun = timeoutRun;
            } else {
              const failure = buildSyntheticTrialFailure(trialIndex, 'infrastructure_error', timeoutReason);
              checkRuns.push(failure.checkRun);
              triages.push(failure.triage);
              continue;
            }
          }

          const trialResult = buildTrialResultFromRun(trialIndex, finalRun, stoppedAtApprovalForTrial);
          checkRuns.push(trialResult.checkRun);
          if (trialResult.triage) {
            triages.push(trialResult.triage);
          }
          clearHealthCheckConversation(finalRun.id);
        }

        const passCount = checkRuns.filter((run) => run.success).length;
        const failureCategories = checkRuns
          .map((run) => run.failureCategory)
          .filter((value): value is BrowserSkillFailureTriageCategory => Boolean(value));
        const uniqueFailureCategories = uniqueStrings(failureCategories).filter(
          isBrowserSkillFailureTriageCategory,
        );
        const dominantFailureCategory =
          uniqueFailureCategories
            .map((category) => ({
              category,
              count: failureCategories.filter((item) => item === category).length,
            }))
            .sort((left, right) => right.count - left.count)[0]?.category ?? null;
        const computedStatus = inferBrowserSkillHealthComputedStatus(trialCount, passCount, failureCategories);
        const healthReasonSummary =
          computedStatus === 'healthy'
            ? `All ${passCount} of ${trialCount} trials passed.`
            : computedStatus === 'flaky'
              ? `${passCount} of ${trialCount} trials passed; recent failures indicate intermittent drift.`
              : computedStatus === 'broken'
                ? `0 of ${trialCount} trials passed; repeated failures point to ${dominantFailureCategory ?? 'persistent drift'}.`
                : `${passCount} of ${trialCount} trials passed; the skill should fall back until it is refreshed.`;
        const driftSignals = triages.flatMap((triage) => triage.driftSignals);
        const report: BrowserSkillHealthReport = {
          id: reportId,
          schemaVersion: 'v1',
          skillId: skill.id,
          workspaceId: workspace.id,
          createdAt: reportStartedAt,
          updatedAt: nowIso(),
          status: existingHealth.autoUseEnabled ? computedStatus : 'disabled',
          checkMode,
          trialCount,
          passCount,
          passRate: trialCount > 0 ? Math.round((passCount / trialCount) * 100) / 100 : 0,
          lastHealthyAt: computedStatus === 'healthy' ? nowIso() : existingHealth.lastHealthyAt,
          lastCheckedAt: nowIso(),
          dominantFailureCategory,
          recentFailureCategories: uniqueFailureCategories.slice(0, 5),
          driftSignals,
          sourceRunIds: skill.sourceRunIds,
          sourceSkillVersion: skill.schemaVersion,
          healthReasonSummary,
          evidenceRefs: uniqueStrings([
            predictedLatestPath,
            predictedHistoryPath,
            ...skill.sourceEvidenceRefs,
            ...checkRuns.map((item) => item.evidenceBundlePath),
            ...checkRuns.map((item) => item.outcomeSummaryPath),
          ]),
          reportPaths: {
            latestPath: predictedLatestPath,
            historyPath: predictedHistoryPath,
          },
          checkRuns,
          provenance: {
            skillKind: skill.skillKind,
            sourceRunId: skill.sourceRunIds[0] ?? null,
            checkStopMode: stopAtApproval ? 'approval_boundary' : 'full_execution',
          },
        };

        let writeResult;
        try {
          writeResult = await workspaceEnvironment.writeBrowserSkillHealthReport(workspace, {
            skillId: skill.id,
            report: {
              ...report,
              reportPaths: {
                latestPath: predictedLatestPath,
                historyPath: predictedHistoryPath,
              },
            },
            historyKey,
          });
        } catch (error) {
          set((state) => ({
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title: 'Browser skill health check failed',
              summary: `Could not persist a health report for ${quoteBrowserOperatorLabel(skill.name)}.`,
              level: 'Error',
              detail: [
                `browserSkill.id=${skill.id}`,
                `error=${error instanceof Error ? error.message : String(error)}`,
              ],
            }),
          }));
          return null;
        }

        let verifiedReportPaths = {
          latestPath: writeResult.latestPath,
          historyPath: writeResult.historyPath,
        };
        try {
          const verificationResult = await workspaceEnvironment.verifyBrowserSkillHealthReportFiles(
            workspace,
            writeResult.latestPath,
            writeResult.historyPath,
          );
          if (!verificationResult.latestExists || !verificationResult.historyExists) {
            verifiedReportPaths = {
              latestPath: writeResult.latestPath,
              historyPath: writeResult.historyPath,
            };
          }
        } catch {}

        const nextHealthSummary = buildBrowserSkillHealthSummary(
          computedStatus,
          trialCount,
          passCount,
          dominantFailureCategory
            ? [dominantFailureCategory, ...uniqueFailureCategories.filter((item) => item !== dominantFailureCategory)]
            : uniqueFailureCategories,
          verifiedReportPaths.latestPath,
          healthReasonSummary,
          existingHealth.autoUseEnabled,
          report.lastCheckedAt,
          computedStatus === 'healthy' ? report.lastCheckedAt : existingHealth.lastHealthyAt,
        );
        const persistedSkill: BrowserSkillPackage = {
          ...skill,
          updatedAt: nowIso(),
          health: nextHealthSummary,
        };
        const persistedReport: BrowserSkillHealthReport = {
          ...report,
          status: nextHealthSummary.effectiveStatus,
          lastHealthyAt: nextHealthSummary.lastHealthyAt,
          reportPaths: verifiedReportPaths,
        };

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              browserSkills: upsertAssistantProjectBrowserSkill(currentAssistant.projectData.browserSkills, persistedSkill),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Browser skill health updated',
            summary: `${quoteBrowserOperatorLabel(skill.name)} is now ${nextHealthSummary.effectiveStatus}.`,
            level:
              nextHealthSummary.effectiveStatus === 'healthy'
                ? 'Info'
                : nextHealthSummary.effectiveStatus === 'flaky'
                  ? 'Warning'
                  : 'Warning',
            detail: [
              `browserSkill.id=${skill.id}`,
              `health.status=${nextHealthSummary.effectiveStatus}`,
              `health.passCount=${passCount}`,
              `health.trialCount=${trialCount}`,
              ...(dominantFailureCategory ? [`health.failureCategory=${dominantFailureCategory}`] : []),
              `health.report=${verifiedReportPaths.latestPath}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }

        return persistedReport;
      },
      generateBrowserSkillPatchProposal: async (assistantId, skillId, report) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.id === skillId) ?? null;
        if (!assistant || !skill) {
          return;
        }

        const proposal = synthesizeBrowserSkillPatchProposal(skill, report);
        if (!proposal) {
          return;
        }

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              browserSkillPatches: upsertAssistantProjectBrowserSkillPatch(
                currentAssistant.projectData.browserSkillPatches || [],
                proposal,
              ),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Browser skill patch generated',
            summary: `A non-destructive repair patch was drafted for ${quoteBrowserOperatorLabel(skill.name)}.`,
            level: 'Info',
            detail: [`patch.id=${proposal.id}`, `patch.changes=${proposal.proposedChanges.length}`],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      acceptBrowserSkillPatch: async (assistantId, skillId, patchId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.id === skillId) ?? null;
        const patch = (assistant?.projectData.browserSkillPatches || []).find((candidate) => candidate.id === patchId) ?? null;
        if (!assistant || !skill || !patch || patch.status !== 'ready_for_review') return;

        // Apply patches to template
        const nextSteps = skill.template.steps.map((step, index) => {
          let updatedStep = { ...step };
          patch.proposedChanges.forEach((change) => {
            if (change.path === `template.steps[${index}].fixedActionSpec.selector` && change.afterValue) {
              if (updatedStep.fixedActionSpec) {
                updatedStep = { 
                  ...updatedStep, 
                  fixedActionSpec: { ...updatedStep.fixedActionSpec, selector: change.afterValue } 
                };
              }
            }
            if (change.path === `template.steps[${index}].stableAnchors` && change.afterValue) {
              updatedStep = { ...updatedStep, stableAnchors: [change.afterValue, ...updatedStep.stableAnchors.slice(1)] };
            }
          });
          return updatedStep;
        });

        const nextTemplate = { ...skill.template, steps: nextSteps };
        const nextSkill: BrowserSkillPackage = {
          ...skill,
          activeVersionId: patch.id,
          template: nextTemplate,
          updatedAt: nowIso(),
        };

        const nextPatch: BrowserSkillPatchProposal = {
          ...patch,
          status: 'accepted',
          updatedAt: nowIso(),
        };

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              browserSkills: upsertAssistantProjectBrowserSkill(currentAssistant.projectData.browserSkills, nextSkill),
              browserSkillPatches: upsertAssistantProjectBrowserSkillPatch(
                currentAssistant.projectData.browserSkillPatches || [],
                nextPatch,
              ),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Browser skill patch accepted',
            summary: `The proposed patch for ${quoteBrowserOperatorLabel(skill.name)} was accepted and applied.`,
            level: 'Info',
            detail: [`patch.id=${patch.id}`, `skill.id=${skill.id}`],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      rejectBrowserSkillPatch: async (assistantId, skillId, patchId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.id === skillId) ?? null;
        const patch = (assistant?.projectData.browserSkillPatches || []).find((candidate) => candidate.id === patchId) ?? null;
        if (!assistant || !patch || patch.status !== 'ready_for_review') return;

        const nextPatch: BrowserSkillPatchProposal = {
          ...patch,
          status: 'rejected',
          updatedAt: nowIso(),
        };

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              browserSkillPatches: upsertAssistantProjectBrowserSkillPatch(
                currentAssistant.projectData.browserSkillPatches || [],
                nextPatch,
              ),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Browser skill patch rejected',
            summary: `The proposed patch for ${quoteBrowserOperatorLabel(skill?.name || 'unknown')} was rejected.`,
            level: 'Info',
            detail: [`patch.id=${patch.id}`],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      setBrowserSkillAutoUseEnabled: async (assistantId, skillId, enabled) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.id === skillId) ?? null;
        if (!assistant || !skill) {
          return;
        }

        const currentHealth = getBrowserSkillHealthSummary(skill);
        const nextHealth = createDefaultBrowserSkillHealthSummary({
          ...currentHealth,
          autoUseEnabled: enabled,
          effectiveStatus: enabled ? currentHealth.computedStatus : 'disabled',
        });
        const nextSkill: BrowserSkillPackage = {
          ...skill,
          updatedAt: nowIso(),
          health: nextHealth,
        };

        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (currentAssistant) => ({
            ...currentAssistant,
            projectData: {
              ...currentAssistant.projectData,
              browserSkills: upsertAssistantProjectBrowserSkill(currentAssistant.projectData.browserSkills, nextSkill),
            },
          })),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: enabled ? 'Compiled skill auto-use enabled' : 'Compiled skill auto-use disabled',
            summary: `${quoteBrowserOperatorLabel(skill.name)} will ${enabled ? 'again be eligible for auto-use' : 'no longer auto-run until re-enabled'}.`,
            level: 'Info',
            detail: [
              `browserSkill.id=${skill.id}`,
              `health.status=${nextHealth.effectiveStatus}`,
            ],
          }),
        }));

        if (get().hasCompletedOnboarding) {
          await workspaceEnvironment.saveSnapshot(buildWorkspaceSnapshotFromState(get())).catch(() => undefined);
        }
      },
      resumeBrowserTaskRun: (assistantId, runId) => {
        const assistant = get().assistants.find((item) => item.id === assistantId);
        const activeVersion = assistant ? getActiveVersion(assistant) : null;
        const run = get().browserTaskRuns[runId];
        if (!assistant || !activeVersion || !run || run.assistantId !== assistantId) {
          return;
        }

        const nextStep = getNextRunnableBrowserTaskRunStep(run);
        const timestamp = nowIso();
        const blockResume = (message: string) => {
          const blockedMessage: RunMessage = {
            id: createId('message'),
            role: 'assistant',
            content: message,
            timestamp,
          };

          set((state) => ({
            assistants: appendConversationMessage(state.assistants, assistantId, blockedMessage),
            browserTaskRuns: {
              ...state.browserTaskRuns,
              [runId]: {
                ...state.browserTaskRuns[runId],
                status: 'blocked',
                updatedAt: timestamp,
                lastCheckpointAt: timestamp,
                lastError: message,
              },
            },
          }));
        };

        if (!canResumeBrowserTaskRun(run) || !nextStep) {
          blockResume('This browser task cannot resume safely from the current checkpoint. Restart it instead.');
          return;
        }

        const taskState = buildBrowserOperatorTaskStateFromRun(run);
        const advanced = advanceBrowserTaskAfterInternalStep(
          taskState,
          run,
          get().workspace.id,
          assistant.projectData.examples,
        );
        if (advanced.error) {
          const blockedMessage: RunMessage = {
            id: createId('message'),
            role: 'assistant',
            content: advanced.error,
            timestamp,
          };

          set((state) => ({
            assistants: appendConversationMessage(state.assistants, assistantId, blockedMessage),
            browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, runId),
            browserTaskRuns: {
              ...state.browserTaskRuns,
              [runId]: advanced.run,
            },
          }));
          return;
        }

        const queuedRun = advanced.run;
        const queuedTaskState = advanced.task;
        const queuedStep = getCurrentBrowserTaskStep(queuedRun);
        const nextPlan = advanced.nextPlan;

        if (!nextPlan) {
          if (queuedRun.status === 'completed') {
            const completedMessage: RunMessage = {
              id: createId('message'),
              role: 'assistant',
              content: `Completed ${queuedRun.summary.toLowerCase()} from the saved checkpoint.`,
              timestamp,
            };

            set((state) => ({
              assistants: updateAssistantById(
                appendConversationMessage(state.assistants, assistantId, completedMessage),
                assistantId,
                (assistant) =>
                  queuedTaskState.capturedArtifact
                    ? {
                        ...assistant,
                        runtime: {
                          ...assistant.runtime,
                          artifacts: upsertAssistantRunArtifact(
                            assistant.runtime.artifacts,
                            queuedTaskState.capturedArtifact,
                          ),
                        },
                      }
                    : assistant,
              ),
              browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, runId),
              browserTaskRuns: {
                ...state.browserTaskRuns,
                [runId]: queuedRun,
              },
              activity: addActivityEntry(state, {
                assistantId,
                category: 'Run',
                title: 'Browser task resumed',
                summary: `Completed ${queuedRun.summary.toLowerCase()} from the saved checkpoint.`,
                level: 'Info',
                detail: [`browserTask.id=${runId}`],
              }),
            }));

            if (queuedTaskState.capturedArtifact && get().hasCompletedOnboarding) {
              void workspaceEnvironment
                .saveSnapshot(buildWorkspaceSnapshotFromState(get()))
                .catch(() => undefined);
            }
            return;
          }

          blockResume('This browser task needs a restart because the next step could not be reconstructed safely.');
          return;
        }

        if (!queuedStep || nextPlan.stepKey !== queuedStep.key) {
          blockResume('This browser task needs a restart because the next step could not be reconstructed safely.');
          return;
        }

        const preparedAction = prepareRunActionForExecution(
          activeVersion.configuration,
          createBrowserOperatorRunAction(queuedTaskState, queuedTaskState.prompt, nextPlan),
        );
        const taskIRWithPolicy = updateBrowserTaskIRPolicyPrecondition(
          queuedTaskState.taskIR,
          nextPlan.stepKey,
          preparedAction.action.status !== 'Denied',
          preparedAction.action.status === 'Denied'
            ? 'Blocked by the current browser capability policy.'
            : 'Commit policy permits the staged browser action.',
        );
        const requiresExplicitApproval = Boolean(preparedAction.action.payload?._operatorForceApproval);
        const approvalReason =
          typeof preparedAction.action.payload?._operatorApprovalReason === 'string'
            ? preparedAction.action.payload._operatorApprovalReason
            : null;
        const pendingActionSummary =
          typeof preparedAction.action.payload?._operatorPendingActionSummary === 'string'
            ? preparedAction.action.payload._operatorPendingActionSummary
            : null;
        const nextMessageId = createId('message');
        const pendingApprovalAction =
          requiresExplicitApproval && preparedAction.action.status === 'Requested'
            ? buildBrowserTaskPendingApprovalAction(preparedAction.action, nextMessageId)
            : null;
        const contextualQueuedTaskState = {
          ...queuedTaskState,
          currentSubgoal: queuedStep.label,
          approvalReason,
          pendingActionSummary,
          pendingApprovalAction,
          taskIR:
            requiresExplicitApproval && preparedAction.action.status === 'Requested'
              ? setBrowserTaskIROverallStatus(
                  transitionBrowserTaskIRCommitState(taskIRWithPolicy, nextPlan.stepKey, 'awaiting_approval', approvalReason),
                  'awaiting_commit',
                )
              : preparedAction.action.status === 'Denied'
                ? setBrowserTaskIROverallStatus(
                    updateBrowserTaskIRStep(taskIRWithPolicy, nextPlan.stepKey, (step) => ({
                      ...step,
                      failureCategory: 'policy_blocked',
                      notes: [...step.notes, 'Blocked by the current browser capability policy.'],
                    })),
                    'blocked',
                  )
                : setBrowserTaskIROverallStatus(taskIRWithPolicy, 'ready'),
        };
        const nextMessage: RunMessage = {
          id: nextMessageId,
          role: 'assistant',
          content: buildPreparedActionMessage(
            activeVersion.configuration,
            preparedAction.action,
            preparedAction.compiledCommands,
            preparedAction.compiledFromNaturalLanguage,
          ),
          timestamp,
          action: preparedAction.action,
        };

          set((state) => ({
            assistants: appendConversationMessage(state.assistants, assistantId, nextMessage),
            browserOperatorTasks:
              preparedAction.action.status === 'Denied'
                ? clearBrowserOperatorTask(state.browserOperatorTasks, runId)
                : {
                    ...state.browserOperatorTasks,
                    [runId]: contextualQueuedTaskState,
                  },
            browserTaskRuns: {
              ...state.browserTaskRuns,
              [runId]:
                preparedAction.action.status === 'Denied'
                  ? markBrowserTaskRunBlocked(
                    queuedRun,
                    contextualQueuedTaskState,
                    nextPlan.stepKey,
                    'This browser step is blocked by the current approval policy.',
                  )
                  : requiresExplicitApproval && preparedAction.action.status === 'Requested'
                    ? markBrowserTaskRunAwaitingApproval(
                      queuedRun,
                      contextualQueuedTaskState,
                      nextPlan.stepKey,
                      approvalReason,
                      pendingActionSummary,
                    )
                  : markBrowserTaskRunQueued(queuedRun, contextualQueuedTaskState, nextPlan.stepKey),
            },
            activity: addActivityEntry(state, {
              assistantId,
              category: 'Run',
              title:
                preparedAction.action.status === 'Denied'
                  ? 'Browser task blocked'
                  : requiresExplicitApproval && preparedAction.action.status === 'Requested'
                    ? 'Browser task awaiting approval'
                    : 'Browser task resumed',
              summary:
                preparedAction.action.status === 'Denied'
                  ? `Assistant could not resume a browser task because ${preparedAction.action.type} is blocked by policy.`
                  : requiresExplicitApproval && preparedAction.action.status === 'Requested'
                    ? `Assistant prepared a browser side-effect step and is waiting for approval before ${preparedAction.action.type}.`
                    : `Resumed ${run.summary.toLowerCase()} from ${queuedStep.label.toLowerCase()}.`,
              level: preparedAction.action.status === 'Denied' ? 'Warning' : 'Info',
              detail: [
                `browserTask.id=${runId}`,
                `browserTask.step=${nextPlan.stepKey}`,
              ],
          }),
        }));

        if (preparedAction.action.status === 'Approved') {
          void get().resolveRunAction(assistantId, nextMessageId, true);
        }
      },
      restartBrowserTaskRun: (assistantId, runId) => {
        const run = get().browserTaskRuns[runId];
        if (!run || run.assistantId !== assistantId) {
          return;
        }

        set((state) => ({
          browserOperatorTasks: clearBrowserOperatorTask(state.browserOperatorTasks, runId),
          browserTaskRuns: {
            ...state.browserTaskRuns,
            [runId]: markBrowserTaskRunCancelled(state.browserTaskRuns[runId]),
          },
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Browser task restarted',
            summary: `Restarted ${run.summary.toLowerCase()} from the original prompt.`,
            level: 'Info',
            detail: [`browserTask.id=${runId}`],
          }),
        }));

        get().appendRunMessage(assistantId, run.prompt);
      },
      setRuntimeStatus: (assistantId, status) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) =>
            assistant.activeVersionId
              ? {
                ...assistant,
                runtime: {
                  ...assistant.runtime,
                  status,
                },
              }
              : assistant,
          ),
        })),
      resetRunSession: (assistantId) => {
        const workspace = get().workspace;
        void workspaceEnvironment
          .executeAction(workspace, 'browser-reset', {})
          .then((result) => {
            if (result.meta?.browserBridge) {
              set((state) => ({
                browserSession: applyBrowserBridgeMeta(state.browserSession, result.meta.browserBridge as BrowserBridgeMeta),
              }));
            }
          })
          .catch(() => {
            // UI state is still reset below even if the native bridge reset fails.
          });

        set((state) => ({
          browserTaskRuns: Object.fromEntries(
            Object.entries(state.browserTaskRuns).map(([runId, run]) => {
              if (
                run.assistantId !== assistantId ||
                run.status === 'completed' ||
                run.status === 'cancelled'
              ) {
                return [runId, run];
              }

              return [runId, markBrowserTaskRunCancelled(run)];
            }),
          ),
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) => {
            const activeVersion = getActiveVersion(assistant);
            if (!activeVersion) {
              return assistant;
            }

            return {
              ...assistant,
              runtime: createRuntimeState(
                activeVersion.configuration,
                activeVersion.id,
                activeVersion.label,
                'Idle',
                assistant.runtime.artifacts,
              ),
            };
          }),
          browserSession: {
            id: createId('browser'),
            url: '',
            title: '',
            isLoading: false,
            lastNavigatedAt: null,
            history: [],
            bridgeStatus: 'disconnected',
            bridgeKind: 'chrome',
            bridgeMode: 'managed-browser',
            preferredBridgeMode: state.browserSession.preferredBridgeMode,
            isManagedSession: true,
            contextLabel: 'Managed browser session',
            usedFallback: false,
            diagnostics: [],
            profileName: null,
            profileDirectory: null,
            sessionId: null,
            targetId: null,
            lastReadAt: null,
            lastError: null,
          },
          browserOperatorTasks: clearBrowserOperatorTasksForAssistant(state.browserOperatorTasks, assistantId),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Live runtime reset',
            summary: 'Conversation and browser runtime were reset. Saved artifacts were retained.',
            level: 'Info',
            detail: ['run.session=reset', 'browser.runtime=reset', 'run.artifacts=retained'],
          }),
        }));
      },
      updateSettings: (patch) =>
        set((state) => ({
          settings: {
            ...state.settings,
            ...patch,
          },
        })),
      navigateBrowser: (url) =>
        set((state) => ({
          browserSession: {
            ...state.browserSession,
            url,
            title: '',
            isLoading: true,
            lastNavigatedAt: nowIso(),
            history: [...state.browserSession.history.slice(-19), url],
          },
        })),
      updateBrowserSession: (patch) =>
        set((state) => ({
          browserSession: {
            ...state.browserSession,
            ...patch,
          },
        })),
    }),
    {
      name: 'forge-llm-desktop-mvp',
      version: 8,
      storage: createJSONStorage(() => localStorage),
      migrate: (persistedState) => {
        const candidate = persistedState as Partial<ForgeState> & {
          assistants?: PersistedLegacyAssistant[];
          sources?: WorkspaceSourceRecord[];
          browserSession?: Partial<BrowserSession>;
          browserTaskRuns?: Record<string, BrowserTaskRun>;
        };
        const workspace = candidate.workspace ?? createInitialWorkspace();
        const assistants =
          Array.isArray(candidate.assistants) && candidate.assistants.length
            ? candidate.assistants.map((assistant) => normalizeAssistant(assistant))
            : initialAssistants;
        const sources =
          Array.isArray(candidate.sources) && candidate.sources.length
            ? upsertSources([], candidate.sources)
            : deriveSourcesFromAssistants(assistants, workspace.path);

        return {
          workspace: {
            ...workspace,
            storageUsed: storageUsedFromSources(sources),
          },
          builderStyle: candidate.builderStyle ?? 'operator',
          hasCompletedOnboarding: candidate.hasCompletedOnboarding ?? false,
          onboardingStep: candidate.onboardingStep ?? 0,
          hasPersistedStoreHydrated: true,
          assistants,
          sources,
          selectedAssistantId:
            candidate.selectedAssistantId ??
            (assistants[0] ? String(assistants[0].id) : null),
          lastRoute: candidate.lastRoute ?? '/home',
          activity: candidate.activity ?? initialActivity,
          settings: normalizeAppSettings(candidate.settings),
          browserSession: {
            id: candidate.browserSession?.id ?? createId('browser'),
            url: candidate.browserSession?.url ?? '',
            title: candidate.browserSession?.title ?? '',
            isLoading: candidate.browserSession?.isLoading ?? false,
            lastNavigatedAt: candidate.browserSession?.lastNavigatedAt ?? null,
            history: candidate.browserSession?.history ?? [],
            bridgeStatus: candidate.browserSession?.bridgeStatus ?? 'disconnected',
            bridgeKind: candidate.browserSession?.bridgeKind ?? 'chrome',
            bridgeMode: candidate.browserSession?.bridgeMode ?? 'managed-browser',
            preferredBridgeMode: candidate.browserSession?.preferredBridgeMode ?? 'browser-extension',
            isManagedSession: candidate.browserSession?.isManagedSession ?? true,
            contextLabel: candidate.browserSession?.contextLabel ?? 'Managed browser session',
            usedFallback: candidate.browserSession?.usedFallback ?? false,
            diagnostics: candidate.browserSession?.diagnostics ?? [],
            profileName: candidate.browserSession?.profileName ?? null,
            profileDirectory: candidate.browserSession?.profileDirectory ?? null,
            sessionId: candidate.browserSession?.sessionId ?? null,
            targetId: candidate.browserSession?.targetId ?? null,
            lastReadAt: candidate.browserSession?.lastReadAt ?? null,
            lastError: candidate.browserSession?.lastError ?? null,
          },
          browserOperatorTasks: {},
          browserTaskRuns: normalizeBrowserTaskRuns(candidate.browserTaskRuns),
        };
      },
      merge: (persistedState, currentState) => {
        const candidate = persistedState as Partial<ForgeState> | undefined;
        return {
          ...currentState,
          ...candidate,
          hasPersistedStoreHydrated: true,
          assistants: Array.isArray(candidate?.assistants)
            ? candidate.assistants.map((assistant) => normalizeAssistant(assistant as unknown as PersistedLegacyAssistant))
            : currentState.assistants,
          browserTaskRuns: normalizeBrowserTaskRuns(candidate?.browserTaskRuns),
          browserOperatorTasks: {},
        };
      },
      partialize: (state) => ({
        workspace: state.workspace,
        builderStyle: state.builderStyle,
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        onboardingStep: state.onboardingStep,
        assistants: state.assistants,
        sources: state.sources,
        selectedAssistantId: state.selectedAssistantId,
        lastRoute: state.lastRoute,
        activity: state.activity,
        settings: state.settings,
        browserSession: state.browserSession,
        browserTaskRuns: state.browserTaskRuns,
      }),
      onRehydrateStorage: () => (state, error) => {
        state?.setPersistedStoreHydrated(true);

        if (error || !state?.hasCompletedOnboarding) {
          return;
        }

        void workspaceEnvironment
          .loadSnapshot(state.workspace)
          .then((snapshot) => {
            if (snapshot) {
              state.hydrateWorkspaceSnapshot(snapshot);
            }
          })
          .catch(() => undefined);
      },
    },
  ),
);

export const useSelectedAssistant = () =>
  useForgeStore((state) =>
    state.assistants.find((assistant) => assistant.id === state.selectedAssistantId) ?? null,
  );

export const onboardingStyleOptions = personaChoices.map((choice) => ({
  id: choice.id,
  title: choice.title,
  summary: choice.summary,
  focus: choice.focus,
}));
