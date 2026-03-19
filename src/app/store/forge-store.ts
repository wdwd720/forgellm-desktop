import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { workspaceEnvironment } from '@/app/environment/workspace';
import { capabilities, personaChoices, projects, workspaceSummary } from '@/data/mock-data';
import { retrieveChunks, synthesizeResponse } from '@/lib/retrieval';
import type { SourceChunks } from '@/lib/retrieval';
import type {
  ActivityEntry,
  AppSettings,
  AssistantCapabilityChoice,
  AssistantConfiguration,
  AssistantDraftState,
  AssistantKnowledgeSource,
  AssistantRecord,
  AssistantVersion,
  BuildStep,
  BuilderStyle,
  RunMessage,
  ActionType,
  RunAction,
  CapabilityLevel,
  ValidationCheck,
  ValidationReadiness,
  WorkspaceConfig,
  WorkspaceSnapshot,
  WorkspaceSourceRecord,
} from '@/types/mvp';

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const nowIso = () => new Date().toISOString();

const defaultSettings: AppSettings = {
  appearance: 'Graphite',
  updateChannel: 'Preview',
  privacyMode: 'Local only',
  commandHints: true,
  launchToRun: true,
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
  artifacts: [],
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
      runtime: {
        ...createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Running'),
        artifacts: [
          {
            id: createId('artifact'),
            label: 'Escalation packet draft',
            summary: 'Prepared from the current live runtime session.',
            status: 'Ready',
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
      runtime: createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Idle'),
    };
  }

  return {
    id: projects[projectIndex].id,
    createdAt,
    activeVersionId: null,
    draft: createDraftState(configuration, null, 'knowledge'),
    versions: [],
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

  if (activationState === 'Active') {
    const activeVersion = createVersion(configuration, 'v1.0', 'Migrated active version.', 'Active');
    const runtimeCandidate = legacy.runtime as Partial<AssistantRecord['runtime']> | undefined;

    return {
      id: String(legacy.id ?? createId('assistant')),
      createdAt,
      activeVersionId: activeVersion.id,
      draft: createDraftState(configuration, activeVersion.id, buildStep, createdAt),
      versions: [activeVersion],
      runtime: {
        ...createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Idle'),
        ...runtimeCandidate,
        activeVersionId: activeVersion.id,
      },
    };
  }

  return {
    id: String(legacy.id ?? createId('assistant')),
    createdAt,
    activeVersionId: null,
    draft: createDraftState(configuration, null, buildStep),
    versions: [],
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

interface ForgeState {
  workspace: WorkspaceConfig;
  builderStyle: BuilderStyle;
  hasCompletedOnboarding: boolean;
  onboardingStep: number;
  assistants: AssistantRecord[];
  sources: WorkspaceSourceRecord[];
  selectedAssistantId: string | null;
  lastRoute: string;
  activity: ActivityEntry[];
  settings: AppSettings;
  hydrateWorkspaceSnapshot: (snapshot: WorkspaceSnapshot) => void;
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
  prepareWorkspaceSource: (sourceId: string) => Promise<void>;
  attachWorkspaceSource: (assistantId: string, sourceId: string) => void;
  detachWorkspaceSource: (assistantId: string, sourceId: string) => void;
  setModelMode: (assistantId: string, modelMode: string, advancedMode?: string) => void;
  setCapabilityLevel: (assistantId: string, capabilityId: string, level: AssistantCapabilityChoice['level']) => void;
  runValidation: (assistantId: string) => ValidationReadiness;
  activateAssistant: (assistantId: string) => boolean;
  resetDraftToActive: (assistantId: string) => boolean;
  appendRunMessage: (assistantId: string, prompt: string) => void;
  updateRunMessage: (assistantId: string, messageId: string, patch: Partial<RunMessage>) => void;
  resolveRunAction: (assistantId: string, messageId: string, approved: boolean) => void;
  setRuntimeStatus: (assistantId: string, status: AssistantRecord['runtime']['status']) => void;
  resetRunSession: (assistantId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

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
      assistants: initialAssistants,
      sources: initialSources,
      selectedAssistantId: null,
      lastRoute: '/home',
      activity: initialActivity,
      settings: defaultSettings,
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
          settings: snapshot.settings,
        })),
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

        const readiness = get().runValidation(assistantId);
        if (readiness !== 'Ready') {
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
              runtime: createRuntimeState(newVersion.configuration, newVersion.id, newVersion.label, 'Idle'),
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
        
        if (lowerPrompt.startsWith('open url ') || lowerPrompt.startsWith('open website ')) {
          const url = prompt.replace(/^open (url|website) /i, '').trim();
          actionRequest = {
            id: createId('action'),
            type: 'open-url',
            payload: { url: url.startsWith('http') ? url : `https://${url}` },
            status: 'Requested',
            requestedAt: nowIso()
          };
        } else if (lowerPrompt.startsWith('open file ') || lowerPrompt.startsWith('open folder ')) {
          const targetPath = prompt.replace(/^open (file|folder) /i, '').trim();
          actionRequest = {
            id: createId('action'),
            type: 'open-file',
            payload: { path: targetPath },
            status: 'Requested',
            requestedAt: nowIso()
          };
        } else if (lowerPrompt.startsWith('run command ')) {
          const cmd = prompt.replace(/^run command /i, '').trim();
          actionRequest = {
            id: createId('action'),
            type: 'run-command',
            payload: { command: cmd },
            status: 'Requested',
            requestedAt: nowIso()
          };
        }

        if (actionRequest) {
          // Check capabilities
          const capMap = new Map(activeVersion.configuration.capabilities.map(c => [c.id, c.level]));
          let requiredLevel: CapabilityLevel = 'Ask first';
          
          if (actionRequest.type === 'open-file') {
             requiredLevel = capMap.get('fs-read') || 'Ask first';
          } else if (actionRequest.type === 'open-url') {
             requiredLevel = capMap.get('connectors') || 'Ask first';
          } else if (actionRequest.type === 'run-command') {
             requiredLevel = capMap.get('shell-run') || 'Ask first';
          }

          if (requiredLevel === 'Off') {
             actionRequest.status = 'Denied';
             actionRequest.completedAt = nowIso();
             actionRequest.error = 'Blocked by active capability policy.';
          } else if (requiredLevel === 'Enabled') {
             actionRequest.status = 'Approved';
          }
          
          // Replace placeholder instantly with the action request
          get().updateRunMessage(assistantId, placeholderId, {
             content: actionRequest.status === 'Denied' 
                ? `${activeVersion.configuration.name} cannot perform this action because it violates the active permission policy.`
                : `${activeVersion.configuration.name} has prepared an action.`,
             isLoading: false,
             action: actionRequest
          });

          // Log action request to activity
          set((state) => ({
            activity: addActivityEntry(state, {
                assistantId,
                category: 'Run',
                title: 'Action Requested',
                summary: `Assistant proposed an action: ${actionRequest?.type}`,
                level: actionRequest?.status === 'Denied' ? 'Warning' : 'Info',
                detail: [`policy=${requiredLevel}`]
            })
          }));

          // If auto-approved, trigger execution immediately
          if (actionRequest.status === 'Approved') {
            void get().resolveRunAction(assistantId, placeholderId, true);
          }
          
          return;
        }

        // Async grounded retrieval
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
        const msg = assistant?.runtime.conversation.find((m) => m.id === messageId);
        const action = msg?.action;
        if (!assistant || !action || (action.status !== 'Requested' && action.status !== 'Approved')) return;

        if (!approved) {
           get().updateRunMessage(assistantId, messageId, {
             content: 'Action was denied by user.',
             action: { ...action, status: 'Denied', completedAt: nowIso(), error: 'User explicitly denied the action.' }
           });
           set((state) => ({
             activity: addActivityEntry(state, {
                assistantId,
                category: 'Run',
                title: 'Action Denied',
                summary: `User denied execution of ${action.type}.`,
                level: 'Warning',
                detail: []
             })
           }));
           return;
        }

        // Execute action
        get().updateRunMessage(assistantId, messageId, {
          content: `Executing ${action.type}...`,
          action: { ...action, status: 'Running' }
        });

        const workspace = get().workspace;
        let result: { success: boolean; error?: string };
        try {
          result = await workspaceEnvironment.executeAction(workspace, action.type, action.payload);
        } catch (err: any) {
          result = { success: false, error: err.message };
        }

        const finalStatus = result.success ? 'Completed' : 'Failed';
        get().updateRunMessage(assistantId, messageId, {
          content: result.success ? `Successfully executed ${action.type}.` : `Failed to execute ${action.type}.`,
          action: { 
             ...action, 
             status: finalStatus, 
             completedAt: nowIso(), 
             result: result.success ? 'Success' : undefined,
             error: result.error 
          }
        });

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
      resetRunSession: (assistantId) =>
        set((state) => ({
          assistants: updateAssistantById(state.assistants, assistantId, (assistant) => {
            const activeVersion = getActiveVersion(assistant);
            if (!activeVersion) {
              return assistant;
            }

            return {
              ...assistant,
              runtime: createRuntimeState(activeVersion.configuration, activeVersion.id, activeVersion.label, 'Idle'),
            };
          }),
          activity: addActivityEntry(state, {
            assistantId,
            category: 'Run',
            title: 'Live runtime reset',
            summary: 'Conversation and generated artifacts were cleared for a fresh session.',
            level: 'Info',
            detail: ['run.session=reset'],
          }),
        })),
      updateSettings: (patch) =>
        set((state) => ({
          settings: {
            ...state.settings,
            ...patch,
          },
        })),
    }),
    {
      name: 'forge-llm-desktop-mvp',
      version: 4,
      storage: createJSONStorage(() => localStorage),
      migrate: (persistedState) => {
        const candidate = persistedState as Partial<ForgeState> & {
          assistants?: PersistedLegacyAssistant[];
          sources?: WorkspaceSourceRecord[];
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
          assistants,
          sources,
          selectedAssistantId:
            candidate.selectedAssistantId ??
            (assistants[0] ? String(assistants[0].id) : null),
          lastRoute: candidate.lastRoute ?? '/home',
          activity: candidate.activity ?? initialActivity,
          settings: candidate.settings ?? defaultSettings,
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
      }),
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
