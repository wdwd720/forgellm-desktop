import http from 'node:http';

const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
const DEFAULT_PORT = 8787;
const DEFAULT_TIMEOUT_MS = 4000;
const MIN_ACCEPTED_CONFIDENCE = 0.75;

const browserIntentSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'kind',
    'shouldUseBrowser',
    'site',
    'goal',
    'query',
    'audience',
    'intentTags',
    'needsClarification',
    'clarificationReason',
    'confidence',
  ],
  properties: {
    kind: { type: 'string', enum: ['browser_task', 'not_browser'] },
    shouldUseBrowser: { type: 'boolean' },
    site: { type: 'string', enum: ['youtube', 'google'] },
    goal: { type: 'string', enum: ['search', 'open_best_result'] },
    query: { type: 'string', minLength: 1, maxLength: 200 },
    audience: { type: ['string', 'null'], enum: ['beginner', 'general', null] },
    intentTags: {
      type: 'array',
      items: { type: 'string', minLength: 1, maxLength: 32 },
      minItems: 0,
      maxItems: 8,
    },
    needsClarification: { type: 'boolean' },
    clarificationReason: { type: ['string', 'null'], maxLength: 200 },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
};

const normalizationInstructions = [
  'Normalize the user prompt into a strict browser-task JSON object.',
  'You are only a translator. Do not produce browser steps, commands, explanations, or prose.',
  'If the prompt is not clearly a browser-worthy task, return kind="not_browser" and shouldUseBrowser=false.',
  'Only use site values youtube or google.',
  'Default to site="youtube" when the prompt implies video/tutorial/course/learning content without naming a site.',
  'Use goal="open_best_result" when the user wants a tutorial/video/course opened, otherwise use goal="search".',
  'Keep query concise and executable for search.',
  'Set audience="beginner" when the user implies beginner-friendly learning; otherwise audience="general" or null.',
  'Set needsClarification=true only when the prompt is too ambiguous to safely normalize.',
  'Never invent unsupported sites or goals.',
].join(' ');

const trimText = (value) => String(value ?? '').trim();

const parseInteger = (value, fallback, min, max) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.round(parsed)));
};

const buildOutcome = (status, reason, meta = {}, task) => ({
  status,
  provider: meta.provider ?? null,
  model: meta.model ?? null,
  reason,
  ...(task ? { task } : {}),
});

const buildConfig = () => {
  const apiKey = trimText(process.env.OPENAI_API_KEY);
  const model = trimText(process.env.OPENAI_MODEL);
  return {
    apiKey,
    model,
    port: parseInteger(process.env.NORMALIZER_PORT, DEFAULT_PORT, 1, 65535),
    timeoutMs: parseInteger(process.env.NORMALIZER_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 1000, 15000),
  };
};

const buildStatus = (config) =>
  config.apiKey && config.model
    ? {
        status: 'ready',
        provider: 'openai',
        model: config.model,
        reason: null,
      }
    : {
        status: 'disabled',
        provider: null,
        model: null,
        reason: 'not-configured',
      };

const buildError = (code) => ({
  error: { code },
});

const parseJsonBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
      if (raw.length > 16_000) {
        reject(new Error('Payload too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON.'));
      }
    });
    req.on('error', reject);
  });

const extractOutputText = (payload) => {
  if (typeof payload?.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const output = Array.isArray(payload?.output) ? payload.output : [];
  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const chunk of content) {
      if (typeof chunk?.text === 'string' && chunk.text.trim()) {
        return chunk.text.trim();
      }
    }
  }

  return '';
};

