import type {
  BrowserEffectType,
  BrowserRunOutcomeSummary,
  BrowserRunVerifierResult,
  BrowserTaskRun,
  BrowserTaskRunStep,
} from '@/types/mvp';

export const classifyBrowserStepEffect = (step: BrowserTaskRunStep): BrowserEffectType => {
  const kind = step.kind;

  switch (kind) {
    case 'navigate':
    case 'search-query':
    case 'extract-results':
    case 'rank-results':
    case 'select-result':
    case 'open-result':
    case 'inspect-page':
    case 'extract-info':
    case 'compare-options':
    case 'verify-result':
    case 'verify-page':
    case 'capture-structured-output':
    case 'verify-submit':
    case 'verify-file-operation':
      return 'ReadOnly';

    case 'fill-form':
      return 'SessionStateChange';

    case 'prepare-submit':
      if (step.label?.toLowerCase().includes('download')) {
        return 'DownloadFile';
      }
      return 'RemoteWrite';

    case 'prepare-upload':
      return 'UploadFile';

    case 'prepare-side-effect': {
      const actionType = String(step.params?.actionType);
      const effectEvidence = JSON.stringify({
        params: step.params?.actionPayload || {},
        output: (step as any).output || null,
      }).toLowerCase();
      if (actionType === 'browser-type') {
        return 'SessionStateChange';
      }
      if (actionType === 'browser-click') {
        if (
          effectEvidence.includes('add_to_cart') ||
          effectEvidence.includes('buy_now') ||
          effectEvidence.includes('go_to_cart') ||
          effectEvidence.includes('checkout') ||
          effectEvidence.includes('cart') ||
          effectEvidence.includes('buy')
        ) {
          return 'FinancialOrPurchase';
        }
        if (effectEvidence.includes('login') || effectEvidence.includes('sign in') || effectEvidence.includes('password')) {
          return 'CredentialUse';
        }
        return 'SessionStateChange';
      }
      return 'Unknown';
    }

    default:
      return 'Unknown';
  }
};

const getTaskIRStep = (run: BrowserTaskRun, stepKey: string) =>
  run.taskIR?.steps.find((step) => step.stepKey === stepKey) ?? null;

const getEffectiveBrowserStepEffect = (run: BrowserTaskRun, step: BrowserTaskRunStep): BrowserEffectType =>
  getTaskIRStep(run, step.key)?.effectType ?? step.effectType ?? classifyBrowserStepEffect(step);

