import type { ReactNode } from 'react';

import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  Circle,
  Cpu,
  FilePlus2,
  FolderPlus,
  LibraryBig,
  Play,
  Rocket,
  RotateCcw,
  Shield,
  TriangleAlert,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { workspaceEnvironment } from '@/app/environment/workspace';
import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import { capabilityCategories } from '@/data/mock-data';
import {
  buildStepLabel,
  buildSteps,
  capabilityLevelTone,
  getActiveVersion,
  getAssistantDisplayName,
  getAssistantStatus,
  getDraftChangeSummary,
  getNextVersionLabel,
  hasPendingDraftChanges,
  validationTone,
} from '@/lib/mvp';
import { formatRelativeTime } from '@/lib/utils';
import type { AssistantRecord, BuildStep, CapabilityLevel, WorkspaceSourceRecord } from '@/types/mvp';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, Textarea } from '@/components/ui/input';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SegmentedControl } from '@/components/ui/segmented-control';

const modelModes = ['Balanced knowledge build', 'Fast domain assistant', 'Review and grounding mode'];
const advancedModes = ['No advanced tuning selected', 'Optional behavior refinement enabled', 'Future tuning lane reserved'];
const capabilityOptions = [
  { label: 'Off', value: 'Off' },
  { label: 'Ask first', value: 'Ask first' },
  { label: 'Review', value: 'Review' },
  { label: 'Enabled', value: 'Enabled' },
];

const stepIcons = {
  identity: Bot,
  knowledge: LibraryBig,
  model: Cpu,
  capabilities: Shield,
  validate: CheckCircle2,
  activate: Rocket,
} satisfies Record<BuildStep, typeof Bot>;

const field = (label: string, node: ReactNode, hint?: string) => (
  <label className="block space-y-1.5">
    <div className="text-[0.8rem] font-medium text-[var(--text-secondary)]">{label}</div>
    {hint ? <div className="text-[0.74rem] text-[var(--text-muted)]">{hint}</div> : null}
    {node}
  </label>
);

