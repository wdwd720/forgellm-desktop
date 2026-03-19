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

export type ActionType = 'open-file' | 'open-url' | 'run-command';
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

export interface RunArtifact {
  id: string;
  label: string;
  summary: string;
  status: 'Ready' | 'Pending';
}

export interface AssistantRuntimeState {
  status: RuntimeStatus;
  lastRunAt: string | null;
  conversation: RunMessage[];
  contextNotes: string[];
  artifacts: RunArtifact[];
  activeVersionId: string | null;
}

export interface AssistantRecord {
  id: string;
  createdAt: string;
  activeVersionId: string | null;
  draft: AssistantDraftState;
  versions: AssistantVersion[];
  runtime: AssistantRuntimeState;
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
