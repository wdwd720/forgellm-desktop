export type StatusTone =
  | 'stable'
  | 'attention'
  | 'warning'
  | 'critical'
  | 'active'
  | 'muted';

export type RunStatus = 'Queued' | 'Running' | 'Completed' | 'Blocked';

export interface WorkspaceSummary {
  id: string;
  name: string;
  path: string;
  tier: string;
  storageUsed: string;
  runtimeMode: string;
  summary: string;
}

export interface WorkspaceChoice {
  id: string;
  name: string;
  path: string;
  label: string;
  description: string;
}

export interface PersonaChoice {
  id: string;
  title: string;
  summary: string;
  focus: string[];
}

export interface HealthLane {
  id: string;
  label: string;
  value: string;
  summary: string;
  tone: StatusTone;
}

export interface Project {
  id: string;
  name: string;
  domain: string;
  description: string;
  status: StatusTone;
  target: string;
  datasets: number;
  evaluations: number;
  owner: string;
  updatedAt: string;
  stage: string;
  progress: number;
  tags: string[];
}

export interface Dataset {
  id: string;
  name: string;
  type: string;
  description: string;
  status: StatusTone;
  quality: 'High' | 'Review' | 'Watch';
  size: string;
  sources: number;
  coverage: string;
  updatedAt: string;
  notes: string[];
  fileTypes: string[];
}

export interface AssistantBlueprint {
  name: string;
  codename: string;
  role: string;
  summary: string;
  specialization: string[];
  behaviors: string[];
  boundaries: string[];
  dataAttachments: string[];
  runtimeMode: string;
  previewTranscript: Array<{ speaker: string; content: string }>;
}

export interface CapabilityCategory {
  id: string;
  label: string;
  summary: string;
}

export interface Capability {
  id: string;
  name: string;
  category: string;
  summary: string;
  permission: 'Off' | 'Restricted' | 'Review' | 'Full';
  risk: 'Low' | 'Moderate' | 'Elevated';
  scope: string;
  note: string;
}

export interface Metric {
  label: string;
  value: string;
  tone?: StatusTone;
}

export interface TrainingJob {
  id: string;
  name: string;
  baseModel: string;
  dataset: string;
  recipe: string;
  status: RunStatus;
  progress: number;
  startedAt: string;
  duration: string;
  objective: string;
  notes: string[];
  metrics: Metric[];
}

export interface EvaluationRun {
  id: string;
  name: string;
  scenario: string;
  status: RunStatus;
  score: number;
  drift: string;
  checks: Metric[];
  trace: string[];
  updatedAt: string;
}

export interface PackageBuild {
  id: string;
  name: string;
  target: string;
  mode: string;
  output: string;
  status: RunStatus;
  version: string;
  size: string;
  createdAt: string;
  signature: string;
  notes: string[];
}

export interface RuntimeAssistant {
  id: string;
  name: string;
  version: string;
  status: StatusTone;
  mode: string;
  packageName: string;
  launchedAt: string;
  memory: string;
  summary: string;
}

export interface ActivityLog {
  id: string;
  category: string;
  level: 'Info' | 'Warning' | 'Error';
  actor: string;
  summary: string;
  source: string;
  detail: string[];
  timestamp: string;
}

export interface ReleaseNote {
  id: string;
  title: string;
  summary: string;
  detail: string;
}