const formatBytes = (bytes: number | null) => {
  if (bytes === null || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unitIndex]}`;
};

const done = (assistant: AssistantRecord, step: BuildStep) => {
  const draft = assistant.draft.configuration;
  if (step === 'identity') return Boolean(draft.name && draft.purpose && draft.domain);
  if (step === 'knowledge') return draft.knowledge.length > 0;
  if (step === 'model') return Boolean(draft.modelMode);
  if (step === 'capabilities') return draft.capabilities.some((c) => c.level !== 'Off');
  if (step === 'validate') return Boolean(assistant.draft.validation.lastRunAt && assistant.draft.validation.readiness === 'Ready');
  return Boolean(getActiveVersion(assistant) && !hasPendingDraftChanges(assistant));
};

export const BuildPage = () => {
  const navigate = useNavigate();
  const openModal = useUIStore((state) => state.openModal);
  const addToast = useUIStore((state) => state.addToast);
  const workspace = useForgeStore((state) => state.workspace);
  const assistants = useForgeStore((state) => state.assistants);
  const sources = useForgeStore((state) => state.sources);
  const setBuildStep = useForgeStore((state) => state.setBuildStep);
  const updateAssistantIdentity = useForgeStore((state) => state.updateAssistantIdentity);
  const importWorkspaceSources = useForgeStore((state) => state.importWorkspaceSources);
  const attachWorkspaceSource = useForgeStore((state) => state.attachWorkspaceSource);
  const detachWorkspaceSource = useForgeStore((state) => state.detachWorkspaceSource);
  const prepareWorkspaceSource = useForgeStore((state) => state.prepareWorkspaceSource);
  const setModelMode = useForgeStore((state) => state.setModelMode);
  const setCapabilityLevel = useForgeStore((state) => state.setCapabilityLevel);
  const runValidation = useForgeStore((state) => state.runValidation);
  const assistant = useSelectedAssistant();

  if (!assistant) {
    return (
      <div>
        <ScreenHeader title="Build" />
        <EmptyState
          icon={Bot}
          title="No assistant selected"
          description="Create or select an assistant to begin building."
          action={<Button variant="primary" onClick={() => openModal('create-assistant')}>Create assistant</Button>}
        />
      </div>
    );
  }

  const draft = assistant.draft.configuration;
  const activeVersion = getActiveVersion(assistant);
  const status = getAssistantStatus(assistant);
  const pendingChanges = hasPendingDraftChanges(assistant);
  const changeSummary = getDraftChangeSummary(assistant);
  const nextVersionLabel = getNextVersionLabel(assistant);
  const stepIndex = buildSteps.findIndex((step) => step.id === assistant.draft.buildStep);
  const prev = stepIndex > 0 ? buildSteps[stepIndex - 1] : null;
  const next = stepIndex < buildSteps.length - 1 ? buildSteps[stepIndex + 1] : null;
  const attachedSourceIds = new Set(draft.knowledge.map((s) => s.sourceId));

  const importSources = async (mode: 'files' | 'folder') => {
    try {
      const imported = mode === 'files' ? await workspaceEnvironment.importFiles(workspace) : await workspaceEnvironment.importFolder(workspace);
      if (!imported.length) return;
      importWorkspaceSources(imported);
      addToast({
        title: mode === 'files' ? 'Files imported' : 'Folder imported',
        message: `${imported.length} source${imported.length > 1 ? 's' : ''} added.`,
        tone: 'stable',
      });
    } catch {
      addToast({ title: 'Import failed', message: 'Could not import sources.', tone: 'critical' });
    }
  };

  const validateDraft = () => {
    const readiness = runValidation(assistant.id);
    addToast({
      title: readiness === 'Ready' ? 'Validation passed' : 'Needs attention',
      message: readiness === 'Ready' ? 'Ready for activation.' : 'Resolve remaining checks first.',
      tone: readiness === 'Ready' ? 'stable' : 'attention',
    });
  };

  const renderStepContent = () => {
    if (assistant.draft.buildStep === 'identity') {
      return (
        <div className="space-y-5 max-w-2xl">
          {field('Name', <Input value={draft.name} onChange={(e) => updateAssistantIdentity(assistant.id, { name: e.target.value })} />)}
          {field('Purpose', <Textarea value={draft.purpose} onChange={(e) => updateAssistantIdentity(assistant.id, { purpose: e.target.value })} />, 'What work should this assistant help with?')}
          <div className="grid gap-4 sm:grid-cols-2">
            {field('Domain', <Input value={draft.domain} onChange={(e) => updateAssistantIdentity(assistant.id, { domain: e.target.value })} />)}
            {field('Behavior', <Input value={draft.tone} onChange={(e) => updateAssistantIdentity(assistant.id, { tone: e.target.value })} />)}
          </div>
          {field('Mission', <Textarea value={draft.mission} onChange={(e) => updateAssistantIdentity(assistant.id, { mission: e.target.value })} />, 'Internal brief for the build.')}
        </div>
      );
    }

    if (assistant.draft.buildStep === 'knowledge') {
      return (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[0.82rem] font-medium">Attached knowledge</div>
              <div className="mt-0.5 text-[0.76rem] text-[var(--text-muted)]">{draft.knowledge.length} source{draft.knowledge.length !== 1 ? 's' : ''}</div>
            </div>
          </div>

          {draft.knowledge.length > 0 && (
            <div className="space-y-2">
              {draft.knowledge.map((source) => {
                const wsSource = sources.find((s) => s.id === source.sourceId);
                const livePrepStatus = wsSource?.prepStatus || 'Pending';
                return (
                  <div key={source.id} className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-3">
                    <div className="min-w-0">
                      <div className="text-[0.84rem] font-medium truncate">{source.name}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[0.74rem] text-[var(--text-muted)]">{source.type}</span>
                        {source.status !== 'Ready' && <Badge tone="attention">{source.status}</Badge>}
                        <Badge tone={livePrepStatus === 'Prepared' ? 'stable' : livePrepStatus === 'Pending' ? 'muted' : 'critical'}>
                          {livePrepStatus}
                        </Badge>
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => detachWorkspaceSource(assistant.id, source.sourceId)}>Detach</Button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="border-t border-[var(--border-subtle)] pt-5">
            <div className="flex items-center justify-between mb-4">
              <div className="text-[0.82rem] font-medium">Workspace library</div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" iconLeft={<FilePlus2 className="h-3.5 w-3.5" />} onClick={() => void importSources('files')}>Files</Button>
                <Button size="sm" variant="secondary" iconLeft={<FolderPlus className="h-3.5 w-3.5" />} onClick={() => void importSources('folder')}>Folder</Button>
              </div>
            </div>
            <div className="space-y-1">
              {sources.length ? sources.map((source) => {
                const attached = attachedSourceIds.has(source.id);
                return (
                  <div key={source.id} className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] px-3 py-2.5 hover:bg-[rgba(255,255,255,0.02)]">
                    <div className="min-w-0 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="text-[0.84rem] font-medium truncate">{source.displayName}</span>
                        {source.status !== 'Ready' && <Badge tone="attention">{source.status}</Badge>}
                        <Badge tone={source.prepStatus === 'Prepared' ? 'stable' : source.prepStatus === 'Pending' ? 'muted' : 'critical'}>
                          {source.prepStatus || 'Pending'}
                        </Badge>
                      </div>
                      <div className="mt-1 text-[0.72rem] text-[var(--text-muted)] truncate">
                        {source.kind} · {source.itemCount} items · {formatBytes(source.sizeBytes)}
                        {source.errorReason ? ` · ${source.errorReason}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {source.prepStatus === 'Prepared' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openModal('inspect-source', { sourceId: source.id })}
                        >
                          Inspect
                        </Button>
                      )}
                      {source.prepStatus !== 'Prepared' && source.prepStatus !== 'Unsupported' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void prepareWorkspaceSource(source.id)}
                        >
                          Prepare
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={attached ? 'ghost' : 'secondary'}
                        onClick={() =>
                          attached ? detachWorkspaceSource(assistant.id, source.id) : attachWorkspaceSource(assistant.id, source.id)
                        }
                      >
                        {attached ? 'Detach' : 'Attach'}
                      </Button>
                    </div>
                  </div>
                );
              }) : (
                <div className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] py-12 text-center text-[var(--text-muted)]">
                  <LibraryBig className="mb-3 h-6 w-6 opacity-40" />
                  <div className="text-[0.82rem] font-medium text-[var(--text-secondary)]">No sources in library</div>
                  <div className="mt-1 max-w-[240px] text-[0.76rem] leading-relaxed opacity-80">
                    Import files or folders to make them available to your assistants.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (assistant.draft.buildStep === 'model') {
      return (
        <div className="space-y-8 max-w-xl">
          <div>
            <div className="text-[0.82rem] font-medium mb-3">Build mode</div>
            <div className="space-y-1">
              {modelModes.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`w-full rounded-[var(--radius-md)] px-4 py-3 text-left text-[0.84rem] font-medium transition ${
                    draft.modelMode === mode
                      ? 'bg-[rgba(255,255,255,0.06)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[rgba(255,255,255,0.03)]'
                  }`}
                  onClick={() => setModelMode(assistant.id, mode)}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-[0.82rem] font-medium mb-3">Advanced</div>
            <div className="space-y-1">
              {advancedModes.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`w-full rounded-[var(--radius-md)] px-4 py-3 text-left text-[0.84rem] font-medium transition ${
                    draft.advancedMode === mode
                      ? 'bg-[rgba(255,255,255,0.06)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[rgba(255,255,255,0.03)]'
                  }`}
                  onClick={() => setModelMode(assistant.id, draft.modelMode, mode)}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (assistant.draft.buildStep === 'capabilities') {
      return (
        <div className="space-y-8">
          {capabilityCategories.map((category) => (
            <div key={category.id}>
              <div className="mb-3">
                <div className="text-[0.88rem] font-semibold">{category.label}</div>
                <div className="mt-0.5 text-[0.78rem] text-[var(--text-muted)]">{category.summary}</div>
              </div>
              <div className="space-y-2">
                {draft.capabilities.filter((c) => c.group === category.id).map((capability) => (
                  <div key={capability.id} className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[0.84rem] font-medium">{capability.name}</span>
                        <Badge tone={capabilityLevelTone(capability.level)}>{capability.level}</Badge>
                      </div>
                      <div className="mt-0.5 text-[0.76rem] text-[var(--text-muted)]">{capability.summary}</div>
                    </div>
                    <SegmentedControl
                      options={capabilityOptions}
                      value={capability.level}
                      onChange={(value) => setCapabilityLevel(assistant.id, capability.id, value as CapabilityLevel)}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (assistant.draft.buildStep === 'validate') {
      return (
        <div className="max-w-2xl space-y-5">
          <div className="flex items-center justify-between">
            <Badge tone={validationTone(assistant.draft.validation.readiness)}>
              {assistant.draft.validation.readiness}
            </Badge>
            <Button variant="primary" size="sm" onClick={validateDraft}>Run validation</Button>
          </div>
          <div className="space-y-2">
            {assistant.draft.validation.checks.map((check) => (
              <div key={check.id} className="flex items-start gap-3 rounded-[var(--radius-md)] px-3 py-2.5">
                {check.status === 'pass' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-success)]" />
                ) : check.status === 'warn' ? (
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-warn)]" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                )}
                <div>
                  <div className="text-[0.84rem] font-medium">{check.label}</div>
                  <div className="mt-0.5 text-[0.76rem] text-[var(--text-muted)]">{check.detail}</div>
                </div>
              </div>
            ))}
          </div>
          {assistant.draft.validation.lastRunAt && (
            <div className="text-[0.74rem] text-[var(--text-muted)]">
              Last run {formatRelativeTime(assistant.draft.validation.lastRunAt)}
            </div>
          )}
        </div>
      );
    }

    // activate step
    return (
      <div className="max-w-2xl space-y-5">
        <div className="space-y-3">
          <div className="flex items-center gap-4 text-[0.84rem]">
            <span className="text-[var(--text-muted)]">Current</span>
            <span className="font-medium">{activeVersion?.label ?? 'None'}</span>
            <span className="text-[var(--text-muted)]">→</span>
            <span className="font-medium">{nextVersionLabel}</span>
          </div>
          <div className="text-[0.82rem] text-[var(--text-secondary)]">
            {pendingChanges ? changeSummary.label : 'Draft matches the live version.'}
          </div>
        </div>

        {assistant.versions.length > 0 && (
          <div className="space-y-1 border-t border-[var(--border-subtle)] pt-5">
            <div className="text-[0.78rem] font-medium text-[var(--text-muted)] mb-2">Version history</div>
            {assistant.versions.map((version) => (
              <div key={version.id} className="flex items-center justify-between gap-4 px-3 py-2">
                <div>
                  <span className="text-[0.84rem] font-medium">{version.label}</span>
                  <span className="ml-2 text-[0.76rem] text-[var(--text-muted)]">{version.summary}</span>
                </div>
                <Badge tone={version.state === 'Active' ? 'stable' : 'muted'}>{version.state}</Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <ScreenHeader
        title="Build"
        actions={
          <div className="flex items-center gap-2">
            {activeVersion && (
              <Button iconLeft={<Play className="h-3.5 w-3.5" />} variant="ghost" size="sm" onClick={() => navigate('/run')}>
                Run
              </Button>
            )}
            {pendingChanges && activeVersion && (
              <Button iconLeft={<RotateCcw className="h-3.5 w-3.5" />} variant="ghost" size="sm" onClick={() => openModal('confirm-reset-draft')}>
                Reset draft
              </Button>
            )}
            {assistant.draft.buildStep === 'validate' && (
              <Button variant="primary" size="sm" onClick={validateDraft}>Validate</Button>
            )}
            {assistant.draft.buildStep === 'activate' && (!activeVersion || pendingChanges) && (
              <Button variant="primary" size="sm" onClick={() => openModal('confirm-activate')}>
                {activeVersion ? 'Activate new version' : 'Activate'}
              </Button>
            )}
          </div>
        }
      />

      {/* 2-column: step nav + content */}
      <div className="flex gap-8">
        {/* Step nav */}
        <div className="w-44 shrink-0 space-y-0.5 pt-1">
          {buildSteps.map((step, index) => {
            const active = assistant.draft.buildStep === step.id;
            const completed = done(assistant, step.id);
            return (
              <button
                key={step.id}
                type="button"
                className={`flex w-full items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-left text-[0.82rem] transition ${
                  active
                    ? 'bg-[rgba(255,255,255,0.05)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
                onClick={() => setBuildStep(assistant.id, step.id)}
              >
                <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${completed ? 'bg-[var(--accent-success)]' : active ? 'bg-[var(--text-primary)]' : 'bg-[var(--border-medium)]'}`} />
                <span>{step.label}</span>
              </button>
            );
          })}
        </div>

        {/* Step content */}
        <div className="flex-1 min-w-0">
          {renderStepContent()}

          {/* Navigation */}
          <div className="mt-10 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
            <Button
              iconLeft={<ArrowLeft className="h-3.5 w-3.5" />}
              disabled={!prev}
              variant="ghost"
              size="sm"
              onClick={() => prev && setBuildStep(assistant.id, prev.id)}
            >
              Back
            </Button>
            {next ? (
              <Button
                iconRight={<ArrowRight className="h-3.5 w-3.5" />}
                variant="primary"
                size="sm"
                onClick={() => setBuildStep(assistant.id, next.id)}
              >
                Continue to {next.label}
              </Button>
            ) : activeVersion && !pendingChanges ? (
              <Button
                iconRight={<ArrowRight className="h-3.5 w-3.5" />}
                variant="primary"
                size="sm"
                onClick={() => navigate('/run')}
              >
                Open Run
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => openModal('confirm-activate')}
              >
                {activeVersion ? 'Activate new version' : 'Activate'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
