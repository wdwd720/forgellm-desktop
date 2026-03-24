import { type ReactNode, useState } from 'react';

import {
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronRight,
  Cpu,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { getActiveVersion, getAssistantDisplayName, hasPendingDraftChanges } from '@/lib/mvp';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ScreenHeader } from '@/components/ui/screen-header';

import type {
  ActionType,
  BrowserIntentNormalizationOutcome,
  BrowserTaskCapturedArtifact,
  BrowserTaskRun,
  RunMessage,
} from '@/types/mvp';

// ---------------------------------------------------------------------------
// Source citation component
// ---------------------------------------------------------------------------

const SourceCitations = ({ sources }: { sources: NonNullable<RunMessage['sources']> }) => {
  if (!sources.length) return null;

  const uniqueSources = [...new Map(sources.map((s) => [s.sourceId, s])).values()];

  return (
    <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
      <div className="mb-2.5 flex items-center gap-1.5 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
        <FileText className="h-3 w-3" />
        Sources used
      </div>
      <div className="grid gap-2 grid-cols-1 sm:grid-cols-2">
        {uniqueSources.map((source) => (
          <div key={source.sourceId} className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2">
            <div className="flex items-center gap-1.5 overflow-hidden">
               <FileText className="h-3 w-3 flex-shrink-0 text-[var(--text-muted)]" />
               <span className="truncate text-[0.75rem] font-medium text-[var(--text-primary)]">{source.sourceName}</span>
            </div>
            <p className="truncate text-[0.7rem] text-[var(--text-muted)]">{source.snippet}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Action execution component
// ---------------------------------------------------------------------------

const getActionLabel = (actionType: ActionType) =>
  actionType === 'open-url'
    ? 'Open in default browser'
    : actionType === 'connect-browser'
      ? 'Connect browser bridge'
      : actionType === 'browser-navigate'
        ? 'Navigate connected browser'
        : actionType === 'browser-go-to-url'
          ? 'Go to URL in browser'
          : actionType === 'browser-new-tab'
            ? 'Open new browser tab'
            : actionType === 'browser-read-page'
              ? 'Read connected browser page'
              : actionType === 'browser-click'
                ? 'Click selector in browser'
                : actionType === 'browser-type'
                  ? 'Type into browser field'
                  : actionType === 'browser-clear-field'
                    ? 'Clear browser field'
                    : actionType === 'browser-press-key'
                      ? 'Press browser key'
                      : actionType === 'browser-wait-for-selector'
                        ? 'Wait for selector in browser'
                        : actionType === 'browser-wait-for-text'
                          ? 'Wait for text in browser'
                          : actionType === 'browser-wait-for-url'
                            ? 'Wait for URL in browser'
                            : actionType === 'browser-assert-selector'
                              ? 'Assert selector exists'
                              : actionType === 'browser-get-element-text'
                                ? 'Read element text'
                                : actionType === 'browser-screenshot'
                                  ? 'Capture browser screenshot'
                                  : actionType === 'browser-list-tabs'
                                    ? 'List browser tabs'
                                    : actionType === 'browser-switch-tab'
                                      ? 'Switch browser tab'
                                      : actionType === 'browser-close-tab'
                                        ? 'Close browser tab'
                                        : actionType === 'browser-run-sequence'
                                          ? 'Run browser sequence'
                                          : `action:${actionType}`;

const ActionCard = ({ action, assistantId, messageId }: { action: NonNullable<RunMessage['action']>; assistantId: string; messageId: string }) => {
  const resolveRunAction = useForgeStore((state) => state.resolveRunAction);
  const browserTaskRuns = useForgeStore((state) => state.browserTaskRuns);

  const isPending = action.status === 'Requested';
  const isRunning = action.status === 'Running';
  const isDenied = action.status === 'Denied';
  const isFailed = action.status === 'Failed';
  const isCompleted = action.status === 'Completed';
  const actionLabel = getActionLabel(action.type);
  const suppressInlineApprovalControls = Object.values(browserTaskRuns).some(
    (run) => run.assistantId === assistantId && run.pendingApprovalAction?.messageId === messageId,
  );

  return (
    <div className="mt-3 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-0)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[rgba(255,255,255,0.015)] px-3 py-2">
         <div className="flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--text-primary)]">
           {action.type === 'open-url' ? (
             <ExternalLink className="h-3.5 w-3.5 text-[var(--text-muted)]" />
           ) : (
             <Cpu className="h-3.5 w-3.5 text-[var(--text-muted)]" />
           )}
           {actionLabel}
         </div>
        <div className="text-[0.66rem] font-bold uppercase tracking-wider">
          {isPending && <span className="text-[var(--text-attention)]">Needs approval</span>}
          {isRunning && (
            <span className="flex items-center gap-1 text-[var(--text-muted)]">
              <Loader2 className="h-3 w-3 animate-spin" /> Running
            </span>
          )}
          {isCompleted && <span className="text-[var(--text-stable)]">Completed</span>}
          {isDenied && <span className="text-[var(--text-warning)]">Denied</span>}
          {isFailed && <span className="text-[var(--text-critical)]">Failed</span>}
        </div>
      </div>

      <div className="px-3 py-2.5">
        <pre className="overflow-x-auto rounded border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2 text-[0.7rem] text-[var(--text-secondary)]">
          {JSON.stringify(action.payload, null, 2)}
        </pre>

        {action.error && (
          <div className="mt-2 rounded border border-[rgba(255,0,0,0.15)] bg-[rgba(255,0,0,0.05)] p-2 text-[0.7rem] text-[var(--text-critical)]">
            {action.error}
          </div>
        )}

        {isCompleted && action.result && action.result !== 'Success' && (
          <div className="mt-2">
            <div className="mb-1 text-[0.66rem] font-medium uppercase tracking-wider text-[var(--text-muted)]">Result</div>
            <pre className="max-h-56 overflow-y-auto overflow-x-auto whitespace-pre-wrap rounded border border-[var(--border-subtle)] bg-[var(--surface-1)] p-2 text-[0.7rem] text-[var(--text-secondary)]">
              {action.result}
            </pre>
          </div>
        )}

        {isPending && !suppressInlineApprovalControls && (
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => resolveRunAction(assistantId, messageId, false)}>
              Deny
            </Button>
            <Button size="sm" variant="primary" onClick={() => resolveRunAction(assistantId, messageId, true)}>
              Approve
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Message component
// ---------------------------------------------------------------------------

const MessageBubble = ({ message, assistantId }: { message: RunMessage; assistantId: string }) => {
  const isUser = message.role === 'user';

  return (
    <div
      className={`max-w-[72%] rounded-[var(--radius-lg)] px-4 py-3 ${
        isUser
          ? 'ml-auto bg-[var(--surface-2)] text-[var(--text-primary)]'
          : 'bg-transparent'
      }`}
    >
      <div className="mb-1.5 text-[0.72rem] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
        {message.role}
      </div>
      {message.isLoading && !message.action ? (
        <div className="flex items-center gap-2 text-[0.86rem] leading-7 text-[var(--text-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {message.content}
        </div>
      ) : (
        <div className="text-[0.86rem] leading-7 text-[var(--text-secondary)] whitespace-pre-line">{message.content}</div>
      )}
      {message.requiresApproval && !message.action && (
        <div className="mt-2"><Badge tone="attention">Approval required</Badge></div>
      )}
      {message.action && (
        <ActionCard action={message.action} assistantId={assistantId} messageId={message.id} />
      )}
      {message.sources && message.sources.length > 0 && !message.isLoading && !message.action && (
        <SourceCitations sources={message.sources} />
      )}
    </div>
  );
};

const getNormalizerStatusDisplay = (
  privacyMode: 'Local only' | 'Connected later',
  outcome: BrowserIntentNormalizationOutcome | null,
): { label: string; tone: 'stable' | 'attention' | 'muted' } | null => {
  if (privacyMode === 'Local only') {
    return { label: 'disabled', tone: 'muted' };
  }

  if (!outcome) {
    return null;
  }

  if (outcome.status === 'accepted') {
    return { label: 'ready', tone: 'stable' };
  }

  if (outcome.status === 'disabled') {
    return outcome.reason === 'not-configured'
      ? { label: 'not configured', tone: 'muted' }
      : { label: 'disabled', tone: 'muted' };
  }

  if (outcome.status === 'rejected') {
    switch (outcome.reason) {
      case 'not-browser':
        return { label: 'ready', tone: 'stable' };
      case 'invalid-json':
      case 'invalid-schema':
        return { label: 'invalid schema', tone: 'attention' };
      case 'low-confidence':
        return { label: 'low confidence', tone: 'attention' };
      case 'unsupported-task':
        return { label: 'unsupported task', tone: 'attention' };
      case 'needs-clarification':
        return { label: 'needs clarification', tone: 'attention' };
      case 'not-configured':
        return { label: 'not configured', tone: 'muted' };
      default:
        return { label: 'invalid response', tone: 'attention' };
    }
  }

  switch (outcome.reason) {
    case 'backend-unavailable':
      return { label: 'backend unavailable', tone: 'attention' };
    case 'timeout':
    case 'backend-timeout':
      return { label: 'timeout', tone: 'attention' };
    case 'invalid-response':
      return { label: 'invalid response', tone: 'attention' };
    case 'provider-error':
      return { label: 'provider error', tone: 'attention' };
    case 'not-configured':
      return { label: 'not configured', tone: 'muted' };
    default:
      return { label: 'invalid response', tone: 'attention' };
  }
};

const getBrowserTaskRunTone = (status: BrowserTaskRun['status']): 'stable' | 'attention' | 'muted' => {
  if (status === 'completed') {
    return 'stable';
  }

  if (status === 'failed' || status === 'blocked' || status === 'awaiting_approval') {
    return 'attention';
  }

  return 'muted';
};

const formatBrowserTaskStatus = (status: BrowserTaskRun['status']) => status.replace(/_/g, ' ');

const formatBrowserSkillHealthStatus = (status: string | null) =>
  status ? status.replace(/_/g, ' ') : 'unknown';

const formatBrowserSkillFallbackReason = (reason: string | null) => {
  switch (reason) {
    case 'no_matching_skill':
      return 'No compiled skill matched this run closely enough.';
    case 'skill_contract_not_applicable':
      return 'A compiled skill existed, but its applicability contract did not pass.';
    case 'ambiguous_skill_match':
      return 'Multiple compiled skills matched, so the runtime stayed in normal mode.';
    case 'skill_query_missing':
      return 'The compiled skill expected a query parameter that was not available.';
    case 'skill_selection_context_missing':
      return 'The compiled skill expected a selection context that was not available.';
    case 'skill_price_ceiling_missing':
      return 'The compiled skill expected a price ceiling that was not available.';
    case 'skill_health_degraded':
      return 'A compiled skill matched, but recent health checks marked it degraded, so the runtime stayed in normal mode.';
    case 'skill_health_broken':
      return 'A compiled skill matched, but recent health checks marked it broken, so the runtime stayed in normal mode.';
    case 'skill_disabled':
      return 'A compiled skill matched, but auto-use is currently disabled for it.';
    default:
      return reason ? reason.replace(/_/g, ' ') : 'Normal runtime selected.';
  }
};

const getBrowserTaskStepTone = (
  status: BrowserTaskRun['steps'][number]['status'],
): 'stable' | 'attention' | 'muted' => {
  if (status === 'completed') {
    return 'stable';
  }

  if (status === 'failed' || status === 'blocked' || status === 'awaiting_approval') {
    return 'attention';
  }

  return 'muted';
};

const getCommitStateTone = (status: string): 'stable' | 'attention' | 'muted' => {
  if (status === 'verified' || status === 'committed' || status === 'approved') {
    return 'stable';
  }
  if (status === 'failed' || status === 'denied' || status === 'awaiting_approval') {
    return 'attention';
  }
  return 'muted';
};

const formatCompactBrowserLabel = (value: string) => value.replace(/_/g, ' ');

const getBrowserTaskRunProgress = (run: BrowserTaskRun) => {
  const completedCount = run.steps.filter((step) => step.status === 'completed').length;
  const currentStep =
    run.steps.find((step) => step.key === run.currentStepKey) ??
    run.steps.find(
      (step) =>
        step.status === 'awaiting_approval' ||
        step.status === 'running' ||
        step.status === 'blocked' ||
        step.status === 'pending',
    ) ??
    null;

  return {
    completedCount,
    totalCount: run.steps.length,
    currentStep,
  };
};

const getLatestBrowserArtifact = (
  artifacts: Array<{ createdAt: string; kind: string }>,
): BrowserTaskCapturedArtifact | null =>
  [...artifacts]
    .filter((artifact): artifact is BrowserTaskCapturedArtifact => artifact.kind === 'browser-captured-result')
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0] ?? null;

const formatArtifactTimestamp = (value: string) => {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(timestamp);
};

type RunSecondaryCardId = 'browser-task' | 'project-examples' | 'latest-artifact' | 'dataset-export';

const runCardControlButtonClassName =
  'inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)]';

const RunSecondaryCardShell = ({
  title,
  subtitle,
  badges,
  collapsed,
  onToggleCollapsed,
  onDismiss,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  badges?: ReactNode;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onDismiss: () => void;
  children: ReactNode;
}) => (
  <div className="mb-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[0.76rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            {title}
          </span>
          {badges}
        </div>
        {subtitle ? <div className="mt-1 text-[0.72rem] text-[var(--text-muted)]">{subtitle}</div> : null}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={runCardControlButtonClassName}
          aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title} card`}
          onClick={onToggleCollapsed}
        >
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          className={runCardControlButtonClassName}
          aria-label={`Hide ${title} card`}
          onClick={onDismiss}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
    {!collapsed ? <div className="mt-3">{children}</div> : null}
  </div>
);

const BrowserTaskRunProofCard = ({ run }: { run: BrowserTaskRun }) => {
  if (!run.outcomeSummary || run.status === 'pending' || run.status === 'running') return null;

  const passedCount = run.verifierResults?.filter((v) => v.status === 'passed').length ?? 0;
  const totalCount = run.verifierResults?.length ?? 0;
  const isSuccess = run.outcomeSummary.outcomeStatus === 'verified_success';

  return (
    <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.01)] px-3 py-2">
      <div className="mb-2 flex items-center gap-1.5">
        <ShieldCheck
          className={`h-3.5 w-3.5 ${isSuccess ? 'text-[var(--text-success)]' : 'text-[var(--text-warning)]'}`}
        />
        <span className="text-[0.7rem] font-medium uppercase tracking-[0.06em] text-[var(--text-primary)]">
          Proof-Carrying Execution Result
        </span>
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[0.72rem] sm:grid-cols-2">
        <div>
          <span className="text-[var(--text-muted)]">Outcome: </span>
          <span className="font-medium text-[var(--text-primary)]">{run.outcomeSummary.outcomeLabel}</span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">Verifiers: </span>
          <span className="font-medium text-[var(--text-primary)]">
            {passedCount}/{totalCount} passed
          </span>
        </div>
        {run.outcomeSummary.sideEffectsPerformed.length > 0 && (
          <div className="col-span-1 sm:col-span-2">
            <span className="text-[var(--text-muted)]">Effects: </span>
            <span className="font-medium text-[var(--text-primary)]">
              {run.outcomeSummary.sideEffectsPerformed.join(', ')}
            </span>
          </div>
        )}
        {run.evidenceBundlePath && (
          <div className="col-span-1 mt-1 flex items-center gap-1.5 overflow-hidden sm:col-span-2">
            <span className="shrink-0 text-[var(--text-muted)]">Evidence: </span>
            <code
              className="truncate rounded bg-[rgba(255,255,255,0.05)] px-1.5 py-0.5 font-mono text-[0.68rem] text-[var(--text-secondary)]"
              title={run.evidenceBundlePath}
            >
              {run.evidenceBundlePath}
            </code>
          </div>
        )}
      </div>
    </div>
  );
};

const BrowserTaskRunCard = ({
  run,
  onResume,
  onRestart,
  onCompileSkill,
  canCompileSkill = false,
  compiledSkillReady = false,
  collapsed = false,
  onToggleCollapsed,
  onDismiss,
}: {
  run: BrowserTaskRun;
  onResume: () => void;
  onRestart: () => void;
  onCompileSkill?: () => void;
  canCompileSkill?: boolean;
  compiledSkillReady?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onDismiss?: () => void;
}) => {
  const resolveRunAction = useForgeStore((state) => state.resolveRunAction);
  const assistant = useForgeStore((state) => state.assistants.find((a) => a.id === run.assistantId));
  const progress = getBrowserTaskRunProgress(run);
  const lastCompletedStep =
    run.lastCompletedStepKey ? run.steps.find((step) => step.key === run.lastCompletedStepKey) ?? null : null;
  const currentStep = progress.currentStep;
  const currentIRStep =
    run.taskIR?.steps.find(
      (step) =>
        step.stepKey === currentStep?.key ||
        step.stepKey === run.currentStepKey ||
        step.stepKey === run.pendingApprovalAction?.stepKey,
    ) ?? null;
  const pendingApprovalAction = run.pendingApprovalAction;
  const approvalActionLabel = pendingApprovalAction ? getActionLabel(pendingApprovalAction.actionType) : null;
  const awaitingStagedApproval = run.status === 'awaiting_approval' && Boolean(pendingApprovalAction?.messageId);
  const canResume =
    !awaitingStagedApproval &&
    (run.status === 'blocked' || run.status === 'awaiting_approval') &&
    Boolean(currentStep) &&
    !(
      ((currentStep?.kind === 'open-result' ||
        currentStep?.kind === 'verify-page' ||
        currentStep?.kind === 'verify-result' ||
        currentStep?.kind === 'prepare-side-effect') &&
        !run.selectedResultText) ||
      (currentStep?.kind === 'compare-options' && !run.lastObservation?.text) ||
      (currentStep?.kind === 'capture-structured-output' &&
        (!run.selectedResultText || !run.lastObservation?.url))
    );
  const canRestart =
    run.status === 'blocked' ||
    run.status === 'awaiting_approval' ||
    run.status === 'failed' ||
    run.status === 'completed';

  return (
    <div className="mb-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[0.76rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Browser task
            </span>
            {run.familyKind && (
              <Badge tone="muted">{run.familyKind.replace(/_/g, ' ')}</Badge>
            )}
            <Badge tone={getBrowserTaskRunTone(run.status)}>{formatBrowserTaskStatus(run.status)}</Badge>
            <span className="text-[0.74rem] text-[var(--text-muted)]">
              Step {Math.min(progress.completedCount + (currentStep ? 1 : 0), progress.totalCount)} of {progress.totalCount}
            </span>
          </div>
          <div className="mt-1 text-[0.82rem] text-[var(--text-primary)]">
            {run.normalizedGoal || run.summary}
          </div>
          <div className="mt-1 text-[0.72rem] text-[var(--text-muted)]">
            {currentStep
              ? `Current step: ${currentStep.label}`
              : lastCompletedStep
                ? `Last completed: ${lastCompletedStep.label}`
                : 'Awaiting the first step.'}
          </div>
          {!collapsed ? (
            <>
          {run.currentSubgoal && (
            <div className="mt-1 text-[0.72rem] text-[var(--text-muted)]">Subgoal: {run.currentSubgoal}</div>
          )}
          {run.shoppingIntent && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem]">
              <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                Shopping Intent
              </div>
              <div className="mt-1 flex flex-col gap-0.5 text-[var(--text-secondary)]">
                <div>Target: <span className="font-medium text-[var(--text-primary)]">{run.shoppingIntent.itemQuery}</span></div>
                {run.shoppingIntent.domainTarget && <div>Domain: {run.shoppingIntent.domainTarget}</div>}
              </div>
              {run.shoppingIntent.hardConstraints.length > 0 && (
                <div className="mt-1.5 text-[var(--text-muted)]">
                  Required: {run.shoppingIntent.hardConstraints.map(c => `${c.kind} ${c.operator} ${c.value}`).join(', ')}
                </div>
              )}
              {run.shoppingIntent.clarificationNeeded && (
                <div className="mt-2 text-[var(--text-warning)] font-medium">
                  Blocked: {run.shoppingIntent.clarificationReason}
                </div>
              )}
            </div>
          )}
          {!run.shoppingIntent && run.constraints.length > 0 && (
            <div className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
              Constraints: {run.constraints.join(' | ')}
            </div>
          )}
          {currentStep?.successCriteria && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem] text-[var(--text-muted)]">
              <div className="font-medium text-[var(--text-primary)]">Success criteria</div>
              <div className="mt-1">{currentStep.successCriteria}</div>
            </div>
          )}
          {currentIRStep && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[var(--text-primary)]">Typed action</span>
                <Badge tone={getCommitStateTone(currentIRStep.effectType === 'ReadOnly' ? 'not_required' : currentIRStep.commitState)}>
                  {currentIRStep.effectType}
                </Badge>
                <Badge tone={getCommitStateTone(currentIRStep.commitState)}>
                  {formatCompactBrowserLabel(currentIRStep.commitState)}
                </Badge>
                <span className="text-[var(--text-muted)]">
                  Approval: {currentIRStep.requiresApproval ? 'required' : 'not required'}
                </span>
              </div>
              {currentIRStep.actionSpec && (
                <div className="mt-1 text-[var(--text-secondary)]">
                  {currentIRStep.actionSpec.actionType}
                  {currentIRStep.actionSpec.selector ? ` -> ${currentIRStep.actionSpec.selector}` : ''}
                  {currentIRStep.actionSpec.url ? ` -> ${currentIRStep.actionSpec.url}` : ''}
                </div>
              )}
              {currentIRStep.preconditions.length > 0 && (
                <div className="mt-2 text-[var(--text-muted)]">
                  Preconditions: {currentIRStep.preconditions.filter((item) => item.status === 'passed').length} passed,{' '}
                  {currentIRStep.preconditions.filter((item) => item.status === 'failed').length} failed
                  {currentIRStep.preconditions.find((item) => item.status === 'failed')?.reason
                    ? `, ${currentIRStep.preconditions.find((item) => item.status === 'failed')?.reason}`
                    : ''}
                </div>
              )}
              {currentIRStep.postconditions.length > 0 && (
                <div className="mt-1 text-[var(--text-muted)]">
                  Postconditions: {currentIRStep.postconditions.filter((item) => item.status === 'passed').length} passed,{' '}
                  {currentIRStep.postconditions.filter((item) => item.status === 'failed').length} failed,{' '}
                  {currentIRStep.postconditions.filter((item) => item.status === 'pending').length} pending
                </div>
              )}
            </div>
          )}
          {run.skillExecution && (run.skillExecution.mode === 'compiled_skill' || run.skillExecution.fallbackReason) && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem] text-[var(--text-secondary)]">
              <div className="font-medium text-[var(--text-primary)]">
                {run.skillExecution.mode === 'compiled_skill'
                  ? `Using compiled skill: ${run.skillExecution.skillName || run.skillExecution.skillId || 'Unnamed skill'}`
                  : 'Compiled skill fallback'}
              </div>
              {run.skillExecution.mode === 'compiled_skill' ? (
                <>
                  {(() => {
                    const skill = assistant?.projectData.browserSkills.find((s) => s.id === run.skillExecution?.skillId);
                    if (skill) {
                      return (
                         <div className="mt-1 text-[var(--text-muted)]">
                           Active version: <span className="font-mono">{skill.activeVersionId || 'v0'}</span>
                         </div>
                      );
                    }
                    return null;
                  })()}
                  <div className="mt-1 text-[var(--text-muted)]">
                    Contract: {run.skillExecution.contractSatisfied ? 'preflight satisfied' : 'preflight pending'}
                  </div>
                  {run.skillExecution.healthStatus && (
                    <div className="mt-1 text-[var(--text-muted)]">
                      Health: {formatBrowserSkillHealthStatus(run.skillExecution.healthStatus)}
                    </div>
                  )}
                  {run.skillExecution.healthWarning && (
                    <div className="mt-1 text-[var(--text-warning)]">{run.skillExecution.healthWarning}</div>
                  )}
                  {run.skillExecution.latestHealthReportPath && (
                    <div className="mt-1 text-[var(--text-muted)]">
                      Latest health report: {run.skillExecution.latestHealthReportPath}
                    </div>
                  )}
                  {Object.keys(run.skillExecution.parameterBindings).length > 0 && (
                    <div className="mt-1 text-[var(--text-muted)]">
                      Parameters:{' '}
                      {Object.entries(run.skillExecution.parameterBindings)
                        .map(([key, value]) => `${key}=${value}`)
                        .join(', ')}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="mt-1 text-[var(--text-muted)]">
                    {formatBrowserSkillFallbackReason(run.skillExecution.fallbackReason)}
                  </div>
                  {run.skillExecution.healthStatus && (
                    <div className="mt-1 text-[var(--text-muted)]">
                      Skill health: {formatBrowserSkillHealthStatus(run.skillExecution.healthStatus)}
                    </div>
                  )}
                  {run.skillExecution.latestHealthReportPath && (
                    <div className="mt-1 text-[var(--text-muted)]">
                      Latest health report: {run.skillExecution.latestHealthReportPath}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {run.status === 'awaiting_approval' && (run.pendingActionSummary || run.approvalReason || pendingApprovalAction) && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[rgba(245,158,11,0.25)] bg-[rgba(245,158,11,0.08)] px-3 py-2 text-[0.72rem] text-[var(--text-secondary)]">
              <div className="font-medium text-[var(--text-primary)]">Approval required</div>
              {run.pendingActionSummary && <div className="mt-1">{run.pendingActionSummary}</div>}
              {run.approvalReason && <div className="mt-1 text-[var(--text-muted)]">{run.approvalReason}</div>}
              {approvalActionLabel && (
                <div className="mt-1 text-[var(--text-muted)]">Action: {approvalActionLabel}</div>
              )}
              {pendingApprovalAction?.effectType && (
                <div className="mt-1 text-[var(--text-muted)]">Effect: {pendingApprovalAction.effectType}</div>
              )}
              {pendingApprovalAction?.actionSpecSummary && (
                <div className="mt-1 text-[var(--text-muted)]">{pendingApprovalAction.actionSpecSummary}</div>
              )}
              {pendingApprovalAction?.selector && (
                <div className="mt-1 font-mono text-[0.68rem] text-[var(--text-muted)]">
                  Target selector: {pendingApprovalAction.selector}
                </div>
              )}
              {pendingApprovalAction?.url && (
                <div className="mt-1 font-mono text-[0.68rem] text-[var(--text-muted)]">
                  Target URL: {pendingApprovalAction.url}
                </div>
              )}
              {pendingApprovalAction?.messageId && (
                <div className="mt-3 flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => resolveRunAction(run.assistantId, pendingApprovalAction.messageId!, false)}
                  >
                    Deny
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => resolveRunAction(run.assistantId, pendingApprovalAction.messageId!, true)}
                  >
                    Approve
                  </Button>
                </div>
              )}
            </div>
          )}
          {run.steps.length > 0 && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2">
              <div className="text-[0.7rem] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Step progress
              </div>
              <div className="mt-2 space-y-1.5">
                {run.steps.map((step) => (
                  <div key={step.key} className="flex flex-wrap items-center justify-between gap-2 text-[0.72rem]">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{step.label}</span>
                        <Badge tone={getBrowserTaskStepTone(step.status)}>{formatBrowserTaskStatus(step.status)}</Badge>
                        {step.attempts > 0 && (
                          <span className="text-[var(--text-muted)]">
                            Attempt{step.attempts === 1 ? '' : 's'}: {step.attempts}
                          </span>
                        )}
                      </div>
                      {step.error && (
                        <div className="mt-0.5 text-[var(--text-warning)]">{step.error}</div>
                      )}
                      {step.verificationNote && (
                        <div className="mt-0.5 text-[var(--text-muted)]">{step.verificationNote}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {run.lastError && (
            <div className="mt-2 text-[0.72rem] text-[var(--text-warning)]">{run.lastError}</div>
          )}
          {run.lastRecoveryNote && (
            <div className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
              Recovery: {run.lastRecoveryNote}
            </div>
          )}
          {run.finalSummary && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem] text-[var(--text-muted)]">
              <div className="font-medium text-[var(--text-primary)]">Final summary</div>
              <div className="mt-1">{run.finalSummary}</div>
            </div>
          )}
          {run.selectedResultText && run.selectedResultReason && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem] text-[var(--text-muted)]">
              <div className="font-medium text-[var(--text-primary)]">Candidate selected</div>
              <div className="mt-1 font-medium text-[var(--text-secondary)]">{run.selectedResultText}</div>
              <div className="mt-1 border-t border-[rgba(255,255,255,0.05)] pt-1 text-[0.68rem] opacity-90">{run.selectedResultReason}</div>
            </div>
          )}
          {run.capturedArtifact && (
            <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem] text-[var(--text-muted)]">
              <div className="font-medium text-[var(--text-primary)]">{run.capturedArtifact.selectedTitle}</div>
              <div className="truncate">{run.capturedArtifact.selectedUrl}</div>
            </div>
          )}
          <BrowserTaskRunProofCard run={run} />
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {compiledSkillReady ? (
            <Badge tone="stable">Compiled browser skill ready</Badge>
          ) : canCompileSkill && onCompileSkill ? (
            <Button size="sm" variant="ghost" onClick={onCompileSkill}>
              Compile as browser skill
            </Button>
          ) : null}
          {canResume && (
            <Button size="sm" variant="ghost" onClick={onResume}>
              Resume
            </Button>
          )}
          {canRestart && (
            <Button size="sm" variant="ghost" onClick={onRestart}>
              Restart
            </Button>
          )}
          {onToggleCollapsed ? (
            <button
              type="button"
              className={runCardControlButtonClassName}
              aria-label={`${collapsed ? 'Expand' : 'Collapse'} Browser task card`}
              onClick={onToggleCollapsed}
            >
              {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          ) : null}
          {onDismiss ? (
            <button
              type="button"
              className={runCardControlButtonClassName}
              aria-label="Hide Browser task card"
              onClick={onDismiss}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Run page
// ---------------------------------------------------------------------------

export const RunPage = () => {
  const navigate = useNavigate();
  const assistants = useForgeStore((state) => state.assistants);
  const appendRunMessage = useForgeStore((state) => state.appendRunMessage);
  const browserTaskRuns = useForgeStore((state) => state.browserTaskRuns);
  const promoteBrowserArtifactToProjectExample = useForgeStore((state) => state.promoteBrowserArtifactToProjectExample);
  const addProjectExampleToDefaultDataset = useForgeStore((state) => state.addProjectExampleToDefaultDataset);
  const prepareDefaultDatasetExport = useForgeStore((state) => state.prepareDefaultDatasetExport);
  const compileBrowserRunToSkill = useForgeStore((state) => state.compileBrowserRunToSkill);
  const resumeBrowserTaskRun = useForgeStore((state) => state.resumeBrowserTaskRun);
  const restartBrowserTaskRun = useForgeStore((state) => state.restartBrowserTaskRun);
  const setRuntimeStatus = useForgeStore((state) => state.setRuntimeStatus);
  const resetRunSession = useForgeStore((state) => state.resetRunSession);
  const assistant = useSelectedAssistant();
  const browserSession = useForgeStore((state) => state.browserSession);
  const privacyMode = useForgeStore((state) => state.settings.privacyMode);
  const lastBrowserIntentNormalizationOutcome = useForgeStore((state) => state.lastBrowserIntentNormalizationOutcome);
  const [draftMessage, setDraftMessage] = useState('');
  const [collapsedCards, setCollapsedCards] = useState<Partial<Record<RunSecondaryCardId, boolean>>>({});
  const [hiddenCards, setHiddenCards] = useState<Partial<Record<RunSecondaryCardId, boolean>>>({});
  const safeDiagnostics = Array.isArray(browserSession?.diagnostics) ? browserSession.diagnostics : [];
  const safeConversation = Array.isArray(assistant?.runtime?.conversation) ? assistant.runtime.conversation : [];
  const browserStatus = browserSession?.bridgeStatus ?? 'disconnected';
  const rawBrowserMode = browserSession?.bridgeMode ?? 'managed-browser';
  const preferredBrowserMode = browserSession?.preferredBridgeMode ?? 'browser-extension';
  const browserLastError = browserSession?.lastError ?? '';
  const browserUrl = browserSession?.url ?? '';
  const browserContextLabel = browserSession?.contextLabel ?? 'Browser session';
  const browserTitle = browserSession?.title ?? '';
  const browserFallback = Boolean(browserSession?.usedFallback);
  const normalizerStatus = getNormalizerStatusDisplay(privacyMode, lastBrowserIntentNormalizationOutcome);
  const latestBrowserTaskRun = assistant
    ? Object.values(browserTaskRuns)
        .filter((run) => run.assistantId === assistant.id && run.status !== 'cancelled')
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0] ?? null
    : null;
  const latestBrowserArtifact = assistant ? getLatestBrowserArtifact(assistant.runtime.artifacts) : null;
  const existingCompiledBrowserSkill = latestBrowserTaskRun
    ? assistant?.projectData.browserSkills.find((skill) => skill.sourceRunIds.includes(latestBrowserTaskRun.id)) ?? null
    : null;
  const canCompileLatestBrowserRun = Boolean(
    latestBrowserTaskRun &&
      latestBrowserTaskRun.status === 'completed' &&
      latestBrowserTaskRun.outcomeSummary?.outcomeStatus === 'verified_success' &&
      latestBrowserTaskRun.taskIR &&
      latestBrowserTaskRun.evidenceBundlePath &&
      !latestBrowserTaskRun.failureAttribution &&
      !existingCompiledBrowserSkill,
  );
  const projectExamples = assistant?.projectData.examples ?? [];
  const projectDatasets = assistant?.projectData.datasets ?? [];
  const projectDatasetExports = assistant?.projectData.datasetExports ?? [];
  const defaultProjectDataset =
    projectDatasets.find((dataset) => dataset.kind === 'training-example-dataset') ?? null;
  const defaultProjectDatasetExport = defaultProjectDataset
    ? projectDatasetExports.find(
        (datasetExport) =>
          datasetExport.kind === 'training-prepared-dataset-export' &&
          datasetExport.datasetId === defaultProjectDataset.id,
      ) ?? null
    : null;
  const relevantProjectExamples = latestBrowserTaskRun
    ? latestBrowserTaskRun.retrievedProjectExamples
        .map((link) => {
          const example = projectExamples.find((item) => item.id === link.exampleId);
          return example ? { example, link } : null;
        })
        .filter(
          (
            item,
          ): item is {
            example: (typeof projectExamples)[number];
            link: BrowserTaskRun['retrievedProjectExamples'][number];
          } => Boolean(item),
        )
        .slice(0, 3)
    : [];
  const latestArtifactProjectExample = latestBrowserArtifact
    ? projectExamples.find((example) => example.sourceArtifactId === latestBrowserArtifact.id) ?? null
    : null;
  const latestArtifactDatasetItem = latestArtifactProjectExample
    ? defaultProjectDataset?.items.find((item) => item.sourceExampleId === latestArtifactProjectExample.id) ?? null
    : null;
  const canPrepareDefaultDataset = Boolean(defaultProjectDataset && defaultProjectDataset.itemCount > 0);
  const toggleCardCollapsed = (cardId: RunSecondaryCardId) =>
    setCollapsedCards((current) => ({ ...current, [cardId]: !current[cardId] }));
  const dismissCard = (cardId: RunSecondaryCardId) =>
    setHiddenCards((current) => ({ ...current, [cardId]: true }));
  const restoreCard = (cardId: RunSecondaryCardId) =>
    setHiddenCards((current) => ({ ...current, [cardId]: false }));
  const visibleHiddenCards = [
    latestBrowserTaskRun ? { id: 'browser-task' as const, title: 'Browser task' } : null,
    relevantProjectExamples.length > 0 ? { id: 'project-examples' as const, title: 'Relevant project examples' } : null,
    latestBrowserArtifact ? { id: 'latest-artifact' as const, title: 'Latest artifact' } : null,
    canPrepareDefaultDataset || defaultProjectDatasetExport
      ? { id: 'dataset-export' as const, title: 'Dataset export' }
      : null,
  ].filter((card): card is { id: RunSecondaryCardId; title: string } => Boolean(card && hiddenCards[card.id]));

  if (!assistants.length) {
    return (
      <div>
        <ScreenHeader title="Run" />
        <EmptyState icon={Bot} title="No assistants" description="Create and activate an assistant before using Run." />
      </div>
    );
  }

  const activeVersion = assistant ? getActiveVersion(assistant) : null;
  const pendingChanges = assistant ? hasPendingDraftChanges(assistant) : false;

  if (!assistant || !activeVersion) {
    return (
      <div>
        <ScreenHeader title="Run" />
        <EmptyState
          action={<Button iconRight={<ArrowRight className="h-3.5 w-3.5" />} variant="primary" onClick={() => navigate('/build')}>Open Build</Button>}
          description={assistant ? 'Finish validation and activate this assistant in Build first.' : 'Select an assistant to run.'}
          icon={Bot}
          title={assistant ? `${getAssistantDisplayName(assistant)} needs activation` : 'Select an assistant'}
        />
      </div>
    );
  }

  const handleSend = () => {
    if (!draftMessage.trim()) return;
    appendRunMessage(assistant.id, draftMessage.trim());
    setDraftMessage('');
  };

  return (
    <div className="flex h-full flex-col">
      {/* Slim header */}
      <div className="flex items-center justify-between pb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-[1.1rem] font-semibold tracking-[-0.02em]">{getAssistantDisplayName(assistant)}</h2>
          <Badge tone="stable">{activeVersion.label}</Badge>
          {pendingChanges && <Badge tone="attention">Draft pending</Badge>}
          <Badge tone={browserStatus === 'connected' ? 'stable' : browserStatus === 'failed' ? 'attention' : 'muted'}>
            <Globe className="mr-1 h-3 w-3" />
            Browser: {browserStatus} (active: {rawBrowserMode}, preferred: {preferredBrowserMode})
          </Badge>
          {normalizerStatus && <Badge tone={normalizerStatus.tone}>Normalizer: {normalizerStatus.label}</Badge>}
        </div>
        <div className="flex items-center gap-2">
          <Button
            iconLeft={assistant.runtime.status === 'Running' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            variant="ghost"
            size="sm"
            onClick={() => setRuntimeStatus(assistant.id, assistant.runtime.status === 'Running' ? 'Paused' : 'Running')}
          >
            {assistant.runtime.status === 'Running' ? 'Pause' : assistant.runtime.status === 'Paused' ? 'Resume' : 'Start'}
          </Button>
          <Button
            iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
            variant="ghost"
            size="sm"
            onClick={() => resetRunSession(assistant.id)}
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Pending changes notice */}
      {pendingChanges && (
        <div className="mb-4 rounded-[var(--radius-md)] bg-[rgba(255,255,255,0.02)] px-4 py-2.5 text-[0.78rem] text-[var(--text-muted)]">
          Build has unpublished draft changes. Run stays on {activeVersion.label} until you activate.
        </div>
      )}

      {(browserUrl || browserLastError) && (
        <div className="mb-3 rounded-[var(--radius-md)] bg-[rgba(255,255,255,0.02)] px-4 py-2.5 text-[0.76rem] text-[var(--text-muted)]">
          {browserLastError
            ? `Browser bridge error: ${browserLastError}`
            : `${browserContextLabel}${browserFallback ? ' (fallback)' : ''}: ${browserTitle || '(untitled)'} — ${browserUrl}`}
          {safeDiagnostics.length > 0 && (
            <div className="mt-2 font-mono text-[0.68rem] text-[var(--text-muted)]">
              {safeDiagnostics[safeDiagnostics.length - 1]}
            </div>
          )}
        </div>
      )}

      {!browserUrl && browserStatus !== 'connected' && (
        <div className="mb-3 rounded-[var(--radius-md)] bg-[rgba(255,255,255,0.015)] px-4 py-2 text-[0.72rem] text-[var(--text-muted)]">
          Tip: start Chrome/Edge with <span className="font-mono">--remote-debugging-port=9222</span> then run
          <span className="font-mono"> connect browser chrome existing-debug attach-only</span>.
        </div>
      )}

      {latestBrowserTaskRun && !hiddenCards['browser-task'] && (
        <BrowserTaskRunCard
          run={latestBrowserTaskRun}
          onResume={() => resumeBrowserTaskRun(assistant.id, latestBrowserTaskRun.id)}
          onRestart={() => restartBrowserTaskRun(assistant.id, latestBrowserTaskRun.id)}
          onCompileSkill={() => void compileBrowserRunToSkill(assistant.id, latestBrowserTaskRun.id)}
          canCompileSkill={canCompileLatestBrowserRun}
          compiledSkillReady={Boolean(existingCompiledBrowserSkill)}
          collapsed={Boolean(collapsedCards['browser-task'])}
          onToggleCollapsed={() => toggleCardCollapsed('browser-task')}
          onDismiss={() => dismissCard('browser-task')}
        />
      )}

      {relevantProjectExamples.length > 0 && !hiddenCards['project-examples'] && (
        <RunSecondaryCardShell
          title="Relevant project examples"
          subtitle="Deterministic matches from saved project examples"
          collapsed={Boolean(collapsedCards['project-examples'])}
          onToggleCollapsed={() => toggleCardCollapsed('project-examples')}
          onDismiss={() => dismissCard('project-examples')}
        >
          <div className="grid gap-2">
            {relevantProjectExamples.map(({ example, link }) => (
              <div
                key={example.id}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[0.78rem] font-medium text-[var(--text-primary)]">{example.title}</span>
                  <Badge tone="muted">{example.sourceSite}</Badge>
                </div>
                <div className="mt-1 text-[0.7rem] text-[var(--text-muted)]">{link.reason}</div>
              </div>
            ))}
          </div>
        </RunSecondaryCardShell>
      )}

      {latestBrowserArtifact && !hiddenCards['latest-artifact'] && (
        <RunSecondaryCardShell
          title="Latest artifact"
          badges={
            <>
              <Badge tone="stable">{latestBrowserArtifact.sourceSite}</Badge>
              <span className="text-[0.72rem] text-[var(--text-muted)]">
                Saved {formatArtifactTimestamp(latestBrowserArtifact.createdAt)}
              </span>
            </>
          }
          collapsed={Boolean(collapsedCards['latest-artifact'])}
          onToggleCollapsed={() => toggleCardCollapsed('latest-artifact')}
          onDismiss={() => dismissCard('latest-artifact')}
        >
          <div className="text-[0.82rem] font-medium text-[var(--text-primary)]">
            {latestBrowserArtifact.selectedTitle}
          </div>
          <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
            {latestBrowserArtifact.selectedUrl}
          </div>
          <div className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
            Captured from {latestBrowserTaskRun?.id === latestBrowserArtifact.runId ? 'the current browser task' : 'a saved browser task'}.
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[0.72rem] text-[var(--text-muted)]">
              Project examples: {projectExamples.length}
            </span>
            {latestArtifactProjectExample ? (
              <>
                <Badge tone="stable">Saved to project examples</Badge>
                <span className="text-[0.72rem] text-[var(--text-muted)]">
                  Dataset items: {defaultProjectDataset?.itemCount ?? 0}
                </span>
                {latestArtifactDatasetItem ? (
                  <Badge tone="stable">Added to dataset</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => addProjectExampleToDefaultDataset(assistant.id, latestArtifactProjectExample.id)}
                  >
                    Add to dataset
                  </Button>
                )}
              </>
            ) : (
              <Button
                size="sm"
                variant="primary"
                onClick={() => promoteBrowserArtifactToProjectExample(assistant.id, latestBrowserArtifact.id)}
              >
                Save as project example
              </Button>
            )}
          </div>
        </RunSecondaryCardShell>
      )}

      {(canPrepareDefaultDataset || defaultProjectDatasetExport) && !hiddenCards['dataset-export'] && (
        <RunSecondaryCardShell
          title="Dataset export"
          badges={defaultProjectDatasetExport ? <Badge tone="stable">Prepared dataset</Badge> : null}
          collapsed={Boolean(collapsedCards['dataset-export'])}
          onToggleCollapsed={() => toggleCardCollapsed('dataset-export')}
          onDismiss={() => dismissCard('dataset-export')}
        >
          <div className="text-[0.72rem] text-[var(--text-muted)]">
            Prepared for future training or generation use. This is not training itself.
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[0.72rem] text-[var(--text-muted)]">
            <span>Dataset items: {defaultProjectDataset?.itemCount ?? 0}</span>
            {defaultProjectDatasetExport ? (
              <>
                <span>Records: {defaultProjectDatasetExport.recordCount}</span>
                <span>
                  Normalized text: {defaultProjectDatasetExport.textReadyRecordCount} of {defaultProjectDatasetExport.recordCount}
                </span>
                <span>Last prepared: {formatArtifactTimestamp(defaultProjectDatasetExport.updatedAt)}</span>
              </>
            ) : null}
          </div>
          {defaultProjectDatasetExport ? (
            <div className="mt-2 truncate text-[0.72rem] text-[var(--text-muted)]">
              Export file: {defaultProjectDatasetExport.exportedPath}
            </div>
          ) : canPrepareDefaultDataset ? (
            <div className="mt-3">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void prepareDefaultDatasetExport(assistant.id)}
              >
                Prepare dataset
              </Button>
            </div>
          ) : null}
        </RunSecondaryCardShell>
      )}

      {visibleHiddenCards.length > 0 && (
        <div className="mb-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.015)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Hidden cards
            </span>
            {visibleHiddenCards.map((card) => (
              <Button
                key={card.id}
                size="sm"
                variant="ghost"
                onClick={() => restoreCard(card.id)}
                aria-label={`Restore ${card.title} card`}
              >
                Restore {card.title}
              </Button>
            ))}
            {visibleHiddenCards.length > 1 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setHiddenCards((current) =>
                    visibleHiddenCards.reduce(
                      (next, card) => ({ ...next, [card.id]: false }),
                      { ...current },
                    ),
                  )
                }
              >
                Restore all
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {/* Conversation */}
      <div className="flex-1 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-0)] p-5">
        <div className="space-y-3">
          {safeConversation.map((message) => (
            <MessageBubble key={message.id} message={message} assistantId={assistant.id} />
          ))}
        </div>
      </div>

      {/* Input */}
      <div className="mt-4 flex items-center gap-3">
        <input
          className="h-10 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-transparent px-4 text-[0.86rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition focus:border-[var(--border-medium)]"
          placeholder={`Ask ${getAssistantDisplayName(assistant)}...`}
          value={draftMessage}
          onChange={(e) => setDraftMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draftMessage.trim()) {
              handleSend();
            }
          }}
        />
        <Button
          iconLeft={<Send className="h-3.5 w-3.5" />}
          variant="primary"
          onClick={handleSend}
        >
          Send
        </Button>
      </div>
    </div>
  );
};
