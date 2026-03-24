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
import type {
  AssistantRecord,
  BuildStep,
  CapabilityLevel,
  ProjectSourceParse,
  ProjectSourceParserKind,
  WorkspaceSourceRecord,
} from '@/types/mvp';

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

const formatProjectSourceCategory = (category: string) =>
  category === '3d' ? '3D' : category.charAt(0).toUpperCase() + category.slice(1);

const formatProjectSourceParserKind = (parserKind: ProjectSourceParserKind) => {
  switch (parserKind) {
    case 'plain-text':
      return 'Plain text';
    case 'markdown':
      return 'Markdown';
    case 'json':
      return 'JSON';
    case 'csv':
      return 'CSV';
    default:
      return 'None';
  }
};

const getProjectSourceParseBadge = (
  parse: ProjectSourceParse | null,
): { label: string; tone: 'stable' | 'muted' | 'critical' } => {
  if (!parse) {
    return { label: 'Not parsed', tone: 'muted' };
  }

  if (parse.status === 'parsed') {
    return { label: 'Parsed', tone: 'stable' };
  }

  if (parse.status === 'classified-only') {
    return { label: 'Classified only', tone: 'muted' };
  }

  return { label: 'Parse failed', tone: 'critical' };
};

const buildWorkspaceAbsolutePath = (workspacePath: string, relativePath: string | null) => {
  if (!workspacePath || !relativePath) {
    return null;
  }

  const normalizedWorkspacePath = workspacePath.replace(/[\\/]+$/, '');
  const normalizedRelativePath = relativePath.replace(/^[\\/]+/, '');
  return `${normalizedWorkspacePath}/${normalizedRelativePath}`.replace(/\\/g, '/');
};

const getManifestVerificationBadge = (
  manifestExists: boolean | null,
): { label: string; tone: 'stable' | 'muted' | 'critical' } => {
  if (manifestExists === true) {
    return { label: 'Manifest present', tone: 'stable' };
  }

  if (manifestExists === false) {
    return { label: 'Manifest missing', tone: 'critical' };
  }

  return { label: 'Manifest not verified', tone: 'muted' };
};

const formatBrowserSkillHealthStatus = (status: string | null) =>
  status ? status.replace(/_/g, ' ') : 'unknown';