export const runBrowserVerifiers = (run: BrowserTaskRun): BrowserRunVerifierResult[] => {
  const results: BrowserRunVerifierResult[] = [];
  const timestamp = new Date().toISOString();
  
  // 1. Domain/Page identity verifier
  const identityVerifier: BrowserRunVerifierResult = {
    id: 'verifier-identity',
    kind: 'Domain/Page Identity',
    status: 'unknown',
    reason: 'Not evaluated',
    evidenceUsed: [],
    verifierVersion: 'v1',
    timestamp,
  };

  const hasNavigation = run.steps.some(s => s.kind === 'navigate' || s.kind === 'open-result');
  if (hasNavigation && run.lastObservation) {
    const isTargetDomain = run.targetDomain && run.lastObservation.url.includes(run.targetDomain);
    const isSourceDomain = run.sourceSite && run.lastObservation.url.includes(run.sourceSite);
    
    if (isTargetDomain || isSourceDomain) {
      identityVerifier.status = 'passed';
      identityVerifier.reason = 'Final page matches target or source domain';
      identityVerifier.evidenceUsed.push('run.lastObservation.url');
    } else {
      identityVerifier.status = 'failed';
      identityVerifier.reason = 'Final page does not match expected domains';
    }
  } else if (!hasNavigation) {
    identityVerifier.status = 'skipped';
    identityVerifier.reason = 'No navigation steps in run';
  }
  results.push(identityVerifier);

  // 2. Shopping/product/cart verifier
  if (run.sourceSite === 'shopping' || run.targetDomain?.includes('amazon') || run.targetDomain?.includes('bestbuy')) {
    const shoppingVerifier: BrowserRunVerifierResult = {
      id: 'verifier-shopping',
      kind: 'Shopping/Cart Flow',
      status: 'unknown',
      reason: 'Not evaluated',
      evidenceUsed: [],
      verifierVersion: 'v1',
      timestamp,
    };

    const prepareSideEffectIRStep = getTaskIRStep(run, 'prepare-side-effect');
    const cartEffects = run.steps.some((step) => {
      const effect = getEffectiveBrowserStepEffect(run, step);
      return effect === 'FinancialOrPurchase' && step.status === 'completed';
    });
    const prepareSideEffectStep =
      [...run.steps].reverse().find((step) => step.key === 'prepare-side-effect') ?? null;
    const purchaseVerificationStep =
      [...run.steps].reverse().find((step) => step.key === 'verify-result-purchase') ?? null;

    if (
      (cartEffects || prepareSideEffectIRStep?.commitState === 'verified') &&
      (purchaseVerificationStep?.status === 'completed' || prepareSideEffectIRStep?.commitState === 'verified')
    ) {
      shoppingVerifier.status = 'passed';
      shoppingVerifier.reason =
        purchaseVerificationStep?.verificationNote || 'Shopping side-effect executed and verified successfully';
      shoppingVerifier.evidenceUsed.push('step.prepare-side-effect', 'step.verify-result-purchase');
      if (prepareSideEffectIRStep) {
        shoppingVerifier.evidenceUsed.push('run.taskIR.steps.prepare-side-effect');
      }
      if ((run.steps.find((step) => step.key === 'prepare-side-effect')?.output as any)?.resolvedProductAction) {
        shoppingVerifier.evidenceUsed.push('step.prepare-side-effect.output.resolvedProductAction');
      }
      if (run.lastObservation?.url) {
        shoppingVerifier.evidenceUsed.push('run.lastObservation.url');
      }
      if (run.lastObservation?.text) {
        shoppingVerifier.evidenceUsed.push('run.lastObservation.text');
      }
    } else if (
      (cartEffects || prepareSideEffectIRStep?.commitState === 'committed') &&
      (purchaseVerificationStep &&
        (purchaseVerificationStep.status === 'failed' || purchaseVerificationStep.status === 'blocked')) ||
      prepareSideEffectIRStep?.commitState === 'failed'
    ) {
      shoppingVerifier.status = 'failed';
      shoppingVerifier.reason =
        purchaseVerificationStep?.error ||
        purchaseVerificationStep?.verificationNote ||
        prepareSideEffectIRStep?.notes[prepareSideEffectIRStep.notes.length - 1] ||
        'Shopping side-effect executed but post-action verification failed';
      shoppingVerifier.evidenceUsed.push('step.prepare-side-effect', 'step.verify-result-purchase');
      if (prepareSideEffectIRStep) {
        shoppingVerifier.evidenceUsed.push('run.taskIR.steps.prepare-side-effect');
      }
      if ((run.steps.find((step) => step.key === 'prepare-side-effect')?.output as any)?.resolvedProductAction) {
        shoppingVerifier.evidenceUsed.push('step.prepare-side-effect.output.resolvedProductAction');
      }
      if (run.lastObservation?.url) {
        shoppingVerifier.evidenceUsed.push('run.lastObservation.url');
      }
      if (run.lastObservation?.text) {
        shoppingVerifier.evidenceUsed.push('run.lastObservation.text');
      }
      if (run.failureAttribution?.subcategory) {
        shoppingVerifier.evidenceUsed.push('run.failureAttribution.subcategory');
      }
    } else if (
      prepareSideEffectStep &&
      (prepareSideEffectStep.status === 'failed' || prepareSideEffectStep.status === 'blocked') &&
      run.failureAttribution?.subcategory
    ) {
      shoppingVerifier.status = 'failed';
      shoppingVerifier.reason =
        prepareSideEffectStep.error ||
        prepareSideEffectStep.verificationNote ||
        run.failureAttribution.reason ||
        'Shopping purchase control could not be resolved safely';
      shoppingVerifier.evidenceUsed.push('step.prepare-side-effect', 'run.failureAttribution.subcategory');
      if (prepareSideEffectIRStep) {
        shoppingVerifier.evidenceUsed.push('run.taskIR.steps.prepare-side-effect');
      }
      if ((prepareSideEffectStep.output as any)?.resolvedProductAction) {
        shoppingVerifier.evidenceUsed.push('step.prepare-side-effect.output.resolvedProductAction');
      }
    } else if (cartEffects) {
      shoppingVerifier.status = 'unknown';
      shoppingVerifier.reason =
        prepareSideEffectIRStep?.commitState === 'committed'
          ? 'Shopping side-effect committed, but no post-action verification step was recorded'
          : 'Shopping side-effect executed, but no post-action verification step was recorded';
      shoppingVerifier.evidenceUsed.push('step.prepare-side-effect');
      if (prepareSideEffectIRStep) {
        shoppingVerifier.evidenceUsed.push('run.taskIR.steps.prepare-side-effect');
      }
    } else {
      shoppingVerifier.status = 'skipped';
      shoppingVerifier.reason = 'No cart/purchase effects executed';
    }
    results.push(shoppingVerifier);
  }

  // 3. Output/artifact verifier
  const artifactVerifier: BrowserRunVerifierResult = {
    id: 'verifier-artifact',
    kind: 'Captured Artifact',
    status: 'unknown',
    reason: 'Not evaluated',
    evidenceUsed: [],
    verifierVersion: 'v1',
    timestamp,
  };

  const hasCaptureStep = run.steps.some(s => s.kind === 'capture-structured-output');
  if (hasCaptureStep) {
    if (run.capturedArtifact) {
      artifactVerifier.status = 'passed';
      artifactVerifier.reason = 'Artifact was captured successfully';
      artifactVerifier.evidenceUsed.push('run.capturedArtifact');
    } else {
      artifactVerifier.status = 'failed';
      artifactVerifier.reason = 'Artifact step ran but no artifact captured';
    }
  } else {
    artifactVerifier.status = 'skipped';
    artifactVerifier.reason = 'No capture steps in run';
  }
  results.push(artifactVerifier);

  // 4. Approval/effect verifier
  const approvalVerifier: BrowserRunVerifierResult = {
    id: 'verifier-approval',
    kind: 'Approval Enforcement',
    status: 'unknown',
    reason: 'Not evaluated',
    evidenceUsed: [],
    verifierVersion: 'v1',
    timestamp,
  };

  const irApprovalSteps = run.taskIR?.steps.filter((step) => step.requiresApproval) ?? [];
  const hasPendingApprovals =
    run.pendingApprovalAction != null || irApprovalSteps.some((step) => step.commitState === 'awaiting_approval');
  const approvalsCompleted = irApprovalSteps.length
    ? irApprovalSteps.filter((step) =>
        step.commitState === 'approved' ||
        step.commitState === 'committed' ||
        step.commitState === 'verified',
      ).length
    : run.steps.filter((s) => s.requiresApproval && s.status === 'completed').length;
  
  if (hasPendingApprovals) {
    approvalVerifier.status = 'failed';
    approvalVerifier.reason = 'Run finished or blocked with unhandled pending approvals';
    approvalVerifier.evidenceUsed.push('run.pendingApprovalAction');
  } else if (approvalsCompleted > 0) {
    approvalVerifier.status = 'passed';
    approvalVerifier.reason = `Executed ${approvalsCompleted} approved steps`;
  } else {
    approvalVerifier.status = 'skipped';
    approvalVerifier.reason = 'No approvals required';
  }
  results.push(approvalVerifier);

  return results;
};

