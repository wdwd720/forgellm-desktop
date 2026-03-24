import type { ShoppingConstraint, ShoppingTaskIntent } from '@/types/mvp';

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

const extractPriceCeiling = (prompt: string): number | null => {
  const match = prompt.match(/\b(?:under|below|less than|max(?:imum)?)\s*(?:\$)?\s*(\d+(?:\.\d{1,2})?)\b/i) ??
                prompt.match(/\b(\d+(?:\.\d{1,2})?)\s*(?:dollars|bucks)\s*(?:max|or less)\b/i);
  return match?.[1] ? parseFloat(match[1]) : null;
};

const extractDomainTarget = (prompt: string): string | null => {
  if (/\bamazon\b/i.test(prompt)) return 'amazon.com';
  if (/\bwalmart\b/i.test(prompt)) return 'walmart.com';
  if (/\btarget\b/i.test(prompt)) return 'target.com';
  if (/\bbest buy\b/i.test(prompt)) return 'bestbuy.com';
  return null;
};

const extractItemQuery = (prompt: string): { original: string; normalized: string } => {
  let cleaned = prompt
    .replace(/\b(?:find|search|get|buy|purchase|open|compare|show|look for|open up)\b/gi, '')
    .replace(/\b(?:me|a|some|an|the|one|few|options)\b/gi, '')
    .replace(/\b(?:on|from|at|off) (?:amazon|walmart|target|best buy|google)\b/gi, '')
    .replace(/\b(?:under|below|less than|max(?:imum)?)\s*(?:\$)?\s*(\d+(?:\.\d{1,2})?)\b/gi, '')
    .replace(/\b(\d+(?:\.\d{1,2})?)\s*(?:dollars|bucks)\s*(?:max|or less)\b/gi, '')
    .replace(/\b(?:and buy|and compare|and add to cart|add to cart|and checkout|and stop before checkout)\b/gi, '')
    .replace(/\b(?:stop before checkout|stop before purchase)\b/gi, '')
    .replace(/[.,;!?"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    original: cleaned,
    normalized: cleaned,
  };
};

const detectCategoryHint = (normalizedQuery: string): string | null => {
  if (/\bbike\b|\bbicycle\b/i.test(normalizedQuery) && !/\bbrakes?\b|\bparts?\b|\bcleaner\b|\bwash\b|\btires?\b/.test(normalizedQuery)) {
    return 'bicycles';
  }
  if (/\btoothpaste\b/i.test(normalizedQuery)) {
    return 'toothpaste';
  }
  return null;
};

const detectMissingCriticalInputs = (prompt: string, normalizedQuery: string): string[] => {
  const missing = [];
  
  const hasSpecificModel = !!(
    prompt.match(/\b([A-Z][a-z0-9]+(?: [A-Z0-9.-]+)+)\b/) ?? 
    prompt.match(/\b([a-zA-Z]+[-.][0-9]+|[a-zA-Z0-9]{3,}[-.][a-zA-Z0-9]+|[A-Z]{2,}[0-9.-]+)\b/i) ??
    /\b(?:tektro|shimano|dell|lenovo|macbook|thinkpad|sony)\b/i.test(prompt)
  );
  
  const isCompatibilitySensitive = /\b(?:for my|for the|replacement|charger|battery|brakes?|pads?|cable)\b/i.test(prompt);

  if (isCompatibilitySensitive && !hasSpecificModel && /\b(?:ebike|bike|laptop|phone|scooter|car)\b/i.test(prompt)) {
    missing.push('Missing exact device/model compatibility information');
  }

  return missing;
};

export const compileShoppingIntent = (rawPrompt: string): ShoppingTaskIntent => {
  const domainTarget = extractDomainTarget(rawPrompt);
  const { original, normalized: itemQuery } = extractItemQuery(rawPrompt);
  
  const hardConstraints: ShoppingConstraint[] = [];
  const softConstraints: ShoppingConstraint[] = [];
  const compatibilityRequirements: string[] = [];

  // Price constraints
  const priceCeiling = extractPriceCeiling(rawPrompt);
  if (priceCeiling !== null) {
    hardConstraints.push({
      kind: 'max_price',
      value: `under $${priceCeiling}`,
      operator: 'less_than',
      sourceText: `under ${priceCeiling}`,
      importance: 'hard',
      normalizedValue: priceCeiling,
    });
  }

  if (domainTarget) {
    hardConstraints.push({
      kind: 'domain',
      value: domainTarget,
      operator: 'equals',
      sourceText: `on ${domainTarget.split('.')[0]}`,
      importance: 'hard',
      normalizedValue: domainTarget,
    });
  }

  // Model constraint detection
  const modelMatch = 
    rawPrompt.match(/\b([A-Z][a-z0-9]+(?: [A-Z0-9.-]+)+)\b/) ?? 
    rawPrompt.match(/\b([a-zA-Z]+[-.][0-9]+|[a-zA-Z0-9]{3,}[-.][a-zA-Z0-9]+|[A-Z]{2,}[0-9.-]+)\b/i);
    
  if (modelMatch) {
    const model = modelMatch[1];
    hardConstraints.push({
      kind: 'model_compatibility',
      value: model,
      operator: 'contains',
      sourceText: model,
      importance: 'hard',
      normalizedValue: model,
    });
    compatibilityRequirements.push(`Must be compatible with or matched exactly to: ${model}`);
  }

  let compareMode: ShoppingTaskIntent['compareMode'] = 'unknown';
  if (/\b(?:compare(?: a few(?: options)?)?|find a few|show me a few)\b/i.test(rawPrompt)) {
    compareMode = 'compare_few';
  } else if (/\b(?:one|best|exact)\b/i.test(rawPrompt)) {
    compareMode = 'single_best';
  }

  let intendedSideEffect: ShoppingTaskIntent['intendedSideEffect'] = 'none';
  if (/\b(?:buy|purchase|order)\b/i.test(rawPrompt)) {
    intendedSideEffect = 'buy';
  } else if (/\b(?:add to cart|cart it)\b/i.test(rawPrompt)) {
    intendedSideEffect = 'add_to_cart';
  } else if (/\b(?:checkout)\b/i.test(rawPrompt)) {
    intendedSideEffect = 'checkout_prep';
  }

  let stopBoundary: ShoppingTaskIntent['stopBoundary'] = 'unknown';
  if (/\b(?:stop before checkout|don't checkout|do not checkout|pause before checkout)\b/i.test(rawPrompt)) {
    stopBoundary = 'before_checkout';
  } else if (/\b(?:stop before purchase|don't buy|pause before purchase)\b/i.test(rawPrompt)) {
    stopBoundary = 'before_purchase';
  } else if (/\b(?:stop before add(?:ing)? to cart)\b/i.test(rawPrompt)) {
    stopBoundary = 'before_add_to_cart';
  }

  const missingInputs = detectMissingCriticalInputs(rawPrompt, itemQuery);

  const queries = [
    modelMatch ? `${itemQuery} ${modelMatch[1]}`.trim() : itemQuery,
    itemQuery
  ].filter((q, idx, arr) => arr.indexOf(q) === idx && q.length > 0);

  return {
    id: createId('shopping-intent'),
    schemaVersion: 'v1',
    sourcePrompt: rawPrompt,
    normalizedGoal: `Find products matching "${itemQuery}"`,
    domainTarget,
    itemQuery,
    itemCategoryHint: detectCategoryHint(itemQuery),
    hardConstraints,
    softConstraints,
    compatibilityRequirements,
    missingCriticalInputs: missingInputs,
    compareMode,
    intendedSideEffect,
    stopBoundary,
    confidenceNotes: [],
    ambiguityFlags: [],
    compiledSearchQueries: queries.length ? queries : [itemQuery || 'products'],
    clarificationNeeded: missingInputs.length > 0,
    clarificationReason: missingInputs.length > 0 ? 'Missing critical compatibility model or identity to safely continue.' : null,
  };
};