const validateNormalizedTask = (candidate, meta) => {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return buildOutcome('rejected', 'invalid-schema', meta);
  }

  const kind = trimText(candidate.kind).toLowerCase();
  const shouldUseBrowser = candidate.shouldUseBrowser === true;
  if (kind !== 'browser_task' || !shouldUseBrowser) {
    return buildOutcome('rejected', 'not-browser', meta);
  }

  const site = trimText(candidate.site).toLowerCase();
  const goal = trimText(candidate.goal).toLowerCase();
  const query = trimText(candidate.query).replace(/\s+/g, ' ');
  const audienceRaw = candidate.audience === null ? null : trimText(candidate.audience).toLowerCase();
  const audience = audienceRaw === 'beginner' || audienceRaw === 'general' ? audienceRaw : null;
  const needsClarification = candidate.needsClarification === true;
  const clarificationReason = candidate.clarificationReason === null ? null : trimText(candidate.clarificationReason);
  const confidence = Number(candidate.confidence);
  const rawIntentTags = Array.isArray(candidate.intentTags) ? candidate.intentTags : [];
  const intentTags = rawIntentTags
    .reduce((tags, tag) => {
      const normalizedTag = trimText(tag).toLowerCase();
      if (normalizedTag && !tags.includes(normalizedTag)) {
        tags.push(normalizedTag);
      }
      return tags;
    }, [])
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
    site,
    goal,
    query,
    audience,
    intentTags,
    needsClarification: false,
    clarificationReason,
    confidence,
  });
};

const callOpenAI = async (prompt, config) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await fetch(OPENAI_RESPONSES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        input: [
          {
            role: 'system',
            content: [{ type: 'input_text', text: normalizationInstructions }],
          },
          {
            role: 'user',
            content: [{ type: 'input_text', text: prompt }],
          },
        ],
        reasoning: {
          effort: 'minimal',
        },
        max_output_tokens: 400,
        text: {
          verbosity: 'low',
          format: {
            type: 'json_schema',
            name: 'browser_intent_normalization',
            strict: true,
            schema: browserIntentSchema,
          },
        },
      }),
    });

    if (!response.ok) {
      return {
        httpStatus: 502,
        outcome: buildOutcome('error', 'provider-error', { provider: 'openai', model: config.model }),
      };
    }

    const payload = await response.json();
    const outputText = extractOutputText(payload);
    if (!outputText) {
      return {
        httpStatus: 200,
        outcome: buildOutcome('rejected', 'invalid-json', { provider: 'openai', model: config.model }),
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(outputText);
    } catch {
      return {
        httpStatus: 200,
        outcome: buildOutcome('rejected', 'invalid-json', { provider: 'openai', model: config.model }),
      };
    }

    return {
      httpStatus: 200,
      outcome: validateNormalizedTask(parsed, { provider: 'openai', model: config.model }),
    };
  } catch (error) {
    if (error?.name === 'AbortError') {
      return {
        httpStatus: 504,
        outcome: buildOutcome('error', 'timeout', { provider: 'openai', model: config.model }),
      };
    }
    return {
      httpStatus: 502,
      outcome: buildOutcome('error', 'provider-error', { provider: 'openai', model: config.model }),
    };
  } finally {
    clearTimeout(timeout);
  }
};

const writeJson = (res, statusCode, payload) => {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
};

const config = buildConfig();

const server = http.createServer(async (req, res) => {
  const pathname = req.url ? new URL(req.url, 'http://127.0.0.1').pathname : '';

  if (req.method === 'OPTIONS') {
    writeJson(res, 204, {});
    return;
  }

  if (pathname === '/health') {
    if (req.method !== 'GET') {
      writeJson(res, 405, buildError('method_not_allowed'));
      return;
    }

    const status = buildStatus(config);
    writeJson(res, status.status === 'ready' ? 200 : 503, status);
    return;
  }

  if (pathname !== '/normalize-intent') {
    writeJson(res, 404, buildError('not_found'));
    return;
  }

  if (req.method !== 'POST') {
    writeJson(res, 405, buildError('method_not_allowed'));
    return;
  }

  if (!config.apiKey || !config.model) {
    writeJson(res, 503, buildOutcome('disabled', 'not-configured'));
    return;
  }

  let body;
  try {
    body = await parseJsonBody(req);
  } catch {
    writeJson(res, 400, buildOutcome('rejected', 'invalid-schema'));
    return;
  }

  const prompt = trimText(body?.prompt);
  if (!prompt) {
    writeJson(res, 400, buildOutcome('rejected', 'invalid-schema'));
    return;
  }

  const { httpStatus, outcome } = await callOpenAI(prompt, config);
  writeJson(res, httpStatus, outcome);
});

server.listen(config.port, '127.0.0.1', () => {
  console.log(`ForgeLLM normalizer relay listening on http://127.0.0.1:${config.port}`);
});