const getBrowserSkillHealthBadge = (
  status: string | null,
): { label: string; tone: 'stable' | 'muted' | 'attention' | 'critical' } => {
  if (status === 'healthy') {
    return { label: 'healthy', tone: 'stable' };
  }

  if (status === 'flaky') {
    return { label: 'flaky', tone: 'attention' };
  }

  if (status === 'degraded' || status === 'broken' || status === 'disabled') {
    return { label: formatBrowserSkillHealthStatus(status), tone: 'critical' };
  }

  return { label: 'unknown', tone: 'muted' };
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
  const registerUploadedProjectSources = useForgeStore((state) => state.registerUploadedProjectSources);
  const parseUploadedProjectSources = useForgeStore((state) => state.parseUploadedProjectSources);
  const promoteParsedProjectSourceToProjectExample = useForgeStore(
    (state) => state.promoteParsedProjectSourceToProjectExample,
  );
  const addProjectExampleToDefaultDataset = useForgeStore((state) => state.addProjectExampleToDefaultDataset);
  const prepareDefaultDatasetExport = useForgeStore((state) => state.prepareDefaultDatasetExport);
  const createTrainingDraftFromDefaultDatasetExport = useForgeStore(
    (state) => state.createTrainingDraftFromDefaultDatasetExport,
  );
  const verifyTrainingDraftManifest = useForgeStore((state) => state.verifyTrainingDraftManifest);
  const createInstalledAssistantPackageFromAssistant = useForgeStore(
    (state) => state.createInstalledAssistantPackageFromAssistant,
  );
  const verifyInstalledAssistantPackageManifest = useForgeStore(
    (state) => state.verifyInstalledAssistantPackageManifest,
  );
  const runBrowserSkillHealthCheck = useForgeStore((state) => state.runBrowserSkillHealthCheck);
  const setBrowserSkillAutoUseEnabled = useForgeStore((state) => state.setBrowserSkillAutoUseEnabled);
  const attachWorkspaceSource = useForgeStore((state) => state.attachWorkspaceSource);
  const detachWorkspaceSource = useForgeStore((state) => state.detachWorkspaceSource);
  const prepareWorkspaceSource = useForgeStore((state) => state.prepareWorkspaceSource);
  const setModelMode = useForgeStore((state) => state.setModelMode);
  const setCapabilityLevel = useForgeStore((state) => state.setCapabilityLevel);
  const setOperatingMode = useForgeStore((state) => state.setOperatingMode);
  const runValidation = useForgeStore((state) => state.runValidation);
  const generateBrowserSkillPatchProposal = useForgeStore((state) => state.generateBrowserSkillPatchProposal);
  const acceptBrowserSkillPatch = useForgeStore((state) => state.acceptBrowserSkillPatch);
  const rejectBrowserSkillPatch = useForgeStore((state) => state.rejectBrowserSkillPatch);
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
  const uploadedProjectSources = assistant.projectData.sources ?? [];
  const projectExamples = assistant.projectData.examples ?? [];
  const defaultProjectDataset =
    assistant.projectData.datasets.find((dataset) => dataset.kind === 'training-example-dataset') ?? null;
  const defaultProjectDatasetExport =
    defaultProjectDataset
      ? assistant.projectData.datasetExports.find(
          (datasetExport) =>
            datasetExport.kind === 'training-prepared-dataset-export' &&
            datasetExport.datasetId === defaultProjectDataset.id,
        ) ?? null
      : null;
  const defaultProjectTrainingDraft =
    defaultProjectDatasetExport
      ? assistant.projectData.trainingDrafts.find(
          (trainingDraft) =>
            trainingDraft.kind === 'prepared-dataset-training-draft' &&
            trainingDraft.sourceDatasetExportId === defaultProjectDatasetExport.id,
        ) ?? null
      : null;
  const defaultInstalledAssistantPackage =
    assistant.projectData.installedPackages.find(
      (installedPackage) =>
        installedPackage.kind === 'local-assistant-package' && installedPackage.assistantId === assistant.id,
    ) ?? null;
  const compiledBrowserSkills = assistant.projectData.browserSkills ?? [];
  const browserSkillPatches = assistant.projectData.browserSkillPatches ?? [];
  const canPrepareDefaultDataset = Boolean(defaultProjectDataset && defaultProjectDataset.itemCount > 0);
  const defaultProjectTrainingDraftAbsoluteManifestPath = defaultProjectTrainingDraft
    ? buildWorkspaceAbsolutePath(workspace.path, defaultProjectTrainingDraft.manifestPath)
    : null;
  const trainingDraftManifestBadge = defaultProjectTrainingDraft
    ? getManifestVerificationBadge(defaultProjectTrainingDraft.manifestExists)
    : null;
  const installedAssistantPackageManifestBadge = defaultInstalledAssistantPackage
    ? getManifestVerificationBadge(defaultInstalledAssistantPackage.manifestExists)
    : null;
  const defaultInstalledAssistantPackageAbsoluteManifestPath = defaultInstalledAssistantPackage
    ? buildWorkspaceAbsolutePath(workspace.path, defaultInstalledAssistantPackage.manifestPath)
    : null;
  const installedAssistantPackageSummary = defaultInstalledAssistantPackage?.summary ?? {
    uploadedSourceCount: assistant.projectData.sources.length,
    projectExampleCount: assistant.projectData.examples.length,
    datasetCount: assistant.projectData.datasets.length,
    trainingDraftCount: assistant.projectData.trainingDrafts.length,
    hasDefaultTrainingDraft: Boolean(defaultProjectTrainingDraft),
  };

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

  const uploadProjectSources = async () => {
    try {
      const imported = await workspaceEnvironment.importFiles(workspace);
      const fileSources = imported.filter((source) => source.kind === 'file');
      if (!fileSources.length) return;
      importWorkspaceSources(fileSources);
      await registerUploadedProjectSources(assistant.id, fileSources);
      addToast({
        title: 'Project sources uploaded',
        message: `${fileSources.length} raw project source${fileSources.length > 1 ? 's' : ''} added.`,
        tone: 'stable',
      });
    } catch {
      addToast({ title: 'Upload failed', message: 'Could not upload project sources.', tone: 'critical' });
    }
  };

  const parseProjectSources = async () => {
    try {
      await parseUploadedProjectSources(assistant.id);
      addToast({
        title: 'Source summaries refreshed',
        message: 'Uploaded project sources were classified and summarized where supported.',
        tone: 'stable',
      });
    } catch {
      addToast({ title: 'Parsing failed', message: 'Could not refresh uploaded source summaries.', tone: 'critical' });
    }
  };

  const prepareDataset = async () => {
    try {
      await prepareDefaultDatasetExport(assistant.id);
      addToast({
        title: 'Dataset prepared',
        message: 'Curated dataset records were prepared for future training or generation use.',
        tone: 'stable',
      });
    } catch {
      addToast({ title: 'Preparation failed', message: 'Could not prepare the default dataset.', tone: 'critical' });
    }
  };

  const createTrainingDraft = async () => {
    try {
      await createTrainingDraftFromDefaultDatasetExport(assistant.id);
      addToast({
        title: 'Training draft created',
        message: 'A future training package manifest was created from the prepared dataset export.',
        tone: 'stable',
      });
    } catch {
      addToast({ title: 'Draft creation failed', message: 'Could not create the training draft.', tone: 'critical' });
    }
  };

  const verifyTrainingDraft = async () => {
    if (!defaultProjectTrainingDraft) {
      return;
    }

    try {
      await verifyTrainingDraftManifest(assistant.id, defaultProjectTrainingDraft.id);
      addToast({
        title: 'Manifest verified',
        message: 'Training draft manifest presence was checked for the current workspace.',
        tone: 'stable',
      });
    } catch {
      addToast({
        title: 'Verification failed',
        message: 'Could not verify the training draft manifest.',
        tone: 'critical',
      });
    }
  };

  const createInstalledPackage = async () => {
    const hadInstalledPackage = Boolean(defaultInstalledAssistantPackage);

    try {
      await createInstalledAssistantPackageFromAssistant(assistant.id);
      addToast({
        title: hadInstalledPackage ? 'Installed package refreshed' : 'Installed package created',
        message: 'A local installed assistant package was written into the current workspace.',
        tone: 'stable',
      });
    } catch {
      addToast({
        title: 'Package creation failed',
        message: 'Could not create the installed assistant package.',
        tone: 'critical',
      });
    }
  };

  const verifyInstalledPackage = async () => {
    if (!defaultInstalledAssistantPackage) {
      return;
    }

    try {
      await verifyInstalledAssistantPackageManifest(assistant.id, defaultInstalledAssistantPackage.id);
      addToast({
        title: 'Package manifest verified',
        message: 'Installed package manifest presence was checked for the current workspace.',
        tone: 'stable',
      });
    } catch {
      addToast({
        title: 'Verification failed',
        message: 'Could not verify the installed package manifest.',
        tone: 'critical',
      });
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

  const runSkillHealthCheck = async (skillId: string, skillName: string) => {
    try {
      const report = await runBrowserSkillHealthCheck(assistant.id, skillId, { checkMode: 'manual' });
      addToast({
        title: report ? 'Skill health updated' : 'Health check skipped',
        message: report
          ? `${skillName} is now ${formatBrowserSkillHealthStatus(report.status)}.`
          : `Could not run a health check for ${skillName}.`,
        tone: report?.status === 'healthy' ? 'stable' : report ? 'attention' : 'critical',
      });
    } catch {
      addToast({
        title: 'Health check failed',
        message: `Could not run a health check for ${skillName}.`,
        tone: 'critical',
      });
    }
  };

  const toggleSkillAutoUse = async (skillId: string, skillName: string, enabled: boolean) => {
    try {
      await setBrowserSkillAutoUseEnabled(assistant.id, skillId, enabled);
      addToast({
        title: enabled ? 'Compiled skill enabled' : 'Compiled skill disabled',
        message: `${skillName} will ${enabled ? 'be eligible for auto-use again' : 'no longer auto-run until re-enabled'}.`,
        tone: 'stable',
      });
    } catch {
      addToast({
        title: 'Update failed',
        message: `Could not update auto-use for ${skillName}.`,
        tone: 'critical',
      });
    }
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
              <div>
                <div className="text-[0.82rem] font-medium">Uploaded project sources</div>
                <div className="mt-0.5 text-[0.76rem] text-[var(--text-muted)]">
                  {uploadedProjectSources.length} raw source{uploadedProjectSources.length !== 1 ? 's' : ''} stored for future parsing, curation, training, or generation
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  iconLeft={<FilePlus2 className="h-3.5 w-3.5" />}
                  onClick={() => void uploadProjectSources()}
                >
                  Upload files
                </Button>
                <Button size="sm" variant="ghost" disabled={!uploadedProjectSources.length} onClick={() => void parseProjectSources()}>
                  Parse sources
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              {uploadedProjectSources.length ? (
                uploadedProjectSources.map((source) => {
                  const parseBadge = getProjectSourceParseBadge(source.parse);
                  const sourceProjectExample =
                    projectExamples.find((example) => example.sourceId === source.id) ?? null;
                  const sourceDatasetItem = sourceProjectExample
                    ? defaultProjectDataset?.items.find((item) => item.sourceExampleId === sourceProjectExample.id) ?? null
                    : null;
                  const canPromoteSource = source.parse?.status === 'parsed' && !sourceProjectExample;
                  const showPromotionHelp = source.parse?.status === 'classified-only' || source.parse?.status === 'failed';
                  return (
                    <div
                      key={source.id}
                      className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] px-3 py-2.5 hover:bg-[rgba(255,255,255,0.02)]"
                    >
                      <div className="min-w-0 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="text-[0.84rem] font-medium truncate">{source.originalFilename}</span>
                          <Badge tone="muted">{formatProjectSourceCategory(source.contentCategory)}</Badge>
                          <Badge tone={parseBadge.tone}>{parseBadge.label}</Badge>
                          {source.parse && source.parse.parserKind !== 'none' ? (
                            <Badge tone="muted">{formatProjectSourceParserKind(source.parse.parserKind)}</Badge>
                          ) : null}
                        </div>
                        <div className="mt-1 text-[0.72rem] text-[var(--text-muted)] truncate">
                          Imported {formatRelativeTime(source.importedAt)} - {formatBytes(source.byteSize)} - {source.relativePath}
                        </div>
                        {source.parse ? (
                          <div className="mt-1 text-[0.72rem] leading-relaxed text-[var(--text-muted)]">
                            {source.parse.summary}
                            {source.parse.textPreview ? ` Preview: ${source.parse.textPreview}` : ''}
                          </div>
                        ) : null}
                        {showPromotionHelp ? (
                          <div className="mt-1 text-[0.72rem] text-[var(--text-muted)]">
                            Only parsed text-like sources can be saved as project examples.
                          </div>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                        {sourceProjectExample ? (
                          <>
                            <Badge tone="stable">Saved to project examples</Badge>
                            {sourceDatasetItem ? (
                              <Badge tone="stable">Added to dataset</Badge>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => addProjectExampleToDefaultDataset(assistant.id, sourceProjectExample.id)}
                              >
                                Add to dataset
                              </Button>
                            )}
                          </>
                        ) : canPromoteSource ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => promoteParsedProjectSourceToProjectExample(assistant.id, source.id)}
                          >
                            Save as project example
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] py-10 text-center text-[var(--text-muted)]">
                  <FilePlus2 className="mb-3 h-6 w-6 opacity-40" />
                  <div className="text-[0.82rem] font-medium text-[var(--text-secondary)]">No uploaded project sources</div>
                  <div className="mt-1 max-w-[320px] text-[0.76rem] leading-relaxed opacity-80">
                    Upload raw files into the workspace for later parsing, curation, dataset building, training, or generation.
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-5">
            {(canPrepareDefaultDataset || defaultProjectDatasetExport || defaultProjectTrainingDraft) ? (
              <div className="mb-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[0.76rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    Training draft
                  </span>
                  {defaultProjectDatasetExport ? <Badge tone="stable">Prepared dataset</Badge> : null}
                  {defaultProjectTrainingDraft ? <Badge tone="stable">Training draft ready</Badge> : null}
                  {defaultProjectTrainingDraft && trainingDraftManifestBadge ? (
                    <Badge tone={trainingDraftManifestBadge.tone}>{trainingDraftManifestBadge.label}</Badge>
                  ) : null}
                </div>
                <div className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
                  Training draft ready means draft metadata exists. Manifest presence is verified separately. This is package creation only, not training.
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[0.72rem] text-[var(--text-muted)]">
                  <span>Dataset items: {defaultProjectDataset?.itemCount ?? 0}</span>
                  {defaultProjectDatasetExport ? (
                    <>
                      <span>Records: {defaultProjectDatasetExport.recordCount}</span>
                      <span>
                        Normalized text: {defaultProjectDatasetExport.textReadyRecordCount} of {defaultProjectDatasetExport.recordCount}
                      </span>
                    </>
                  ) : null}
                  {defaultProjectTrainingDraft ? (
                    <>
                      <span>Draft records: {defaultProjectTrainingDraft.recordCount}</span>
                      <span>Text-ready: {defaultProjectTrainingDraft.textReadyRecordCount}</span>
                      <span>Updated {formatRelativeTime(defaultProjectTrainingDraft.updatedAt)}</span>
                      {defaultProjectTrainingDraft.manifestVerifiedAt ? (
                        <span>Verified {formatRelativeTime(defaultProjectTrainingDraft.manifestVerifiedAt)}</span>
                      ) : null}
                    </>
                  ) : null}
                </div>
                {defaultProjectTrainingDraft ? (
                  <div className="mt-2 truncate text-[0.72rem] text-[var(--text-muted)]">
                    Workspace root: {workspace.path}
                  </div>
                ) : null}
                {defaultProjectDatasetExport ? (
                  <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                    Export file: {defaultProjectDatasetExport.exportedPath}
                  </div>
                ) : null}
                {defaultProjectTrainingDraft ? (
                  <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                    Manifest: {defaultProjectTrainingDraft.manifestPath}
                  </div>
                ) : null}
                {defaultProjectTrainingDraftAbsoluteManifestPath ? (
                  <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                    Absolute manifest: {defaultProjectTrainingDraftAbsoluteManifestPath}
                  </div>
                ) : null}
                {!defaultProjectDatasetExport && canPrepareDefaultDataset ? (
                  <div className="mt-3">
                    <Button size="sm" variant="ghost" onClick={() => void prepareDataset()}>
                      Prepare dataset
                    </Button>
                  </div>
                ) : null}
                {defaultProjectDatasetExport && !defaultProjectTrainingDraft ? (
                  <div className="mt-3">
                    <Button size="sm" variant="ghost" onClick={() => void createTrainingDraft()}>
                      Create training draft
                    </Button>
                  </div>
                ) : null}
                {defaultProjectTrainingDraft ? (
                  <div className="mt-3">
                    <Button size="sm" variant="ghost" onClick={() => void verifyTrainingDraft()}>
                      Verify manifest
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mb-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.76rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Installed assistant package
                </span>
                {defaultInstalledAssistantPackage ? (
                  <Badge tone="stable">Installed package ready</Badge>
                ) : (
                  <Badge tone="muted">Not created yet</Badge>
                )}
                {defaultInstalledAssistantPackage && installedAssistantPackageManifestBadge ? (
                  <Badge tone={installedAssistantPackageManifestBadge.tone}>
                    {installedAssistantPackageManifestBadge.label}
                  </Badge>
                ) : null}
              </div>
              <div className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
                Installed package ready means local package metadata exists. Manifest presence is verified separately. This is a local installed package artifact, not training or a provider export.
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[0.72rem] text-[var(--text-muted)]">
                <span>Uploaded sources: {installedAssistantPackageSummary.uploadedSourceCount}</span>
                <span>Project examples: {installedAssistantPackageSummary.projectExampleCount}</span>
                <span>Datasets: {installedAssistantPackageSummary.datasetCount}</span>
                <span>Training drafts: {installedAssistantPackageSummary.trainingDraftCount}</span>
                <span>Default training draft: {installedAssistantPackageSummary.hasDefaultTrainingDraft ? 'Linked' : 'None'}</span>
                {defaultInstalledAssistantPackage ? (
                  <>
                    <span>Updated {formatRelativeTime(defaultInstalledAssistantPackage.updatedAt)}</span>
                    {defaultInstalledAssistantPackage.manifestVerifiedAt ? (
                      <span>Verified {formatRelativeTime(defaultInstalledAssistantPackage.manifestVerifiedAt)}</span>
                    ) : null}
                  </>
                ) : null}
              </div>
              <div className="mt-2 truncate text-[0.72rem] text-[var(--text-muted)]">
                Workspace root: {workspace.path}
              </div>
              {defaultInstalledAssistantPackage ? (
                <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                  Package path: {defaultInstalledAssistantPackage.packagePath}
                </div>
              ) : null}
              {defaultInstalledAssistantPackage ? (
                <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                  Manifest: {defaultInstalledAssistantPackage.manifestPath}
                </div>
              ) : null}
              {defaultInstalledAssistantPackageAbsoluteManifestPath ? (
                <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                  Absolute manifest: {defaultInstalledAssistantPackageAbsoluteManifestPath}
                </div>
              ) : null}
              {defaultInstalledAssistantPackage ? (
                <div className="mt-1 truncate text-[0.72rem] text-[var(--text-muted)]">
                  Snapshot: {defaultInstalledAssistantPackage.snapshotPath}
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" onClick={() => void createInstalledPackage()}>
                  Create installed package
                </Button>
                {defaultInstalledAssistantPackage ? (
                  <Button size="sm" variant="ghost" onClick={() => void verifyInstalledPackage()}>
                    Verify package manifest
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="mb-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.76rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Compiled browser skills
                </span>
                {compiledBrowserSkills.length ? (
                  <Badge tone="stable">{compiledBrowserSkills.length} ready artifact{compiledBrowserSkills.length === 1 ? '' : 's'}</Badge>
                ) : (
                  <Badge tone="muted">None compiled yet</Badge>
                )}
              </div>
              <div className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
                Explicitly promoted, verifier-backed browser runs become assistant-scoped skill artifacts under the current workspace.
              </div>
              <div className="mt-3 space-y-2">
                {compiledBrowserSkills.length ? (
                  compiledBrowserSkills.map((skill) => (
                    <div
                      key={skill.id}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2 text-[0.72rem]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{skill.name}</span>
                        <Badge tone={skill.status === 'ready' ? 'stable' : skill.status === 'failed_validation' ? 'critical' : 'muted'}>
                          {skill.status.replace(/_/g, ' ')}
                        </Badge>
                        <Badge tone="muted">{skill.skillKind.replace(/_/g, ' ')}</Badge>
                        {skill.familyKind && (
                          <Badge tone="muted">{skill.familyKind.replace(/_/g, ' ')}</Badge>
                        )}
                        <Badge tone={getBrowserSkillHealthBadge(skill.health?.effectiveStatus ?? null).tone}>
                          {getBrowserSkillHealthBadge(skill.health?.effectiveStatus ?? null).label}
                        </Badge>
                      </div>
                      <div className="mt-1 text-[var(--text-muted)]">{skill.description}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[var(--text-muted)]">
                        <span>Source run: {skill.sourceRunIds[0] ?? 'unknown'}</span>
                        <span>Domain: {(skill.supportedDomains[0] ?? 'any').toString()}</span>
                        <span>Effects: {skill.effectSummary.join(', ') || 'ReadOnly'}</span>
                        {skill.health?.lastCheckedAt ? (
                          <span>Last checked {formatRelativeTime(skill.health.lastCheckedAt)}</span>
                        ) : (
                          <span>Last checked never</span>
                        )}
                        <span>
                          Pass rate:{' '}
                          {skill.health?.trialCount
                            ? `${skill.health.passCount}/${skill.health.trialCount} (${Math.round((skill.health.passRate ?? 0) * 100)}%)`
                            : 'not checked'}
                        </span>
                        {skill.health?.dominantFailureCategory ? (
                          <span>Dominant failure: {skill.health.dominantFailureCategory.replace(/_/g, ' ')}</span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[var(--text-muted)]">
                        Parameters:{' '}
                        {skill.parameterSchema.length
                          ? skill.parameterSchema.map((parameter) => parameter.name).join(', ')
                          : 'None'}
                      </div>
                      <div className="mt-1 text-[var(--text-muted)]">
                        Contract: {skill.contract.requiredPreconditions.length} preconditions,{' '}
                        {skill.contract.expectedPostconditions.length} postconditions,{' '}
                        {skill.contract.approvalRequirements.length} approval requirement
                        {skill.contract.approvalRequirements.length === 1 ? '' : 's'}
                      </div>
                      <div className="mt-1 text-[var(--text-muted)]">
                        Manifest: {skill.artifactPaths.manifestPath}
                      </div>
                      <div className="mt-1 text-[var(--text-muted)]">
                        Template: {skill.artifactPaths.templatePath}
                      </div>
                      <div className="mt-1 text-[var(--text-muted)]">
                        Contract file: {skill.artifactPaths.contractPath}
                      </div>
                      {skill.health?.latestHealthReportPath ? (
                        <div className="mt-1 text-[var(--text-muted)]">
                          Latest health report: {skill.health.latestHealthReportPath}
                        </div>
                      ) : null}
                      {skill.health?.healthReasonSummary ? (
                        <div className="mt-1 text-[var(--text-muted)]">{skill.health.healthReasonSummary}</div>
                      ) : null}
                      {(() => {
                        const skillPatches = browserSkillPatches.filter((p) => p.skillId === skill.id && p.status === 'ready_for_review');
                        if (skillPatches.length === 0) return null;
                        return (
                          <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
                            <div className="text-[0.76rem] font-medium text-[var(--text-primary)]">Pending drift repair proposals</div>
                            {skillPatches.map((patch) => (
                              <div key={patch.id} className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[rgba(255,255,255,0.02)] p-3">
                                <div className="text-[0.72rem] text-[var(--text-secondary)] mb-2">Proposal generated to repair drifted selectors or anchors.</div>
                                <div className="space-y-1">
                                  {patch.proposedChanges.map((change, i) => (
                                    <div key={i} className="text-[0.7rem] font-mono text-[var(--text-muted)] truncate">
                                      <span className="text-[var(--text-primary)]">{change.kind}</span>: {change.path} &rarr; {change.afterValue}
                                    </div>
                                  ))}
                                </div>
                                <div className="mt-3 flex gap-2">
                                   <Button size="sm" variant="secondary" onClick={() => void acceptBrowserSkillPatch(assistant.id, skill.id, patch.id)}>Accept patch</Button>
                                   <Button size="sm" variant="ghost" onClick={() => void rejectBrowserSkillPatch(assistant.id, skill.id, patch.id)}>Reject</Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" variant="ghost" onClick={() => void runSkillHealthCheck(skill.id, skill.name)}>
                          Run health check
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void toggleSkillAutoUse(
                              skill.id,
                              skill.name,
                              !(skill.health?.autoUseEnabled ?? true),
                            )
                          }
                        >
                          {skill.health?.autoUseEnabled === false ? 'Re-enable auto-use' : 'Disable auto-use'}
                        </Button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] px-3 py-4 text-center text-[var(--text-muted)]">
                    Compile a successful verified browser run from Run to create the first reusable browser skill artifact.
                  </div>
                )}
              </div>
            </div>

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
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-4 py-4 mb-2">
            <div className="mb-4">
              <div className="text-[0.88rem] font-semibold">Operating mode</div>
              <div className="mt-0.5 max-w-sm text-[0.78rem] leading-relaxed text-[var(--text-muted)]">Control how ForgeLLM executes actions underneath your allowed capability boundaries.</div>
            </div>
            <SegmentedControl
              options={[
                { label: 'Guarded (Ask first)', value: 'guarded' },
                { label: 'Full-control', value: 'full-control' },
              ]}
              value={draft.operatingMode ?? 'guarded'}
              onChange={(value) => setOperatingMode(assistant.id, value as 'guarded' | 'full-control')}
            />
          </div>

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
