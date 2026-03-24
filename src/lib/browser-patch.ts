import {
  BrowserSkillPackage,
  BrowserSkillHealthReport,
  BrowserSkillPatchProposal,
  BrowserSkillPatchChange,
} from '@/types/mvp';

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const nowIso = () => new Date().toISOString();

export const synthesizeBrowserSkillPatchProposal = (
  skill: BrowserSkillPackage,
  report: BrowserSkillHealthReport,
): BrowserSkillPatchProposal | null => {
  if (report.status === 'healthy' || report.checkRuns.length === 0) {
    return null;
  }

  const proposedChanges: BrowserSkillPatchChange[] = [];

  for (const signal of report.driftSignals) {
    if (signal.kind === 'selector_missing' || signal.kind === 'verifier_contract_mismatch') {
      const targetStepKey = signal.stepKey || 'navigate';
      const stepIndex = skill.template.steps.findIndex((s) => s.stepKey === targetStepKey);
      if (stepIndex >= 0) {
        proposedChanges.push({
          kind: 'selector_update',
          path: `template.steps[${stepIndex}].fixedActionSpec.selector`,
          beforeValue: signal.beforeValue,
          afterValue: signal.afterValue ?? (signal.beforeValue ? `${signal.beforeValue}__repaired` : null),
          confidence: 0.8,
          reason: `Refined selector for step ${targetStepKey} to tolerate layout drift.`,
          evidenceRef: signal.evidenceRef,
          requiresHumanReview: true,
        });
      }
    } else if (signal.kind === 'anchor_mismatch') {
      const targetStepKey = signal.stepKey || 'extract-results';
      const stepIndex = skill.template.steps.findIndex((s) => s.stepKey === targetStepKey);
      if (stepIndex >= 0) {
        proposedChanges.push({
          kind: 'anchor_update',
          path: `template.steps[${stepIndex}].stableAnchors`,
          beforeValue: signal.beforeValue || 'legacy-anchor',
          afterValue: signal.afterValue || 'resolved-anchor',
          confidence: 0.5,
          reason: `Updated visual extraction anchor for ${targetStepKey} to match new structure.`,
          evidenceRef: signal.evidenceRef,
          requiresHumanReview: true,
        });
      }
    }
  }

  if (proposedChanges.length === 0) {
    return null;
  }

  const patchId = createId('browser-skill-patch');
  return {
    id: patchId,
    schemaVersion: 'v1',
    skillId: skill.id,
    sourceSkillVersion: skill.activeVersionId ?? null,
    proposedSkillVersion: patchId,
    workspaceId: report.workspaceId,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    status: 'ready_for_review',
    triggerType: 'drift_report',
    dominantFailureCategory: report.dominantFailureCategory,
    summary: `Automated repair proposal for ${skill.name}`,
    rationale: `Drift signals from recent health checks indicate the page has changed.`,
    proposedChanges,
    sourceEvidenceRefs: report.evidenceRefs,
    sourceHealthReportPath: report.reportPaths.latestPath,
    sourceRunIds: report.checkRuns.map((r) => r.runId).filter((id): id is string => Boolean(id)),
    reviewNotes: [],
    artifactPaths: {
      proposalPath: `.forge/browser-skill-patches/${skill.id}/${patchId}/proposal.json`,
      diffPath: `.forge/browser-skill-patches/${skill.id}/${patchId}/diff.json`,
    },
    provenance: {},
  };
};
