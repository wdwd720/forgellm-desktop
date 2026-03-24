import type { StatusTone } from '@/types/domain';
import type {
  AssistantConfiguration,
  AssistantRecord,
  AssistantStatusDescriptor,
  AssistantVersion,
  AssistantVersionState,
  BuildStep,
  CapabilityLevel,
  ValidationReadiness,
} from '@/types/mvp';

export const buildSteps: Array<{
  id: BuildStep;
  label: string;
  summary: string;
  required: boolean;
}> = [
    {
      id: 'identity',
      label: 'Identity',
      summary: 'Name, purpose, domain, and behavior profile.',
      required: true,
    },
    {
      id: 'knowledge',
      label: 'Knowledge',
      summary: 'Trusted sources, grounding posture, and source quality.',
      required: true,
    },
    {
      id: 'model',
      label: 'Model',
      summary: 'Choose the MVP build path and optional advanced mode.',
      required: true,
    },
    {
      id: 'capabilities',
      label: 'Capabilities',
      summary: 'Set permissions, approvals, and operational boundaries.',
      required: true,
    },
    {
      id: 'validate',
      label: 'Validate',
      summary: 'Check readiness before activation.',
      required: true,
    },
    {
      id: 'activate',
      label: 'Activate',
      summary: 'Promote the draft into the active runtime version.',
      required: true,
    },
  ];

export const buildStepLabel = (step: BuildStep) =>
  buildSteps.find((item) => item.id === step)?.label ?? 'Build';

export const validationTone = (readiness: ValidationReadiness): StatusTone => {
  if (readiness === 'Ready') {
    return 'stable';
  }

  if (readiness === 'Needs attention') {
    return 'attention';
  }

  return 'muted';
};

export const activationTone = (state: AssistantVersionState): StatusTone =>
  state === 'Active' ? 'stable' : 'muted';

export const runtimeTone = (
  status: AssistantRecord['runtime']['status'],
): StatusTone => {
  if (status === 'Running') {
    return 'active';
  }

  if (status === 'Paused') {
    return 'attention';
  }

  return 'muted';
};

export const capabilityLevelTone = (level: CapabilityLevel): StatusTone => {
  if (level === 'Enabled') {
    return 'stable';
  }

  if (level === 'Review') {
    return 'active';
  }

  if (level === 'Ask first') {
    return 'attention';
  }

  return 'muted';
};

export const getActiveVersion = (assistant: AssistantRecord): AssistantVersion | null =>
  assistant.versions.find((version) => version.id === assistant.activeVersionId) ?? null;

export const getDraftConfiguration = (assistant: AssistantRecord) => assistant.draft.configuration;

export const getLiveConfiguration = (assistant: AssistantRecord) =>
  getActiveVersion(assistant)?.configuration ?? null;

export const getAssistantDisplayName = (assistant: AssistantRecord) =>
  getDraftConfiguration(assistant).name || getLiveConfiguration(assistant)?.name || 'Untitled assistant';

export const getAssistantLastTouchedAt = (assistant: AssistantRecord) => assistant.draft.updatedAt;

export const getAssistantKnowledgeCount = (assistant: AssistantRecord) =>
  getDraftConfiguration(assistant).knowledge.length;

export const getAssistantEnabledCapabilityCount = (assistant: AssistantRecord) =>
  getDraftConfiguration(assistant).capabilities.filter((capability) => capability.level === 'Enabled').length;

export const getAssistantReviewCapabilityCount = (assistant: AssistantRecord) =>
  getDraftConfiguration(assistant).capabilities.filter((capability) => capability.level === 'Review').length;

