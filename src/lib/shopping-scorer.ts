import type { ShoppingCandidateScore, ShoppingTaskIntent, ShoppingConstraint } from '@/types/mvp';

export interface ScorableShoppingCandidate {
  title: string;
  priceUsd?: number | null;
  subtitle?: string | null;
  url?: string | null;
}

const checkConstraint = (constraint: ShoppingConstraint, candidate: ScorableShoppingCandidate): { passed: boolean, reason?: string } => {
  if (constraint.kind === 'max_price') {
    if (candidate.priceUsd == null) return { passed: true, reason: 'Price unknown, assumed passing' }; // or soft fail
    if (typeof constraint.normalizedValue === 'number') {
      return candidate.priceUsd <= constraint.normalizedValue
        ? { passed: true }
        : { passed: false, reason: `Price $${candidate.priceUsd} exceeds max $${constraint.normalizedValue}` };
    }
  }

  if (constraint.kind === 'model_compatibility') {
    const model = String(constraint.normalizedValue).toLowerCase();
    const titleMatch = candidate.title.toLowerCase().includes(model);
    const subtitleMatch = candidate.subtitle ? candidate.subtitle.toLowerCase().includes(model) : false;
    if (titleMatch || subtitleMatch) return { passed: true };
    return { passed: false, reason: `Missing required model: ${constraint.normalizedValue}` };
  }

  return { passed: true }; 
};

export const scoreShoppingCandidate = (
  intent: ShoppingTaskIntent,
  candidate: ScorableShoppingCandidate,
): ShoppingCandidateScore => {
  let titleMatchScore = 0;
  let categoryMatchScore = 0;
  let compatibilityScore = 0;
  let priceConstraintScore = 0;

  const hardConstraintViolations: string[] = [];
  const softConstraintViolations: string[] = [];
  const confidenceNotes: string[] = [];

  // Title Match Scoring
  const queryTokens = intent.itemQuery.toLowerCase().split(/\s+/).filter(t => t.length > 2);
  const candidateTargetText = `${candidate.title} ${candidate.subtitle || ''}`.toLowerCase();
  
  let matchCount = 0;
  for (const token of queryTokens) {
    if (candidateTargetText.includes(token)) matchCount++;
  }
  titleMatchScore = queryTokens.length ? (matchCount / queryTokens.length) * 100 : 0;

  // Category Anti-Scoring
  // simple heuristic: If user asks for bike, "cleaner", "wash", "cable" are negative evidence.
  if (intent.itemCategoryHint === 'bicycles') {
    if (/\b(?:cleaner|wash|lube|cable|lock|pump|pads?)\b/i.test(candidateTargetText)) {
      categoryMatchScore = -50;
      confidenceNotes.push('Candidate appears to be an accessory or maintenance item rather than the primary product.');
    } else {
      categoryMatchScore = 50;
    }
  }

  // Hard Constraints
  for (const constraint of intent.hardConstraints) {
    if (constraint.kind === 'domain') continue; // App level check usually
    const result = checkConstraint(constraint, candidate);
    if (!result.passed && result.reason) {
      hardConstraintViolations.push(result.reason);
    } else if (constraint.kind === 'max_price') {
      priceConstraintScore += 20; // Reward finding prices that match
    } else if (constraint.kind === 'model_compatibility') {
      compatibilityScore += 50;
    }
  }

  // Soft Constraints
  for (const constraint of intent.softConstraints) {
    const result = checkConstraint(constraint, candidate);
    if (!result.passed && result.reason) {
      softConstraintViolations.push(result.reason);
    }
  }

  const finalScore = titleMatchScore + categoryMatchScore + compatibilityScore + priceConstraintScore - (hardConstraintViolations.length * 1000) - (softConstraintViolations.length * 10);
  
  const rejectionReason = hardConstraintViolations.length > 0 ? hardConstraintViolations[0] : (finalScore < 0 ? 'Poor relevance score' : null);

  return {
    titleMatchScore,
    categoryMatchScore,
    compatibilityScore,
    priceConstraintScore,
    hardConstraintViolations,
    softConstraintViolations,
    confidenceNotes,
    rejectionReason,
    finalScore,
    selected: false, // Calculated externally during ranking
  };
};

export const rankShoppingCandidates = (
  intent: ShoppingTaskIntent,
  candidates: ScorableShoppingCandidate[]
): { bestCandidate: ScorableShoppingCandidate | null, scores: ShoppingCandidateScore[] } => {
  const scored = candidates.map(c => ({
    candidate: c,
    score: scoreShoppingCandidate(intent, c),
  }));

  scored.sort((a, b) => b.score.finalScore - a.score.finalScore);

  const best = scored.length > 0 && scored[0].score.hardConstraintViolations.length === 0 ? scored[0].candidate : null;
  if (best && scored.length > 0) {
    scored[0].score.selected = true;
  }

  return {
    bestCandidate: best,
    scores: scored.map(s => s.score),
  };
};
