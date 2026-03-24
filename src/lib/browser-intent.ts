import { parseBrowserStep, parseBrowserStepTemplate } from '@/lib/browser-sequence';
import type {
  ActionType,
  BrowserOperatorExpectationKind,
  BrowserTaskSourceGoal,
  BrowserTaskSourceSite,
  BrowserTaskStepDefinition,
  BrowserTaskStepVerification,
  NormalizedBrowserIntentTask,
  ShoppingTaskIntent,
  BrowserFamilyKind,
  BrowserFamilyIntentSummary,
} from '@/types/mvp';
import { compileShoppingIntent } from '@/lib/shopping-compiler';

type BrowserIntentActionType = Exclude<ActionType, 'connect-browser' | 'browser-reset'>;

type DestinationEntry = {
  url: string;
  host: string;
  aliases: string[];
};

export type BrowserIntentCompilation =
  | {
      kind: 'single';
      actionType: BrowserIntentActionType;
      payload: Record<string, any>;
      commands: string[];
      compiledFromNaturalLanguage: boolean;
    }
  | {
      kind: 'sequence';
      actionType: 'browser-run-sequence';
      payload: {
        steps: Array<{ raw: string; type: ActionType; payloadTemplate: Record<string, any> }>;
      };
      commands: string[];
      compiledFromNaturalLanguage: boolean;
    }
  | {
      kind: 'error';
      error: string;
    };

export type BrowserOperatorTaskCompilation = {
  summary: string;
  normalizedGoal: string;
  query: string;
  previewCommands: string[];
  selectionContext: string;
  sourceSite: BrowserTaskSourceSite;
  sourceGoal: BrowserTaskSourceGoal;
  targetDomain: string | null;
  constraints: string[];
  assumptions: string[];
  blockedReason?: string | null;
  missingRequirements?: string[];
  steps: BrowserTaskStepDefinition[];
  shoppingIntent?: ShoppingTaskIntent;
  familyKind: BrowserFamilyKind;
  familyIntent?: BrowserFamilyIntentSummary;
};

const GOOGLE_URL = 'https://www.google.com';
const YOUTUBE_URL = 'https://www.youtube.com';
const AMAZON_URL = 'https://www.amazon.com';
const SEARCH_INPUT_SELECTOR = "textarea[name='q']";
const SEARCH_RESULTS_SELECTOR = '#search';

const DESTINATION_ENTRIES: DestinationEntry[] = [
  {
    url: GOOGLE_URL,
    host: 'google.com',
    aliases: ['google'],
  },
  {
    url: 'https://classroom.google.com',
    host: 'classroom.google.com',
    aliases: ['classroom', 'google classroom'],
  },
  {
    url: 'https://chatgpt.com',
    host: 'chatgpt.com',
    aliases: ['chatgpt'],
  },
  {
    url: 'https://www.youtube.com',
    host: 'youtube.com',
    aliases: ['youtube'],
  },
  {
    url: AMAZON_URL,
    host: 'amazon.com',
    aliases: ['amazon'],
  },
  {
    url: 'https://mail.google.com',
    host: 'mail.google.com',
    aliases: ['gmail', 'google mail'],
  },
  {
    url: 'https://docs.google.com',
    host: 'docs.google.com',
    aliases: ['google docs', 'docs'],
  },
  {
    url: 'https://drive.google.com',
    host: 'drive.google.com',
    aliases: ['google drive', 'drive'],
  },
  {
    url: 'https://calendar.google.com',
    host: 'calendar.google.com',
    aliases: ['google calendar', 'calendar'],
  },
];

const LEADING_TOKEN_CORRECTIONS = new Map<string, string>([
  ['opne', 'open'],
  ['opn', 'open'],
  ['serach', 'search'],
  ['seach', 'search'],
  ['whats', "what's"],
]);

