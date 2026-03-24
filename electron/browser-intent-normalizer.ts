import type {
  BrowserIntentNormalizationOutcome,
  BrowserIntentNormalizationReason,
  BrowserIntentNormalizerProvider,
  NormalizedBrowserIntentTask,
} from '@/types/mvp';

type BrowserIntentNormalizerConfig = {
  baseUrl: string;
  timeoutMs: number;
};

const DEFAULT_TIMEOUT_MS = 4000;
const MIN_ACCEPTED_CONFIDENCE = 0.75;
const VALID_REASONS = new Set<BrowserIntentNormalizationReason>([
  'not-configured',
  'privacy-mode',
  'timeout',
  'provider-error',
  'backend-unavailable',
  'backend-timeout',
  'invalid-response',
  'invalid-json',
  'invalid-schema',
  'low-confidence',
  'not-browser',
  'unsupported-task',
  'needs-clarification',
]);

const trimText = (value: unknown) => String(value ?? '').trim();

const buildOutcome = (
  status: BrowserIntentNormalizationOutcome['status'],
  reason: BrowserIntentNormalizationReason | null,
  meta: { provider?: BrowserIntentNormalizerProvider | null; model?: string | null } = {},
  task?: NormalizedBrowserIntentTask,
): BrowserIntentNormalizationOutcome => ({
  status,
  provider: meta.provider ?? null,
  model: meta.model ?? null,
  reason,
  ...(task ? { task } : {}),
});

const parseTimeoutMs = (value: string | undefined) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_TIMEOUT_MS;
  }
  return Math.max(1000, Math.min(15000, Math.round(parsed)));
};

export const loadNormalizerConfigFromEnv = (): BrowserIntentNormalizerConfig | null => {
  const baseUrlRaw = trimText(process.env.FORGE_BROWSER_INTENT_NORMALIZER_BASE_URL);
  if (!baseUrlRaw) {
    return null;
  }

  try {
    const url = new URL(baseUrlRaw);
    return {
      baseUrl: url.toString().replace(/\/+$/, ''),
      timeoutMs: parseTimeoutMs(process.env.FORGE_BROWSER_INTENT_NORMALIZER_TIMEOUT_MS),
    };
  } catch {
    return null;
  }
};

const validateNormalizedTask = (
  candidate: unknown,
  meta: { provider: BrowserIntentNormalizerProvider; model: string },
): BrowserIntentNormalizationOutcome => {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return buildOutcome('rejected', 'invalid-schema', meta);
  }

  const taskCandidate = candidate as Record<string, unknown>;
  const kind = trimText(taskCandidate.kind).toLowerCase();
  const shouldUseBrowser = taskCandidate.shouldUseBrowser === true;
  if (kind !== 'browser_task' || !shouldUseBrowser) {
    return buildOutcome('rejected', 'not-browser', meta);
  }

  const site = trimText(taskCandidate.site).toLowerCase();
  const goal = trimText(taskCandidate.goal).toLowerCase();
  const query = trimText(taskCandidate.query).replace(/\s+/g, ' ');
  const audienceRaw = taskCandidate.audience === null ? null : trimText(taskCandidate.audience).toLowerCase();
  const audience =
    audienceRaw === 'beginner' || audienceRaw === 'general'
      ? audienceRaw
      : null;
  const needsClarification = taskCandidate.needsClarification === true;
  const clarificationReason =
    taskCandidate.clarificationReason === null ? null : trimText(taskCandidate.clarificationReason);
  const confidence = Number(taskCandidate.confidence);
  const rawIntentTags: unknown[] = Array.isArray(taskCandidate.intentTags) ? taskCandidate.intentTags : [];
  const intentTags = rawIntentTags
    .reduce((tags: string[], tag: unknown) => {
      const normalizedTag = trimText(tag).toLowerCase();
      if (normalizedTag && !tags.includes(normalizedTag)) {
        tags.push(normalizedTag);
      }
      return tags;
    }, [] as string[])
    .slice(0, 8);

  if ((site !== 'youtube' && site !== 'google') || (goal !== 'search' && goal !== 'open_best_result') || !query) {
    return buildOutcome('rejected', 'invalid-schema', meta);
  }
  if (needsClarification) {
    return buildOutcome('rejected', 'needs-clarification', meta);
  }
  if (!Number.isFinite(confidence) || confidence < MIN_ACCEPTED_CONFIDENCE) {
    return buildOutcome('rejected', 'low-confidence', meta);
  }
  if (site === 'google' && goal === 'open_best_result') {
    return buildOutcome('rejected', 'unsupported-task', meta);
  }

  return buildOutcome('accepted', null, meta, {
    kind: 'browser_task',
    shouldUseBrowser: true,
    site: site as NormalizedBrowserIntentTask['site'],
    goal: goal as NormalizedBrowserIntentTask['goal'],
    query,
    audience,
    intentTags,
    needsClarification: false,
    clarificationReason,
    confidence,
  });
};

const validateBackendOutcome = (payload: unknown): BrowserIntentNormalizationOutcome => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return buildOutcome('error', 'invalid-response');
  }

  const candidate = payload as Record<string, unknown>;
  const status = trimText(candidate.status).toLowerCase();
  const provider = trimText(candidate.provider).toLowerCase() === 'openai' ? 'openai' : null;
  const model = trimText(candidate.model) || null;
  const reasonRaw = candidate.reason === null ? null : trimText(candidate.reason);
  const reason = reasonRaw && VALID_REASONS.has(reasonRaw as BrowserIntentNormalizationReason)
    ? (reasonRaw as BrowserIntentNormalizationReason)
    : null;

  if (status === 'accepted') {
    if (!provider || !model) {
      return buildOutcome('error', 'invalid-response');
    }
    return validateNormalizedTask(candidate.task, { provider, model });
  }

  if (status === 'rejected' || status === 'disabled' || status === 'error') {
    if (!reason) {
      return buildOutcome('error', 'invalid-response');
    }
    return buildOutcome(status, reason, { provider, model });
  }

  return buildOutcome('error', 'invalid-response');
};

export const normalizeBrowserIntent = async (prompt: string): Promise<BrowserIntentNormalizationOutcome> => {
  const config = loadNormalizerConfigFromEnv();
  if (!config) {
    return buildOutcome('disabled', 'not-configured');
  }

  const normalizedPrompt = trimText(prompt);
  if (!normalizedPrompt) {
    return buildOutcome('rejected', 'invalid-schema');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const endpoint = `${config.baseUrl}/normalize-intent`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({ prompt: normalizedPrompt }),
    });

    const rawBody = await response.text();
    if (!rawBody) {
      return buildOutcome('error', 'invalid-response');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return buildOutcome('error', 'invalid-response');
    }

    const outcome = validateBackendOutcome(parsed);
    if (!response.ok && outcome.status === 'error' && outcome.reason === 'invalid-response') {
      return buildOutcome('error', 'backend-unavailable');
    }
    return outcome;
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return buildOutcome('error', 'backend-timeout');
    }
    return buildOutcome('error', 'backend-unavailable');
  } finally {
    clearTimeout(timeout);
  }
};