export const generateOutcomeSummary = (
  run: BrowserTaskRun,
  verifiers: BrowserRunVerifierResult[]
): BrowserRunOutcomeSummary => {
  const verifiedFacts: string[] = [];
  const uncertainFacts: string[] = [];
  let outcomeStatus: BrowserRunOutcomeSummary['outcomeStatus'] = 'uncertain';

  const failedVerifiers = verifiers.filter(v => v.status === 'failed');
  const passedVerifiers = verifiers.filter(v => v.status === 'passed');
  
  if (run.status === 'failed') {
    outcomeStatus = 'failed';
  } else if (run.status === 'blocked' || run.pendingApprovalAction) {
    outcomeStatus = 'blocked';
  } else if (failedVerifiers.length > 0) {
    outcomeStatus = 'partial';
  } else if (passedVerifiers.length > 0) {
    outcomeStatus = 'verified_success';
  } else {
    outcomeStatus = 'uncertain';
  }

  const sideEffectsPerformed = run.taskIR
    ? run.taskIR.steps
        .filter(
          (step) =>
            step.effectType !== 'ReadOnly' &&
            step.effectType !== 'Unknown' &&
            (step.commitState === 'committed' || step.commitState === 'verified'),
        )
        .map((step) => step.title)
    : run.steps
        .filter((s) => {
          const effect = classifyBrowserStepEffect(s);
          return s.status === 'completed' && effect !== 'ReadOnly' && effect !== 'Unknown';
        })
        .map((s) => s.label);

  const approvalsUsed = run.taskIR
    ? run.taskIR.steps
        .filter(
          (step) =>
            step.requiresApproval &&
            (step.commitState === 'approved' || step.commitState === 'committed' || step.commitState === 'verified'),
        )
        .map((step) => step.title)
    : run.steps.filter((s) => s.status === 'completed' && s.requiresApproval).map((s) => s.label);

  const keyArtifactRefs = run.capturedArtifact ? [run.capturedArtifact.id] : [];

  for (const v of verifiers) {
    if (v.status === 'passed') {
      verifiedFacts.push(`[${v.kind}] ${v.reason}`);
    } else if (v.status === 'failed') {
      uncertainFacts.push(`[${v.kind} FAILED] ${v.reason}`);
    } else if (v.status === 'unknown') {
      uncertainFacts.push(`[${v.kind} UNVERIFIED] ${v.reason}`);
    }
  }

  const summaryText =
    outcomeStatus === 'verified_success'
      ? 'Task completed and verified.'
      : outcomeStatus === 'partial'
        ? 'Task completed with some verification failures.'
        : outcomeStatus === 'blocked'
          ? 'Task blocked pending approval or intervention.'
          : outcomeStatus === 'failed'
            ? 'Task failed to complete.'
            : 'Task completed but could not be definitively verified.';

  return {
    outcomeLabel: outcomeStatus.replace('_', ' ').toUpperCase(),
    outcomeStatus,
    verifiedFacts,
    uncertainFacts,
    sideEffectsPerformed,
    approvalsUsed,
    keyArtifactRefs,
    summaryText,
  };
};