const normalizeKnowledge = (configuration: AssistantConfiguration) =>
  configuration.knowledge
    .map((source) => ({
      sourceId: source.sourceId,
      name: source.name,
      type: source.type,
      summary: source.summary,
      status: source.status,
      sourceCount: source.sourceCount,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

const normalizeCapabilities = (configuration: AssistantConfiguration) =>
  configuration.capabilities
    .map((capability) => ({
      id: capability.id,
      level: capability.level,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));

const normalizeConfiguration = (configuration: AssistantConfiguration) => ({
  name: configuration.name,
  purpose: configuration.purpose,
  domain: configuration.domain,
  mission: configuration.mission,
  tone: configuration.tone,
  summary: configuration.summary,
  modelMode: configuration.modelMode,
  advancedMode: configuration.advancedMode,
  operatingMode: configuration.operatingMode ?? 'guarded',
  knowledge: normalizeKnowledge(configuration),
  capabilities: normalizeCapabilities(configuration),
});

export const hasPendingDraftChanges = (assistant: AssistantRecord) => {
  const live = getLiveConfiguration(assistant);
  if (!live) {
    return true;
  }

  return JSON.stringify(normalizeConfiguration(getDraftConfiguration(assistant))) !== JSON.stringify(normalizeConfiguration(live));
};

export const getDraftChangeSummary = (assistant: AssistantRecord) => {
  const live = getLiveConfiguration(assistant);
  const draft = getDraftConfiguration(assistant);

  if (!live) {
    const sections = ['Identity', 'Knowledge', 'Model', 'Capabilities'];

    return {
      count: sections.length,
      sections,
      label: 'First draft',
    };
  }

  const sections: string[] = [];

  if (
    live.name !== draft.name ||
    live.purpose !== draft.purpose ||
    live.domain !== draft.domain ||
    live.mission !== draft.mission ||
    live.tone !== draft.tone ||
    live.summary !== draft.summary
  ) {
    sections.push('Identity');
  }

  if (JSON.stringify(normalizeKnowledge(live)) !== JSON.stringify(normalizeKnowledge(draft))) {
    sections.push('Knowledge');
  }

  if (live.modelMode !== draft.modelMode || live.advancedMode !== draft.advancedMode) {
    sections.push('Model');
  }

  if (JSON.stringify(normalizeCapabilities(live)) !== JSON.stringify(normalizeCapabilities(draft))) {
    sections.push('Capabilities');
  }

  if ((live.operatingMode ?? 'guarded') !== (draft.operatingMode ?? 'guarded')) {
    sections.push('Operating mode');
  }

  return {
    count: sections.length,
    sections,
    label: sections.length ? `${sections.length} pending area${sections.length > 1 ? 's' : ''}` : 'No pending changes',
  };
};

export const getAssistantStatus = (assistant: AssistantRecord): AssistantStatusDescriptor => {
  const activeVersion = getActiveVersion(assistant);
  const pendingChanges = hasPendingDraftChanges(assistant);
  const readiness = assistant.draft.validation.readiness;
  const hasValidatedDraft = Boolean(assistant.draft.validation.lastRunAt);

  if (!activeVersion) {
    if (readiness === 'Ready' && hasValidatedDraft) {
      return {
        label: 'Needs activation',
        tone: 'attention',
        detail: 'The first draft is validated and ready to promote into a live version.',
      };
    }

    if (readiness === 'Needs attention' || hasValidatedDraft) {
      return {
        label: 'Needs validation',
        tone: 'attention',
        detail: 'The first draft still has unresolved checks before it can go live.',
      };
    }

    return {
      label: 'Draft only',
      tone: 'muted',
      detail: 'No live version exists yet.',
    };
  }

  if (pendingChanges) {
    if (readiness === 'Ready' && hasValidatedDraft) {
      return {
        label: 'Pending activation',
        tone: 'attention',
        detail: `${activeVersion.label} is live. Draft changes are ready to promote.`,
      };
    }

    return {
      label: 'Active with pending draft',
      tone: 'active',
      detail: `${activeVersion.label} is live. Draft changes are still in progress.`,
    };
  }

  return {
    label: 'Active',
    tone: 'stable',
    detail: `${activeVersion.label} is live in Run with no pending draft changes.`,
  };
};

export const getNextVersionLabel = (assistant: AssistantRecord) => `v${assistant.versions.length + 1}.0`;

export const nextAssistantAction = (assistant: AssistantRecord) => {
  const status = getAssistantStatus(assistant);
  const activeVersion = getActiveVersion(assistant);
  const draft = getDraftConfiguration(assistant);

  if (activeVersion && !hasPendingDraftChanges(assistant)) {
    return {
      label: 'Open in Run',
      path: '/run',
      summary: `${activeVersion.label} is live and ready inside ForgeLLM Desktop.`,
    };
  }

  if (!draft.name || !draft.purpose || !draft.domain) {
    return {
      label: 'Complete identity',
      path: '/build',
      summary: 'Define the assistant scope before moving deeper into Build.',
    };
  }

  if (!draft.knowledge.length) {
    return {
      label: 'Attach knowledge',
      path: '/build',
      summary: 'Ground the draft with at least one trusted source.',
    };
  }

  if (assistant.draft.validation.readiness !== 'Ready' || !assistant.draft.validation.lastRunAt) {
    return {
      label: 'Validate draft',
      path: '/build',
      summary: 'Run the draft checks before activation.',
    };
  }

  return {
    label: activeVersion ? 'Activate new version' : 'Activate assistant',
    path: '/build',
    summary: status.detail,
  };
};