const BROWSER_CLAUSE_SPLIT =
  /\s*,?\s*(?:and then|then|and)\s+(?=(?:open|opne|opn|go|read|what(?:'s|\?s|s| is)|take|screenshot|search|serach|seach|switch|google)\b)/i;
const NON_BROWSER_PREFIXES = [/^open\s+(?:file|folder|url|website)\b/i, /^read file\b/i, /^save note\b/i, /^run command\b/i];

const normalizeWhitespace = (value: string) =>
  value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const trimTrailingNoise = (value: string) => value.replace(/[.,!?]+$/g, '').trim();

const unquote = (value: string) => {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
};

const quoteBrowserText = (value: string) => {
  if (!value.includes('"')) {
    return `"${value}"`;
  }
  if (!value.includes("'")) {
    return `'${value}'`;
  }
  return null;
};

const looksLikeUrlOrDomain = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return true;
  }
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/:?#][^\s]*)?$/i.test(trimmed);
};

const toAbsoluteUrl = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const buildGoogleSearchUrl = (query: string) => `${GOOGLE_URL}/search?q=${encodeURIComponent(query)}`;

const buildYouTubeSearchUrl = (query: string) => `${YOUTUBE_URL}/results?search_query=${encodeURIComponent(query)}`;

const buildAmazonSearchUrl = (query: string) => `${AMAZON_URL}/s?k=${encodeURIComponent(query)}`;

const buildGoogleSiteSearchUrl = (domain: string, query: string) =>
  buildGoogleSearchUrl(`site:${domain} ${query}`.trim());

const buildPageCueVerification = (
  expectation: BrowserOperatorExpectationKind,
  options: Omit<Extract<BrowserTaskStepVerification, { kind: 'page-cues' }>, 'kind' | 'expectation'> = {},
): BrowserTaskStepVerification => ({
  kind: 'page-cues',
  expectation,
  ...options,
});

const buildStructuredVerification = (
  outputType: Extract<BrowserTaskStepVerification, { kind: 'structured-output' }>['outputType'],
  minimumItems: number | null = null,
): BrowserTaskStepVerification => ({
  kind: 'structured-output',
  outputType,
  minimumItems,
});

const buildBrowserTaskBase = (
  summary: string,
  normalizedGoal: string,
  query: string,
  selectionContext: string,
  sourceSite: BrowserTaskSourceSite,
  sourceGoal: BrowserTaskSourceGoal,
  previewCommands: string[],
  steps: BrowserTaskStepDefinition[],
  options: {
    targetDomain?: string | null;
    constraints?: string[];
    assumptions?: string[];
    blockedReason?: string | null;
    missingRequirements?: string[];
    shoppingIntent?: ShoppingTaskIntent;
    familyKind?: BrowserFamilyKind;
    familyIntent?: BrowserFamilyIntentSummary;
  } = {},
): BrowserOperatorTaskCompilation => {
  const familyKind = options.familyKind || 'search_open_result';
  return {
    summary,
    normalizedGoal,
    query,
    previewCommands,
    selectionContext,
    sourceSite,
    sourceGoal,
    targetDomain: options.targetDomain ?? null,
    constraints: options.constraints ?? [],
    assumptions: options.assumptions ?? [],
    blockedReason: options.blockedReason ?? null,
    missingRequirements: options.missingRequirements ?? [],
    steps,
    shoppingIntent: options.shoppingIntent,
    familyKind,
    familyIntent: options.familyIntent || {
      familyKind,
      normalizedGoal,
      familyConstraints: options.constraints ?? [],
      effectExpectations: options.shoppingIntent ? ['FinancialOrPurchase' as any] : ['ReadOnly' as any],
      stopBoundaries: options.shoppingIntent ? [options.shoppingIntent.stopBoundary] : [],
      clarificationNeeded: !!options.blockedReason,
      clarificationReason: options.blockedReason ?? null,
      shoppingIntent: options.shoppingIntent,
    },
  };
};

const buildNavigateStep = (
  key: string,
  label: string,
  description: string,
  url: string,
  successCriteria: string,
  verification: BrowserTaskStepVerification,
): Extract<BrowserTaskStepDefinition, { kind: 'navigate' }> => ({
  key,
  kind: 'navigate',
  label,
  description,
  successCriteria,
  maxAttempts: 1,
  fallbackStepKey: key,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification,
  params: {
    url,
    retryLimit: 1,
  },
});

const buildSearchQueryStep = (
  key: string,
  label: string,
  description: string,
  site: Extract<Extract<BrowserTaskStepDefinition, { kind: 'search-query' }>['params']['site'], string>,
  query: string,
  url: string,
  successCriteria: string,
  verification: BrowserTaskStepVerification,
): Extract<BrowserTaskStepDefinition, { kind: 'search-query' }> => ({
  key,
  kind: 'search-query',
  label,
  description,
  successCriteria,
  maxAttempts: 1,
  fallbackStepKey: key,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification,
  params: {
    site,
    query,
    url,
    retryLimit: 1,
  },
});

const buildExtractResultsStep = (
  key: string,
  label: string,
  description: string,
  resultType: Extract<Extract<BrowserTaskStepDefinition, { kind: 'extract-results' }>['params']['resultType'], string>,
): Extract<BrowserTaskStepDefinition, { kind: 'extract-results' }> => ({
  key,
  kind: 'extract-results',
  label,
  description,
  successCriteria: 'The current page contents are captured for result review.',
  maxAttempts: 1,
  fallbackStepKey: key,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: buildPageCueVerification(
    resultType === 'video-results'
      ? 'youtube-results'
      : resultType === 'shopping-results'
        ? 'shopping-results'
        : 'google-results',
  ),
  params: {
    source: 'current-page',
    resultType,
  },
});

const buildRankResultsStep = (
  key: string,
  label: string,
  description: string,
  selectionContext: string,
): Extract<BrowserTaskStepDefinition, { kind: 'rank-results' }> => ({
  key,
  kind: 'rank-results',
  label,
  description,
  successCriteria: 'A likely visible result is ranked from the current page.',
  maxAttempts: 1,
  fallbackStepKey: null,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: buildStructuredVerification('ranked-selection', 1),
  params: {
    strategy: 'visible-best-match',
    selectionContext,
    maxCandidates: 5,
  },
});

const buildSelectResultStep = (
  key: string,
  label: string,
  description: string,
): Extract<BrowserTaskStepDefinition, { kind: 'select-result' }> => ({
  key,
  kind: 'select-result',
  label,
  description,
  successCriteria: 'The top ranked result is selected as the next browser target.',
  maxAttempts: 1,
  fallbackStepKey: null,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: buildStructuredVerification('ranked-selection', 1),
  params: {
    source: 'ranked-results',
  },
});

const buildOpenResultStep = (
  key: string,
  label: string,
  description: string,
  site: Extract<Extract<BrowserTaskStepDefinition, { kind: 'open-result' }>['params']['site'], string>,
): Extract<BrowserTaskStepDefinition, { kind: 'open-result' }> => ({
  key,
  kind: 'open-result',
  label,
  description,
  successCriteria: 'The selected result is opened from the visible page.',
  maxAttempts: 1,
  fallbackStepKey: key,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: null,
  params: {
    site,
    target: 'selected-result',
  },
});

const buildInspectPageStep = (
  key: string,
  label: string,
  description: string,
  purpose: Extract<Extract<BrowserTaskStepDefinition, { kind: 'inspect-page' }>['params']['purpose'], string>,
  verification: BrowserTaskStepVerification,
  successCriteria: string,
): Extract<BrowserTaskStepDefinition, { kind: 'inspect-page' }> => ({
  key,
  kind: 'inspect-page',
  label,
  description,
  successCriteria,
  maxAttempts: 1,
  fallbackStepKey: key,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification,
  params: {
    source: 'current-page',
    purpose,
  },
});

const buildExtractInfoStep = (
  key: string,
  label: string,
  description: string,
  extraction: Extract<Extract<BrowserTaskStepDefinition, { kind: 'extract-info' }>['params']['extraction'], string>,
  query: string,
  maxItems: number | null,
  minimumItems: number,
): Extract<BrowserTaskStepDefinition, { kind: 'extract-info' }> => ({
  key,
  kind: 'extract-info',
  label,
  description,
  successCriteria:
    extraction === 'option-list'
      ? 'At least one concrete option is extracted from the current page.'
      : 'A compact targeted answer is extracted from the current page.',
  maxAttempts: 1,
  fallbackStepKey: null,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: buildStructuredVerification('extracted-info', minimumItems),
  params: {
    source: 'current-page',
    extraction,
    query,
    maxItems,
  },
});

const buildCompareOptionsStep = (
  key: string,
  label: string,
  description: string,
  priceCeilingUsd: number | null,
  requiredKeywords: string[],
  preferredKeywords: string[],
): Extract<BrowserTaskStepDefinition, { kind: 'compare-options' }> => ({
  key,
  kind: 'compare-options',
  label,
  description,
  successCriteria: 'A shortlist is compared against the stated constraints and one leading option is selected.',
  maxAttempts: 1,
  fallbackStepKey: null,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: buildStructuredVerification('compared-options', 1),
  params: {
    source: 'extracted-options',
    strategy: 'constraint-aware-shortlist',
    priceCeilingUsd,
    requiredKeywords,
    preferredKeywords,
    maxOptions: 3,
  },
});

const buildPrepareSideEffectStep = (
  key: string,
  label: string,
  description: string,
  actionPayload: Record<string, unknown>,
  approvalReason: string,
  pendingActionSummary: string,
): Extract<BrowserTaskStepDefinition, { kind: 'prepare-side-effect' }> => ({
  key,
  kind: 'prepare-side-effect',
  label,
  description,
  successCriteria: 'The browser is ready for the side-effecting step, but it remains paused for approval.',
  maxAttempts: 1,
  fallbackStepKey: null,
  requiresApproval: true,
  approvalReason,
  pendingActionSummary,
  verification: null,
  params: {
    actionType: 'browser-click',
    actionPayload,
  },
});

const buildVerifyResultStep = (
  key: string,
  label: string,
  description: string,
  successCriteria: string,
  verification: BrowserTaskStepVerification,
  fallbackStepKey: string | null = null,
): Extract<BrowserTaskStepDefinition, { kind: 'verify-result' }> => ({
  key,
  kind: 'verify-result',
  label,
  description,
  successCriteria,
  maxAttempts: 1,
  fallbackStepKey,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification,
  params: {
    source: 'current-page',
  },
});

const buildVerifyPageStep = (
  key: string,
  label: string,
  description: string,
  successCriteria: string,
  verification: BrowserTaskStepVerification,
  fallbackStepKey: string | null,
): Extract<BrowserTaskStepDefinition, { kind: 'verify-page' }> => ({
  key,
  kind: 'verify-page',
  label,
  description,
  successCriteria,
  maxAttempts: 1,
  fallbackStepKey,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification,
  params: {
    retryLimit: 1,
  },
});

const buildCaptureStructuredOutputStep = (
  key: string,
  label: string,
  description: string,
): Extract<BrowserTaskStepDefinition, { kind: 'capture-structured-output' }> => ({
  key,
  kind: 'capture-structured-output',
  label,
  description,
  successCriteria: 'A reusable summary is captured from the opened page.',
  maxAttempts: 1,
  fallbackStepKey: null,
  requiresApproval: false,
  approvalReason: null,
  pendingActionSummary: null,
  verification: buildStructuredVerification('captured-artifact', 1),
  params: {
    artifactKind: 'selected-page-summary',
  },
});

const extractDomainFromValue = (value: string) => {
  const absolute = looksLikeUrlOrDomain(value) ? toAbsoluteUrl(value) : '';
  try {
    return absolute ? new URL(absolute).hostname.replace(/^www\./i, '') : null;
  } catch {
    return null;
  }
};

const extractPromptDomain = (prompt: string) => {
  for (const entry of DESTINATION_ENTRIES) {
    if (entry.aliases.some((alias) => new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i').test(prompt))) {
      return entry.host.replace(/^www\./i, '');
    }
  }

  const explicitDomainMatch = prompt.match(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?)\b/i);
  return explicitDomainMatch?.[1] ? extractDomainFromValue(explicitDomainMatch[1]) : null;
};

const parsePriceCeilingUsd = (prompt: string) => {
  const match = prompt.match(/\b(?:under|below|less than|max(?:imum)?(?: price)?(?: of)?)\s+\$?(\d+(?:\.\d{1,2})?)/i);
  if (!match?.[1]) {
    return null;
  }

  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
};

const hasBuyIntent = (prompt: string) =>
  /\b(buy|purchase|order|checkout|place order|add to cart|submit order)\b/i.test(prompt);

const requiresMissingCompatibilityDetail = (prompt: string) =>
  /\b(this|my)\s+(?:e-?bike|bike|brake|model|item)\b/i.test(prompt) &&
  /\bmodel\b/i.test(prompt) &&
  !/[A-Z0-9-]{4,}/.test(prompt);

const extractShoppingQuery = (prompt: string): string => {
  const lowered = prompt.toLowerCase();
  const directMatch =
    prompt.match(/\bfind me\s+(.+?)(?:\s+on amazon|\s+from amazon|\s+under\b|\s+below\b|\s+and buy\b|\s+and compare\b|$)/i) ??
    prompt.match(/\bfind\s+(.+?)(?:\s+on amazon|\s+from amazon|\s+under\b|\s+below\b|\s+and buy\b|\s+and compare\b|$)/i) ??
    prompt.match(/\bsearch(?:\s+for)?\s+(.+?)(?:\s+on amazon|\s+from amazon|\s+under\b|\s+below\b|\s+and buy\b|\s+and compare\b|$)/i) ??
    prompt.match(/\bbuy\s+(?:me\s+)?(?:a\s+|some\s+|an\s+)?(.+?)(?:\s+on amazon|\s+from amazon|\s+under\b|\s+below\b|$)/i);


  if (directMatch?.[1]) {
    return normalizeSearchQuery(directMatch[1]);
  }

  if (lowered.includes('amazon')) {
    return normalizeSearchQuery(
      prompt
        .replace(/\bopen amazon\b/gi, '')
        .replace(/\bon amazon\b/gi, '')
        .replace(/\bfrom amazon\b/gi, '')
        .replace(/\b(and )?(buy|purchase|order|checkout|compare)\b/gi, '')
        .replace(/\bunder\s+\$?\d+(?:\.\d{1,2})?\b/gi, '')
        .trim(),
    );
  }

  return '';
};

const extractVideoQuery = (prompt: string) => {
  const directMatch =
    prompt.match(/\b(?:video|videos)\s+(?:on|about|for)\s+(.+?)(?:\s+and play(?: it)?|\s+and open(?: it)?|$)/i) ??
    prompt.match(/\b(?:find|open|play|watch)\s+(?:a|the)?\s*(?:good|best|strong)?\s*youtube video\s+(?:on|about|for)\s+(.+?)(?:\s+and play(?: it)?|\s+and open(?: it)?|$)/i) ??
    prompt.match(/\byoutube\b.*?\b(?:search|find|play|watch)\b(?:\s+for)?\s+(.+)$/i);

  return directMatch?.[1] ? normalizeSearchQuery(directMatch[1]) : '';
};

const extractInfoQuery = (prompt: string) => {
  const directMatch =
    prompt.match(/\b(?:find|extract|get|look up|look for)\s+(.+?)\s+(?:on|from)\s+[a-z0-9.-]+\b/i) ??
    prompt.match(/\b(?:find|extract|get|look up|look for)\s+(.+?)$/i);

  return directMatch?.[1] ? normalizeSearchQuery(directMatch[1]) : '';
};

const buildYouTubeSearchTask = (
  query: string,
  selectionContext: string,
  goal: 'search' | 'open_best_result' | 'play_video',
): BrowserOperatorTaskCompilation => {
  const normalizedGoal =
    goal === 'search'
      ? `Search YouTube for ${quoteBrowserText(query) ?? query}`
      : `Find and open a strong YouTube video for ${quoteBrowserText(query) ?? query}`;
  const previewCommands =
    goal === 'search'
      ? [`go to ${YOUTUBE_URL}`, `go to ${buildYouTubeSearchUrl(query)}`]
      : [
          `go to ${YOUTUBE_URL}`,
          `go to ${buildYouTubeSearchUrl(query)}`,
          'read current browser page',
          'click text=<best visible result>',
        ];

  const steps: BrowserTaskStepDefinition[] = [
    buildNavigateStep(
      'navigate',
      'Open YouTube',
      'Open the main YouTube page before searching.',
      YOUTUBE_URL,
      'The browser is on YouTube.',
      buildPageCueVerification('youtube-home'),
    ),
    buildSearchQueryStep(
      'search-query',
      'Open YouTube search results',
      'Open search results for the requested video query.',
      'youtube',
      query,
      buildYouTubeSearchUrl(query),
      'The browser is on the requested YouTube results page.',
      buildPageCueVerification('youtube-results'),
    ),
  ];

  if (goal !== 'search') {
    steps.push(
      buildExtractResultsStep(
        'extract-results',
        'Review visible YouTube results',
        'Read the visible YouTube results so the assistant can rank them.',
        'video-results',
      ),
      buildRankResultsStep(
        'rank-results',
        'Rank visible YouTube results',
        'Select the strongest visible YouTube result for the requested goal.',
        selectionContext,
      ),
      buildSelectResultStep(
        'select-result',
        'Select the top ranked result',
        'Use the top ranked YouTube result as the next browser target.',
      ),
      buildOpenResultStep(
        'open-result',
        'Open the selected result',
        'Open the selected YouTube result from the results page.',
        'youtube',
      ),
      buildVerifyResultStep(
        'verify-result',
        goal === 'play_video' ? 'Verify the video page opened' : 'Verify the selected result opened',
        goal === 'play_video'
          ? 'Confirm that the browser reached a YouTube watch page for the selected video.'
          : 'Confirm that the selected result opened in YouTube.',
        goal === 'play_video'
          ? 'A YouTube watch page is open for the selected result.'
          : 'The selected YouTube result is open.',
        buildPageCueVerification('youtube-watch-page', {
          requireUrlChange: true,
          textIncludes: goal === 'play_video' ? ['watch'] : undefined,
        }),
        'open-result',
      ),
      buildCaptureStructuredOutputStep(
        'capture-structured-output',
        'Capture the opened result summary',
        'Capture a reusable summary of the opened YouTube result.',
      ),
    );
  }

  return buildBrowserTaskBase(
    goal === 'search' ? `Search YouTube for "${query}"` : `Open the best YouTube result for "${query}"`,
    normalizedGoal,
    query,
    selectionContext,
    'youtube',
    goal,
    previewCommands,
    steps,
    {
      constraints: goal === 'play_video' ? ['Use YouTube search results.', 'Verify watch-page cues before completion.'] : ['Use YouTube search results.'],
      assumptions: goal === 'play_video' ? ['Watch-page cues are the available proxy for playback state.'] : [],
      familyKind: 'search_open_result',
    },
  );
};

const buildGoogleSearchTask = (query: string, selectionContext: string): BrowserOperatorTaskCompilation =>
  buildBrowserTaskBase(
    `Search Google for "${query}"`,
    `Search Google for ${quoteBrowserText(query) ?? query}`,
    query,
    selectionContext,
    'google',
    'open_best_result',
    [
      `go to ${buildGoogleSearchUrl(query)}`,
      'read current browser page',
      'click text=<best visible result>'
    ],
    [
      buildSearchQueryStep(
        'search-query',
        'Open Google results',
        'Open the Google results page for the requested query.',
        'google',
        query,
        buildGoogleSearchUrl(query),
        'The browser is on the requested Google results page.',
        buildPageCueVerification('google-results'),
      ),
      buildExtractResultsStep(
        'extract-results',
        'Review visible Google results',
        'Read the visible search results so the assistant can rank them.',
        'search-results',
      ),
      buildRankResultsStep(
        'rank-results',
        'Rank visible results',
        'Select the strongest visible result for the requested query.',
        selectionContext,
      ),
      buildSelectResultStep(
        'select-result',
        'Select the top ranked result',
        'Use the top ranked result as the next browser target.',
      ),
      buildOpenResultStep(
        'open-result',
        'Open the selected result',
        'Open the selected result from the search page.',
        'web',
      ),
      buildVerifyResultStep(
        'verify-result',
        'Verify the result opened',
        'Confirm that the selected result opened successfully.',
        'The selected result page is open.',
        buildPageCueVerification('opened-result', {
          requireUrlChange: true,
        }),
        'open-result',
      ),
      buildCaptureStructuredOutputStep(
        'capture-structured-output',
        'Capture the opened result summary',
        'Capture a reusable summary of the opened result.',
      ),
    ],
    {
      familyKind: 'search_open_result',
    },
  );

const buildShoppingTask = (
  intent: ShoppingTaskIntent,
  selectionContext: string
): BrowserOperatorTaskCompilation => {
  const query = intent.compiledSearchQueries[0] || intent.itemQuery;
  const targetDomain = intent.domainTarget || 'amazon.com';
  const includePurchaseStep = intent.intendedSideEffect !== 'none';
  const priceCeilingUsd = intent.hardConstraints.find(c => c.kind === 'max_price')?.normalizedValue as number | undefined;

  const priceConstraint = priceCeilingUsd !== undefined ? `Keep the price under $${priceCeilingUsd}.` : null;
  const steps: BrowserTaskStepDefinition[] = intent.clarificationNeeded
    ? []
    : [
        buildNavigateStep(
          'navigate',
          'Open Amazon',
          'Open the shopping site before searching for options.',
          AMAZON_URL,
          'The browser is on the shopping site home page.',
          buildPageCueVerification('target-domain-page', {
            expectedDomain: targetDomain,
          }),
        ),
        buildSearchQueryStep(
          'search-query',
          'Open shopping results',
          'Open shopping results for the requested item query.',
          'shopping',
          query,
          buildAmazonSearchUrl(query),
          'The browser is on the shopping results page.',
          buildPageCueVerification('shopping-results', { expectedDomain: targetDomain }),
        ),
        buildInspectPageStep(
          'inspect-page',
          'Inspect shopping results',
          'Read the visible shopping results before extracting comparable options.',
          'review-results-page',
          buildPageCueVerification('shopping-results', { expectedDomain: targetDomain }),
          'The browser is still on the shopping results page.',
        ),
        buildExtractInfoStep(
          'extract-info',
          'Extract visible options',
          'Extract visible product options from the current shopping results page.',
          'option-list',
          query,
          6,
          1,
        ),
        buildCompareOptionsStep(
          'compare-options',
          'Compare matching options',
          'Compare extracted options against the stated constraints and select a leading candidate.',
          priceCeilingUsd ?? null,
          query.split(/\s+/).filter((token) => token.length >= 3).slice(0, 6),
          priceCeilingUsd !== undefined ? ['price under budget'] : [],
        ),
        buildOpenResultStep(
          'open-result',
          'Open the selected product',
          'Open the selected shopping result in the current browser tab.',
          'shopping',
        ),
        buildVerifyResultStep(
          'verify-result',
          'Verify the product page opened',
          'Confirm that the selected shopping result opened on the target shopping domain.',
          'The browser is on the selected product page.',
          buildPageCueVerification('shopping-product-page', {
            expectedDomain: targetDomain,
            requireUrlChange: true,
          }),
          'open-result',
        ),
      ];

  if (!intent.clarificationReason && includePurchaseStep) {
    steps.push(
      buildPrepareSideEffectStep(
        'prepare-side-effect',
        'Pause before the purchase step',
        'Prepare the purchase-adjacent browser step but wait for approval before executing it.',
        {},
        'This would change the shopping session state and prepare a purchase flow.',
        'Ready to continue with the selected shopping item and enter the purchase flow.',
      ),
      buildVerifyResultStep(
        'verify-result-purchase',
        'Verify the side-effect result',
        'Confirm that the browser moved into the cart or checkout flow after approval.',
        'The browser shows cart or checkout cues after the approved action.',
        buildPageCueVerification('side-effect-result', {
          expectedDomain: targetDomain,
        }),
      ),
    );
  }

  return buildBrowserTaskBase(
    `Compare shopping options for "${query}"`,
    includePurchaseStep
      ? `Find matching ${targetDomain} options for ${quoteBrowserText(query) ?? query}, compare them against the stated constraints, and stop before completing the purchase flow`
      : `Find matching ${targetDomain} options for ${quoteBrowserText(query) ?? query} and compare them against the stated constraints`,
    query,
    selectionContext,
    'shopping',
    'compare_options',
    [`go to ${AMAZON_URL}`, `go to ${buildAmazonSearchUrl(query)}`, 'read current browser page'],
    steps,
    {
      targetDomain,
      constraints: [priceConstraint, 'Use the visible shopping results only.'].filter(Boolean) as string[],
      assumptions: ['Visible titles and prices are sufficient for a narrow shortlist.'],
      blockedReason: intent.clarificationReason,
      missingRequirements: intent.clarificationNeeded ? intent.missingCriticalInputs : [],
      shoppingIntent: intent,
      familyKind: 'shopping',
    },
  );
};

const extractExtractionIntent = (prompt: string) => {
  const matchWithSource = prompt.match(/\b(?:extract|find|get|look up)\s+(.+?)\s+(?:from|on|at|in|for)\s+(.+)$/i);
  
  if (matchWithSource) {
    const targetField = normalizeSearchQuery(matchWithSource[1]);
    let sourceEntity = matchWithSource[2].replace(/[.,!?]+$/, '').trim();
    
    const isGeneric = /^(?:a |the |this |some )?(?:page|website|site|college admissions page|university site|company website|domain|college|university)$/i.test(sourceEntity);
    const domainTarget = extractDomainFromValue(sourceEntity) || extractPromptDomain(sourceEntity);
    
    return {
      targetField,
      sourceEntity: isGeneric && !domainTarget ? null : sourceEntity,
      domainTarget,
      clarificationNeeded: isGeneric && !domainTarget,
      clarificationReason: isGeneric && !domainTarget ? `Please specify which site or entity to extract the information from.` : null
    };
  }
  
  const matchWithoutSource = prompt.match(/\b(?:extract|find|get|look up)\s+(.+)$/i);
  if (matchWithoutSource) {
    const targetField = normalizeSearchQuery(matchWithoutSource[1]);
    return {
      targetField,
      sourceEntity: null,
      domainTarget: null,
      clarificationNeeded: true,
      clarificationReason: `Please specify where to extract the information from.`
    };
  }
  
  return null;
};

const buildInfoExtractionTask = (
  intent: { targetField: string; sourceEntity: string | null; domainTarget: string | null; clarificationNeeded: boolean; clarificationReason: string | null },
  selectionContext: string,
): BrowserOperatorTaskCompilation => {
  const { targetField, sourceEntity, domainTarget, clarificationNeeded, clarificationReason } = intent;
  const searchQuery = domainTarget ? `site:${domainTarget} ${targetField}` : sourceEntity ? `${sourceEntity} ${targetField}` : targetField;

  const steps: BrowserTaskStepDefinition[] = clarificationNeeded ? [] : [
    buildSearchQueryStep(
      'search-query',
      'Open search results',
      domainTarget
        ? 'Open Google results constrained to the requested target domain.'
        : 'Open Google results for the requested information.',
      'google',
      searchQuery,
      domainTarget ? buildGoogleSiteSearchUrl(domainTarget, targetField) : buildGoogleSearchUrl(searchQuery),
      'The browser is on the requested search results page.',
      buildPageCueVerification('google-results'),
    ),
    buildInspectPageStep(
      'inspect-page',
      'Inspect search results',
      'Read the visible search results before selecting a likely target page.',
      'review-results-page',
      buildPageCueVerification('google-results'),
      'The browser still shows the search results page.',
    ),
    buildRankResultsStep(
      'rank-results',
      'Rank visible results',
      'Rank the visible results against the requested information target.',
      selectionContext,
    ),
    buildSelectResultStep(
      'select-result',
      'Select the best visible result',
      'Use the strongest visible result as the next browser target.',
    ),
    buildOpenResultStep(
      'open-result',
      'Open the selected page',
      'Open the selected result page to inspect the requested information.',
      'web',
    ),
    buildVerifyResultStep(
      'verify-result',
      'Verify the target page opened',
      'Confirm that the browser reached the target page for information extraction.',
      domainTarget
        ? `The browser is on ${domainTarget}.`
        : 'The browser moved away from the search results page to a target page.',
      buildPageCueVerification(domainTarget ? 'target-domain-page' : 'opened-result', {
        expectedDomain: domainTarget,
        requireUrlChange: true,
      }),
      'open-result',
    ),
    buildInspectPageStep(
      'inspect-target-page',
      'Inspect the target page',
      'Read the target page before extracting the requested information.',
      'review-target-page',
      buildPageCueVerification(domainTarget ? 'target-domain-page' : 'opened-result', {
        expectedDomain: domainTarget,
      }),
      'The browser is on the target page that will be used for extraction.',
    ),
    buildExtractInfoStep(
      'extract-info',
      'Extract the requested information',
      'Extract a compact targeted answer from the current page.',
      'targeted-info',
      targetField,
      3,
      1,
    ),
  ];

  return buildBrowserTaskBase(
    `Extract information for "${targetField}"`,
    sourceEntity
      ? `Find ${quoteBrowserText(targetField) ?? targetField} for ${sourceEntity} and extract a compact answer`
      : domainTarget
        ? `Find ${quoteBrowserText(targetField) ?? targetField} on ${domainTarget} and extract a compact answer`
        : `Find ${quoteBrowserText(targetField) ?? targetField} and extract a compact answer from the opened page`,
    targetField,
    selectionContext,
    'web',
    'extract_info',
    [
      `go to ${domainTarget ? buildGoogleSiteSearchUrl(domainTarget, targetField) : buildGoogleSearchUrl(searchQuery)}`,
      'read current browser page',
      'click text=<best visible result>',
    ],
    steps,
    {
      targetDomain: domainTarget,
      constraints: [domainTarget ? `Stay on ${domainTarget}.` : null].filter(Boolean) as string[],
      assumptions: ['Visible page cues and page text are sufficient for a compact extracted answer.'],
      familyKind: 'structured_extraction',
      blockedReason: clarificationReason,
      missingRequirements: clarificationNeeded ? ['source_entity'] : [],
      familyIntent: {
        familyKind: 'structured_extraction',
        normalizedGoal: `Find and extract ${targetField}`,
        familyConstraints: [],
        effectExpectations: ['ReadOnly'] as any[],
        stopBoundaries: [],
        clarificationNeeded,
        clarificationReason,
      }
    },
  );
};

const extractFormIntent = (prompt: string) => {
  const match = prompt.match(/\b(?:fill|submit|complete)\b.*?\b(?:form|application|contact)\b(?:\s+(?:with|using)\s+(.+))?/i);
  if (!match) return null;
  
  const domainTarget = extractPromptDomain(prompt);
  const stopBeforeSubmit = /\b(?:stop before|pause before|don't|do not)\s+(?:submit|submitting)\b/i.test(prompt);
  const fieldsClause = match[1] ? match[1].replace(/\b(?:on|at)\s+[a-z0-9.-]+\b/i, '').trim() : '';
  
  const clarificationNeeded = !domainTarget && !/\b(?:this|current)\s+form\b/i.test(prompt);
  const clarificationReason = clarificationNeeded ? 'Please specify the website or domain containing the form.' : null;
  
  return {
    fieldsClause,
    domainTarget,
    stopBeforeSubmit,
    clarificationNeeded,
    clarificationReason
  };
};

const extractFileOpIntent = (prompt: string) => {
  const match = prompt.match(/\b(?:upload|download)\b\s+(.+?)(?:\s+(?:to|from|on)\s+([a-z0-9.-]+))?$/i);
  if (!match) return null;
  
  const fileTarget = normalizeSearchQuery(match[1]);
  let domainTarget = match[2] ? extractDomainFromValue(match[2]) || extractPromptDomain(match[2]) : null;
  if (!domainTarget) domainTarget = extractPromptDomain(prompt);
  
  const isUpload = /\bupload\b/i.test(prompt);
  const stopBeforeSubmit = /\b(?:stop before|pause before|don't|do not)\s+(?:submit|submitting)\b/i.test(prompt);
  
  const clarificationNeeded = !domainTarget && !/\b(?:this|current)\s+(?:site|page)\b/i.test(prompt);
  const clarificationReason = clarificationNeeded ? `Please specify the website or domain to ${isUpload ? 'upload to' : 'download from'}.` : null;
  
  return {
    fileTarget,
    domainTarget,
    isUpload,
    stopBeforeSubmit,
    clarificationNeeded,
    clarificationReason
  };
};

const buildFormFillTask = (
  intent: { fieldsClause: string; domainTarget: string | null; stopBeforeSubmit: boolean; clarificationNeeded: boolean; clarificationReason: string | null },
  query: string,
  selectionContext: string,
): BrowserOperatorTaskCompilation => {
  const { fieldsClause, domainTarget, stopBeforeSubmit, clarificationNeeded, clarificationReason } = intent;
  
  const steps: BrowserTaskStepDefinition[] = clarificationNeeded ? [] : [
    buildNavigateStep(
      'navigate',
      'Open target page',
      'Open the page containing the form.',
      domainTarget ? `https://${domainTarget}` : 'about:blank',
      'The browser is on the target page.',
      buildPageCueVerification('target-domain-page', { expectedDomain: domainTarget }),
    ),
    {
      key: 'fill-form',
      kind: 'fill-form',
      label: 'Fill form fields',
      description: 'Populate the form fields with the requested data.',
      successCriteria: 'The form fields are populated.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: false,
      approvalReason: null,
      pendingActionSummary: null,
      verification: null,
      params: { source: 'current-page', fields: { _context: fieldsClause } },
    },
    {
      key: 'prepare-submit',
      kind: 'prepare-submit',
      label: 'Prepare submit',
      description: 'Prepare to submit the form.',
      successCriteria: 'The submit button is identified and prepared.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: true,
      approvalReason: 'Form submission requires approval as it may change remote state.',
      pendingActionSummary: 'Ready to submit the form.',
      verification: null,
      params: { actionType: 'browser-click', actionPayload: {} },
    },
    ...(stopBeforeSubmit ? [] : [
      {
        key: 'verify-submit',
        kind: 'verify-submit',
        label: 'Verify submission',
        description: 'Verify the form was submitted successfully.',
        successCriteria: 'Success message or expected navigation occurred.',
        maxAttempts: 1,
        fallbackStepKey: null,
        requiresApproval: false,
        approvalReason: null,
        pendingActionSummary: null,
        verification: buildPageCueVerification('side-effect-result', { expectedDomain: domainTarget }),
        params: { source: 'current-page' },
      } as Extract<BrowserTaskStepDefinition, { kind: 'verify-submit' }>
    ])
  ];

  return buildBrowserTaskBase(
    `Fill form: "${query}"`,
    `Fill and submit a form on ${domainTarget || 'the target page'}`,
    query,
    selectionContext,
    'web',
    'fill_form',
    domainTarget ? [`go to https://${domainTarget}`] : [],
    steps,
    {
      targetDomain: domainTarget,
      familyKind: 'form_fill_submit',
      blockedReason: clarificationReason,
      missingRequirements: clarificationNeeded ? ['domain_target'] : [],
      familyIntent: {
        familyKind: 'form_fill_submit',
        normalizedGoal: `Fill and submit a form on ${domainTarget || 'the target page'}`,
        familyConstraints: [],
        effectExpectations: ['SessionStateChange', 'RemoteWrite'] as any[],
        stopBoundaries: stopBeforeSubmit ? ['before_submit'] : [],
        clarificationNeeded,
        clarificationReason,
      }
    },
  );
};

const buildDownloadUploadTask = (
  intent: { fileTarget: string; domainTarget: string | null; isUpload: boolean; stopBeforeSubmit: boolean; clarificationNeeded: boolean; clarificationReason: string | null },
  query: string,
  selectionContext: string,
): BrowserOperatorTaskCompilation => {
  const { fileTarget, domainTarget, isUpload, stopBeforeSubmit, clarificationNeeded, clarificationReason } = intent;
  
  const steps: BrowserTaskStepDefinition[] = clarificationNeeded ? [] : [
    buildNavigateStep(
      'navigate',
      'Open target page',
      'Open the page for the file operation.',
      domainTarget ? `https://${domainTarget}` : 'about:blank',
      'The browser is on the target page.',
      buildPageCueVerification('target-domain-page', { expectedDomain: domainTarget }),
    ),
    isUpload ? {
      key: 'prepare-upload',
      kind: 'prepare-upload',
      label: 'Prepare upload',
      description: 'Select the file to upload.',
      successCriteria: 'The file input is populated with the target file.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: true,
      approvalReason: 'File upload requires approval.',
      pendingActionSummary: 'Ready to upload the file.',
      verification: null,
      params: { actionType: 'browser-type', actionPayload: {}, fileTarget },
    } : {
      key: 'prepare-download',
      kind: 'prepare-submit', // reuse submit semantics for the click
      label: 'Prepare download',
      description: 'Locate and prepare to click the download link.',
      successCriteria: 'The download link is identified.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: true,
      approvalReason: 'File download requires approval.',
      pendingActionSummary: 'Ready to download the file.',
      verification: null,
      params: { actionType: 'browser-click', actionPayload: {} },
    },
    ...(stopBeforeSubmit ? [] : [
      {
        key: 'verify-file-operation',
        kind: 'verify-file-operation',
        label: 'Verify file operation',
        description: 'Verify the file was uploaded or downloaded successfully.',
        successCriteria: 'The file operation completed.',
        maxAttempts: 1,
        fallbackStepKey: null,
        requiresApproval: false,
        approvalReason: null,
        pendingActionSummary: null,
        verification: null,
        params: { operationType: isUpload ? 'upload' : 'download' },
      } as Extract<BrowserTaskStepDefinition, { kind: 'verify-file-operation' }>
    ])
  ];

  return buildBrowserTaskBase(
    `${isUpload ? 'Upload' : 'Download'} file: "${fileTarget}"`,
    `${isUpload ? 'Upload to' : 'Download from'} ${domainTarget || 'the target page'}`,
    query,
    selectionContext,
    'web',
    isUpload ? 'upload_file' : 'download_file',
    domainTarget ? [`go to https://${domainTarget}`] : [],
    steps,
    {
      targetDomain: domainTarget,
      familyKind: 'download_upload',
      blockedReason: clarificationReason,
      missingRequirements: clarificationNeeded ? ['domain_target'] : [],
      familyIntent: {
        familyKind: 'download_upload',
        normalizedGoal: `${isUpload ? 'Upload to' : 'Download from'} ${domainTarget || 'the target page'}`,
        familyConstraints: [],
        effectExpectations: [isUpload ? 'UploadFile' : 'DownloadFile'] as any[],
        stopBoundaries: stopBeforeSubmit ? ['before_submit'] : [],
        clarificationNeeded,
        clarificationReason,
      }
    },
  );
};

export const buildBrowserTaskCompilation = (
  site: BrowserTaskSourceSite,
  goal: BrowserTaskSourceGoal,
  query: string,
  selectionContext: string,
  options: { targetDomain?: string | null; constraints?: string[]; assumptions?: string[] } = {},
): BrowserOperatorTaskCompilation | null => {
  if (site === 'google' && goal === 'search') {
    return buildGoogleSearchTask(query, selectionContext);
  }

  if (site === 'youtube' && (goal === 'search' || goal === 'open_best_result' || goal === 'play_video')) {
    return buildYouTubeSearchTask(query, selectionContext, goal);
  }

  if (site === 'shopping' && goal === 'compare_options') {
    const rawIntent = compileShoppingIntent(query);
    // When built via API / buildBrowserTaskCompilation directly rather than natural language
    if (options.targetDomain) {
      rawIntent.domainTarget = options.targetDomain;
    }
    return buildShoppingTask(rawIntent, selectionContext);
  }

  if (site === 'web' && goal === 'extract_info') {
    return buildInfoExtractionTask({
      targetField: query,
      sourceEntity: options.targetDomain || null,
      domainTarget: options.targetDomain || null,
      clarificationNeeded: false,
      clarificationReason: null,
    }, selectionContext);
  }

  if (site === 'web' && goal === 'fill_form') {
    return buildFormFillTask({
      fieldsClause: '',
      domainTarget: options.targetDomain || null,
      stopBeforeSubmit: false,
      clarificationNeeded: false,
      clarificationReason: null,
    }, query, selectionContext);
  }

  if (site === 'web' && (goal === 'upload_file' || goal === 'download_file')) {
    return buildDownloadUploadTask({
      fileTarget: query,
      domainTarget: options.targetDomain || null,
      isUpload: goal === 'upload_file',
      stopBeforeSubmit: false,
      clarificationNeeded: false,
      clarificationReason: null,
    }, query, selectionContext);
  }

  return null;
};

const normalizeLeadingTokens = (value: string) => {
  const normalized = normalizeWhitespace(value);
  if (!normalized) {
    return '';
  }
  const tokens = normalized.split(' ');
  if (tokens.length > 0) {
    const replacement = LEADING_TOKEN_CORRECTIONS.get(tokens[0].toLowerCase());
    if (replacement) {
      tokens[0] = replacement;
    }
  }
  return tokens.join(' ');
};

const normalizeLookupKey = (value: string) => normalizeWhitespace(unquote(trimTrailingNoise(value))).toLowerCase();

const splitBrowserClauses = (value: string) =>
  normalizeWhitespace(value)
    .split(BROWSER_CLAUSE_SPLIT)
    .map((clause) => trimTrailingNoise(clause))
    .filter(Boolean);

const isSelectorLikelyExact = (value: string) => {
  const selector = value.trim();
  if (!selector) {
    return false;
  }
  if (selector.startsWith('text=')) {
    return true;
  }
  if (/[#.[\]:=>+~]/.test(selector)) {
    return true;
  }
  if (
    /^(html|body|main|header|footer|nav|section|article|div|span|button|a|input|textarea|select|form|img|svg|h[1-6]|p)$/i.test(
      selector,
    )
  ) {
    return true;
  }
  return false;
};

const isAmbiguousClickRequest = (rawPrompt: string) => {
  const normalized = normalizeLeadingTokens(trimTrailingNoise(rawPrompt));
  if (!/^click\s+/i.test(normalized)) {
    return false;
  }
  const selector = normalized.replace(/^click\s+/i, '').trim();
  if (!selector) {
    return true;
  }
  if (isSelectorLikelyExact(selector)) {
    return false;
  }
  if (/^(the|a|an)\b/i.test(selector)) {
    return true;
  }
  return /\bthing\b/i.test(selector);
};

const isOneEditOrTranspositionAway = (input: string, target: string) => {
  if (input === target) {
    return true;
  }

  const inputLength = input.length;
  const targetLength = target.length;
  if (Math.abs(inputLength - targetLength) > 1) {
    return false;
  }

  if (inputLength === targetLength) {
    const mismatches: number[] = [];
    for (let index = 0; index < inputLength; index += 1) {
      if (input[index] !== target[index]) {
        mismatches.push(index);
        if (mismatches.length > 2) {
          return false;
        }
      }
    }
    if (mismatches.length === 1) {
      return true;
    }
    if (mismatches.length === 2) {
      const [left, right] = mismatches;
      return input[left] === target[right] && input[right] === target[left];
    }
    return false;
  }

  const shorter = inputLength < targetLength ? input : target;
  const longer = inputLength < targetLength ? target : input;
  let shorterIndex = 0;
  let longerIndex = 0;
  let skipped = false;

  while (shorterIndex < shorter.length && longerIndex < longer.length) {
    if (shorter[shorterIndex] === longer[longerIndex]) {
      shorterIndex += 1;
      longerIndex += 1;
      continue;
    }
    if (skipped) {
      return false;
    }
    skipped = true;
    longerIndex += 1;
  }

  return true;
};

const destinationAliasLookup = new Map<string, DestinationEntry>();
for (const entry of DESTINATION_ENTRIES) {
  [...entry.aliases]
    .sort((left, right) => right.length - left.length)
    .forEach((alias) => {
      destinationAliasLookup.set(normalizeLookupKey(alias), entry);
    });
}

const resolveKnownDestinationEntry = (rawDestination: string): DestinationEntry | null => {
  const normalized = normalizeLookupKey(rawDestination);
  if (!normalized) {
    return null;
  }

  const exact = destinationAliasLookup.get(normalized);
  if (exact) {
    return exact;
  }

  const matches = [...destinationAliasLookup.entries()]
    .filter(([alias]) => isOneEditOrTranspositionAway(normalized, alias))
    .map(([, entry]) => entry);

  const unique = [...new Map(matches.map((entry) => [entry.url, entry])).values()];
  return unique.length === 1 ? unique[0] : null;
};

const resolveDestinationUrl = (rawDestination: string) => {
  const destination = unquote(trimTrailingNoise(rawDestination));
  if (!destination) {
    return null;
  }

  const knownDestination = resolveKnownDestinationEntry(destination);
  if (knownDestination) {
    return knownDestination.url;
  }

  if (looksLikeUrlOrDomain(destination)) {
    return toAbsoluteUrl(destination);
  }

  return null;
};

const compileDestinationCommand = (rawDestination: string): string | null => {
  const url = resolveDestinationUrl(rawDestination);
  return url ? `go to ${url}` : null;
};

const isGoogleUrl = (value: string | null) => (value ? value.includes('google.com') : false);
const isYouTubeUrl = (value: string | null) => (value ? value.includes('youtube.com') : false);

const normalizeSearchQuery = (rawQuery: string) =>
  trimTrailingNoise(unquote(rawQuery))
    .replace(/^(?:for|about)\s+/i, '')
    .trim();

const normalizeSelectionContext = (rawValue: string) => normalizeWhitespace(rawValue);

const isReadCurrentPagePrompt = (value: string) => {
  const normalized = normalizeLeadingTokens(value).toLowerCase();
  return (
    normalized === 'read this page' ||
    normalized === 'read the page' ||
    normalized === 'read page' ||
    normalized === 'read current page' ||
    /^what(?:'s|\?s|s| is) on this page$/i.test(normalized)
  );
};

const isBrowserLikePrompt = (rawPrompt: string) => {
  const normalized = normalizeLeadingTokens(trimTrailingNoise(rawPrompt)).toLowerCase();
  return /^(open|go|read|what(?:'s|\?s|s| is)|take|screenshot|search|switch|click|google)\b/.test(normalized);
};

const buildSequenceCompilation = (
  commands: string[],
  compiledFromNaturalLanguage: boolean,
  options: { forceSequence?: boolean } = {},
): BrowserIntentCompilation => {
  if (!commands.length) {
    return { kind: 'error', error: 'Invalid browser request: no deterministic browser commands were produced.' };
  }

  if (commands.length === 1 && !options.forceSequence) {
    const parsed = parseBrowserStep(commands[0]);
    if (!parsed) {
      return {
        kind: 'error',
        error: `Failed to compile browser request into a valid deterministic command: "${commands[0]}".`,
      };
    }
    return {
      kind: 'single',
      actionType: parsed.type,
      payload: parsed.payload,
      commands,
      compiledFromNaturalLanguage,
    };
  }

  const parsedSteps: Array<{ raw: string; type: ActionType; payloadTemplate: Record<string, any> }> = [];
  for (const command of commands) {
    const parsed = parseBrowserStepTemplate(command);
    if (!parsed) {
      return {
        kind: 'error',
        error: `Failed to compile browser request into a valid deterministic command: "${command}".`,
      };
    }
    parsedSteps.push({
      raw: command,
      type: parsed.type,
      payloadTemplate: parsed.payloadTemplate,
    });
  }

  return {
    kind: 'sequence',
    actionType: 'browser-run-sequence',
    payload: {
      steps: parsedSteps,
    },
    commands,
    compiledFromNaturalLanguage,
  };
};

const compileExactBrowserSequence = (rawPrompt: string): BrowserIntentCompilation | null => {
  const normalized = normalizeWhitespace(rawPrompt);
  if (!normalized.toLowerCase().startsWith('browser sequence:')) {
    return null;
  }

  const rawSequence = normalized.slice(normalized.indexOf(':') + 1).trim();
  const commands = rawSequence.split(';').map((step) => step.trim()).filter(Boolean);
  if (!commands.length) {
    return { kind: 'error', error: 'Invalid browser sequence: provide at least one step after "browser sequence:".' };
  }
  return buildSequenceCompilation(commands, false, { forceSequence: true });
};

type ClauseContext = {
  currentUrl: string | null;
};

type ClauseCompilation =
  | { commands: string[]; currentUrl: string | null }
  | { error: string }
  | null;

const compileOpenOrGoClause = (clause: string): ClauseCompilation => {
  const normalized = normalizeLeadingTokens(clause);

  if (/^open\s+(?:a\s+)?new tab$/i.test(normalized)) {
    return { commands: ['open new tab'], currentUrl: null };
  }

  const newTabDestinationMatch = normalized.match(/^open\s+(?:a\s+)?new tab\s+and go to\s+(.+)$/i);
  if (newTabDestinationMatch?.[1]) {
    const destinationCommand = compileDestinationCommand(newTabDestinationMatch[1]);
    if (!destinationCommand) {
      return {
        error: `Could not deterministically map browser request "${clause}". Use a full URL/domain or a supported site like google, classroom, chatgpt, youtube, gmail, docs, drive, or calendar.`,
      };
    }
    return {
      commands: ['open new tab', destinationCommand],
      currentUrl: destinationCommand.replace(/^go to /i, ''),
    };
  }

  const openMatch = normalized.match(/^open\s+(.+)$/i);
  if (openMatch?.[1]) {
    const destination = openMatch[1].trim();
    if (/^(?:a\s+)?new tab$/i.test(destination)) {
      return { commands: ['open new tab'], currentUrl: null };
    }
    const destinationCommand = compileDestinationCommand(destination);
    if (!destinationCommand) {
      return {
        error: `Could not deterministically map browser request "${clause}". Use a full URL/domain or a supported site like google, classroom, chatgpt, youtube, gmail, docs, drive, or calendar.`,
      };
    }
    return { commands: [destinationCommand], currentUrl: destinationCommand.replace(/^go to /i, '') };
  }

  const goMatch = normalized.match(/^go\s+(?:to|on)\s+(.+)$/i);
  if (goMatch?.[1]) {
    const destinationCommand = compileDestinationCommand(goMatch[1]);
    if (!destinationCommand) {
      return {
        error: `Could not deterministically map browser request "${clause}". Use a full URL/domain or a supported site like google, classroom, chatgpt, youtube, gmail, docs, drive, or calendar.`,
      };
    }
    return { commands: [destinationCommand], currentUrl: destinationCommand.replace(/^go to /i, '') };
  }

  return null;
};

const compileReadClause = (clause: string): ClauseCompilation => {
  if (isReadCurrentPagePrompt(clause)) {
    return { commands: ['read current browser page'], currentUrl: null };
  }
  return null;
};

const compileScreenshotClause = (clause: string): ClauseCompilation => {
  const normalized = normalizeLeadingTokens(clause).toLowerCase();
  if (
    normalized === 'take a screenshot' ||
    normalized === 'take screenshot' ||
    normalized === 'take a screenshot of the current page' ||
    normalized === 'take screenshot of the current page' ||
    normalized === 'take pic of page' ||
    normalized === 'take a pic of page' ||
    normalized === 'take picture of page' ||
    normalized === 'screenshot it' ||
    normalized === 'screenshot page'
  ) {
    return { commands: ['take screenshot'], currentUrl: null };
  }
  return null;
};

const compileSwitchTabClause = (clause: string): ClauseCompilation => {
  const normalized = normalizeLeadingTokens(clause);
  const match =
    normalized.match(/^switch to\s+(?:the\s+)?tab with\s+(.+)$/i) ??
    normalized.match(/^switch to\s+(?:the\s+)?tab titled\s+(.+)$/i);
  const target = match?.[1] ? trimTrailingNoise(unquote(match[1])) : '';
  if (!target) {
    return null;
  }

  const knownDestination = resolveKnownDestinationEntry(target);
  if (knownDestination) {
    return {
      commands: [`switch to tab with url containing ${knownDestination.host}`],
      currentUrl: null,
    };
  }

  return { commands: [`switch to tab with title ${target}`], currentUrl: null };
};

const compileSearchClause = (clause: string, context: ClauseContext): ClauseCompilation => {
  const normalized = normalizeLeadingTokens(clause);
  const googleMatch =
    normalized.match(/^search up\s+(.+?)(?:\s+on google)?$/i) ??
    normalized.match(/^search\s+(.+?)(?:\s+on google)?$/i) ??
    normalized.match(/^google\s+(.+)$/i);
  const youtubeMatch =
    normalized.match(/^search(?:\s+for)?\s+(.+?)\s+on youtube$/i) ??
    normalized.match(/^search up\s+(.+?)\s+on youtube$/i);

  const query = normalizeSearchQuery(youtubeMatch?.[1] ?? googleMatch?.[1] ?? '');
  if (!query) {
    return null;
  }

  const commands: string[] = [];
  if (youtubeMatch || isYouTubeUrl(context.currentUrl)) {
    if (!isYouTubeUrl(context.currentUrl)) {
      commands.push(`go to ${YOUTUBE_URL}`);
    }
    commands.push(`go to ${buildYouTubeSearchUrl(query)}`);
    return { commands, currentUrl: YOUTUBE_URL };
  }

  commands.push(`go to ${buildGoogleSearchUrl(query)}`);
  return { commands, currentUrl: GOOGLE_URL };
};

const compileNaturalLanguageClause = (clause: string, context: ClauseContext): ClauseCompilation => {
  const trimmed = trimTrailingNoise(clause);
  if (!trimmed) {
    return null;
  }

  const openOrGo = compileOpenOrGoClause(trimmed);
  if (openOrGo) {
    return openOrGo;
  }

  const read = compileReadClause(trimmed);
  if (read) {
    return read;
  }

  const screenshot = compileScreenshotClause(trimmed);
  if (screenshot) {
    return screenshot;
  }

  const search = compileSearchClause(trimmed, context);
  if (search) {
    return search;
  }

  const switchTab = compileSwitchTabClause(trimmed);
  if (switchTab) {
    return switchTab;
  }

  return null;
};

const compileNaturalLanguageSequence = (clauses: string[], rawPrompt: string, options: { forceSequence?: boolean } = {}) => {
  const context: ClauseContext = { currentUrl: null };
  const commands: string[] = [];

  for (const clause of clauses) {
    const compiled = compileNaturalLanguageClause(clause, context);
    if (!compiled) {
      return isBrowserLikePrompt(rawPrompt)
        ? ({
            kind: 'error',
            error: `Could not deterministically map browser request "${rawPrompt.trim()}". Try an exact browser command instead.`,
          } satisfies BrowserIntentCompilation)
        : null;
    }
    if ('error' in compiled) {
      return { kind: 'error', error: compiled.error } satisfies BrowserIntentCompilation;
    }
    commands.push(...compiled.commands);
    if (compiled.currentUrl !== null) {
      context.currentUrl = compiled.currentUrl;
    }
  }

  if (!commands.length) {
    return null;
  }

  return buildSequenceCompilation(commands, true, options);
};

export const compileBrowserIntent = (rawPrompt: string): BrowserIntentCompilation | null => {
  const prompt = normalizeWhitespace(rawPrompt);
  if (!prompt) {
    return null;
  }

  if (NON_BROWSER_PREFIXES.some((pattern) => pattern.test(prompt))) {
    return null;
  }

  if (isAmbiguousClickRequest(prompt)) {
    return {
      kind: 'error',
      error: `Could not deterministically map browser request "${rawPrompt.trim()}". Use an exact selector command like "click text=Sign in" or "click #selector".`,
    };
  }

  const exactSequence = compileExactBrowserSequence(prompt);
  if (exactSequence) {
    return exactSequence;
  }

  const clauses = splitBrowserClauses(prompt);
  if (clauses.length > 1) {
    return compileNaturalLanguageSequence(clauses, rawPrompt, { forceSequence: true });
  }

  const exactStep = parseBrowserStep(prompt);
  if (exactStep) {
    return {
      kind: 'single',
      actionType: exactStep.type,
      payload: exactStep.payload,
      commands: [prompt],
      compiledFromNaturalLanguage: false,
    };
  }

  if (clauses.length === 1) {
    return compileNaturalLanguageSequence(clauses, rawPrompt);
  }

  return null;
};

export const compileBrowserOperatorTask = (rawPrompt: string): BrowserOperatorTaskCompilation | null => {
  const prompt = normalizeWhitespace(rawPrompt);
  if (!prompt || NON_BROWSER_PREFIXES.some((pattern) => pattern.test(prompt))) {
    return null;
  }

  const normalized = normalizeLeadingTokens(prompt);
  const selectionContext = normalizeSelectionContext(rawPrompt);

  const videoQuery = extractVideoQuery(normalized);
  if (videoQuery && /\byoutube\b/i.test(normalized)) {
    const goal: BrowserTaskSourceGoal =
      /\b(play|watch)\b/i.test(normalized) ? 'play_video' : /\b(open)\b/i.test(normalized) ? 'open_best_result' : 'search';
    return buildBrowserTaskCompilation('youtube', goal, videoQuery, selectionContext);
  }

  const fileOpIntent = extractFileOpIntent(prompt);
  if (fileOpIntent) {
    return buildDownloadUploadTask(fileOpIntent, prompt, selectionContext);
  }

  const formIntent = extractFormIntent(prompt);
  if (formIntent) {
    return buildFormFillTask(formIntent, prompt, selectionContext);
  }

  const infoIntent = extractExtractionIntent(prompt);
  if (infoIntent && (infoIntent.domainTarget || /\b(find|extract|get|look up|look for)\b/i.test(normalized))) {
    return buildInfoExtractionTask(infoIntent, selectionContext);
  }

  const shoppingQuery = extractShoppingQuery(prompt);
  if (
    (shoppingQuery && /\b(?:buy|amazon|shopping|add to cart|shoes|brakes|bike|laptop|toothpaste)\b/i.test(normalized)) ||
    /\b(?:buy|amazon|shopping|add to cart)\b/i.test(normalized) ||
    (shoppingQuery && compileShoppingIntent(rawPrompt).hardConstraints.length > 0)
  ) {
    const shoppingIntent = compileShoppingIntent(rawPrompt);
    if (!/\b(?:google|youtube|classroom)\b/i.test(normalized)) {
      if (shoppingIntent.itemQuery) {
        return buildShoppingTask(shoppingIntent, selectionContext);
      }
    }
  }

  const youtubeOpenBestMatch =
    normalized.match(/^find (?:a )?youtube video (?:on|about)\s+(.+?)\s+and open (?:the )?best one$/i) ??
    normalized.match(/^find (?:the )?best youtube video (?:on|about)\s+(.+)$/i);
  if (youtubeOpenBestMatch?.[1]) {
    const query = normalizeSearchQuery(youtubeOpenBestMatch[1]);
    if (!query) {
      return null;
    }
    return buildBrowserTaskCompilation('youtube', 'open_best_result', query, selectionContext);
  }

  const youtubeSearchMatch =
    normalized.match(/^go to youtube and search(?:\s+for)?\s+(.+)$/i) ??
    normalized.match(/^open youtube and search(?:\s+for)?\s+(.+)$/i) ??
    normalized.match(/^search(?:\s+for)?\s+(.+?)\s+on youtube$/i) ??
    normalized.match(/^search up\s+(.+?)\s+on youtube$/i);
  if (youtubeSearchMatch?.[1]) {
    const query = normalizeSearchQuery(youtubeSearchMatch[1]);
    if (!query) {
      return null;
    }
    return buildBrowserTaskCompilation('youtube', 'search', query, selectionContext);
  }

  const googleSearchMatch =
    normalized.match(/^open google and search(?:\s+for)?\s+(.+)$/i) ??
    normalized.match(/^search up\s+(.+?)(?:\s+on google)?$/i) ??
    normalized.match(/^search(?:\s+for)?\s+(.+?)(?:\s+on google)?$/i);
  if (googleSearchMatch?.[1]) {
    const query = normalizeSearchQuery(googleSearchMatch[1]);
    if (!query) {
      return null;
    }
    return buildBrowserTaskCompilation('google', 'search', query, selectionContext);
  }

  return null;
};

export const isLikelyHighLevelBrowserTaskPrompt = (rawPrompt: string) => {
  const prompt = normalizeWhitespace(rawPrompt);
  if (!prompt || NON_BROWSER_PREFIXES.some((pattern) => pattern.test(prompt))) {
    return false;
  }

  const normalized = normalizeLeadingTokens(trimTrailingNoise(prompt));
  if (!normalized) {
    return false;
  }

  if (compileExactBrowserSequence(normalized) || parseBrowserStep(normalized) || isAmbiguousClickRequest(normalized)) {
    return false;
  }

  if (
    /^(?:what is|what are|who is|who are|when is|when did|why is|why does|how many|define|summarize|summarise)\b/i.test(
      normalized,
    )
  ) {
    return false;
  }

  return /\b(find|look up|look for|extract|get|compare|open|watch|video|videos|tutorial|course|teach|teaches|learning|learn|guide|best one|best video|beginner|beginner-friendly|buy|purchase|order|amazon|checkout)\b/i.test(
    normalized,
  );
};

export const compileNormalizedBrowserOperatorTask = (
  task: NormalizedBrowserIntentTask,
  selectionContext?: string,
): BrowserOperatorTaskCompilation | null => {
  const query = normalizeSearchQuery(task.query);
  if (!query) {
    return null;
  }

  const nextSelectionContext = normalizeSelectionContext(selectionContext || task.query);
  if (task.site === 'youtube' && task.goal === 'open_best_result') {
    return buildBrowserTaskCompilation('youtube', 'open_best_result', query, nextSelectionContext);
  }

  if (task.site === 'youtube' && task.goal === 'search') {
    return buildBrowserTaskCompilation('youtube', 'search', query, nextSelectionContext);
  }

  if (task.site === 'google' && task.goal === 'search') {
    return buildBrowserTaskCompilation('google', 'search', query, nextSelectionContext);
  }

  return null;
};
