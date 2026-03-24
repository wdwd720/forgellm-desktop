import type { BrowserStepType } from '@/types/mvp';

export interface ParsedBrowserStep {
  type: BrowserStepType;
  payload: Record<string, any>;
}

export interface ParsedBrowserStepTemplate {
  type: BrowserStepType;
  payloadTemplate: Record<string, any>;
}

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

const toAbsoluteBrowserUrl = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const parseTimeoutMs = (value: string | undefined, fallback = 5000) => {
  const parsed = value ? Number.parseInt(value, 10) : fallback;
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const finalizeBrowserStepPayload = (
  type: BrowserStepType,
  payloadTemplate: Record<string, any> = {},
): Record<string, any> => {
  const template =
    payloadTemplate && typeof payloadTemplate === 'object' && !Array.isArray(payloadTemplate) ? payloadTemplate : {};

  if (type === 'browser-new-tab') {
    const rawUrl = typeof template.url === 'string' ? unquote(template.url) : '';
    const url = toAbsoluteBrowserUrl(rawUrl);
    return url ? { url } : {};
  }

  if (type === 'browser-go-to-url' || type === 'browser-navigate') {
    const rawUrl = typeof template.url === 'string' ? unquote(template.url) : '';
    const url = toAbsoluteBrowserUrl(rawUrl);
    if (!url) {
      throw new Error(`Missing URL for ${type}.`);
    }
    return { url };
  }

  if (type === 'browser-wait-for-url') {
    const rawUrl = typeof template.url === 'string' ? unquote(template.url) : '';
    const rawUrlContains = typeof template.urlContains === 'string' ? unquote(template.urlContains) : '';
    const timeoutMs = Number.isFinite(template.timeoutMs) ? Number(template.timeoutMs) : 5000;

    if ((rawUrl ? 1 : 0) + (rawUrlContains ? 1 : 0) !== 1) {
      throw new Error('browser-wait-for-url requires exactly one of "url" or "urlContains".');
    }

    if (rawUrl) {
      const url = toAbsoluteBrowserUrl(rawUrl);
      if (!url) {
        throw new Error('browser-wait-for-url requires a non-empty "url".');
      }
      return { url, timeoutMs };
    }

    return { urlContains: rawUrlContains, timeoutMs };
  }

  return { ...template };
};

export const parseBrowserStepTemplate = (rawCommand: string): ParsedBrowserStepTemplate | null => {
  const command = rawCommand.trim();
  const lower = command.toLowerCase();
  if (!command) {
    return null;
  }

  if (lower === 'open new tab') {
    return { type: 'browser-new-tab', payloadTemplate: {} };
  }
  if (lower.startsWith('open new tab ')) {
    const rawUrl = command.replace(/^open new tab /i, '').trim();
    return { type: 'browser-new-tab', payloadTemplate: rawUrl ? { url: unquote(rawUrl) } : {} };
  }
  if (lower.startsWith('go to ')) {
    const rawUrl = command.replace(/^go to /i, '').trim();
    return rawUrl ? { type: 'browser-go-to-url', payloadTemplate: { url: unquote(rawUrl) } } : null;
  }
  if (lower.startsWith('open browser ') || lower.startsWith('browse ') || lower.startsWith('navigate to ')) {
    const rawUrl = command.replace(/^(open browser|browse|navigate to) /i, '').trim();
    return rawUrl ? { type: 'browser-go-to-url', payloadTemplate: { url: unquote(rawUrl) } } : null;
  }
  if (
    lower.startsWith('read current browser page') ||
    lower.startsWith('read browser page') ||
    lower.startsWith('read current page')
  ) {
    return { type: 'browser-read-page', payloadTemplate: {} };
  }
  if (lower.startsWith('click selector ')) {
    const selector = command.replace(/^click selector /i, '').trim();
    return selector ? { type: 'browser-click', payloadTemplate: { selector: unquote(selector) } } : null;
  }
  if (lower.startsWith('click ')) {
    const selector = command.replace(/^click /i, '').trim();
    return selector ? { type: 'browser-click', payloadTemplate: { selector: unquote(selector) } } : null;
  }
  if (lower.startsWith('type ')) {
    const quotedMatch = command.match(/^type\s+["']([\s\S]*?)["']\s+into\s+(.+)$/i);
    const looseMatch = command.match(/^type\s+(.+?)\s+into\s+(.+)$/i);
    const text = quotedMatch?.[1] ?? looseMatch?.[1];
    const selector = quotedMatch?.[2] ?? looseMatch?.[2];
    if (text && selector) {
      return {
        type: 'browser-type',
        payloadTemplate: { selector: unquote(selector), text },
      };
    }
    return null;
  }
  if (lower.startsWith('clear ')) {
    const selector = command.replace(/^clear /i, '').trim();
    return selector ? { type: 'browser-clear-field', payloadTemplate: { selector: unquote(selector) } } : null;
  }
  if (lower === 'press enter') {
    return { type: 'browser-press-key', payloadTemplate: { key: 'Enter' } };
  }
  if (lower.startsWith('press key ')) {
    const key = command.replace(/^press key /i, '').trim();
    return { type: 'browser-press-key', payloadTemplate: { key: key || 'Enter' } };
  }
  if (lower.startsWith('press ')) {
    const key = command.replace(/^press /i, '').trim();
    return { type: 'browser-press-key', payloadTemplate: { key: key || 'Enter' } };
  }
  if (lower.startsWith('wait for selector ')) {
    const match = command.match(/^wait for selector\s+(.+?)(?:\s+timeout\s+(\d+))?$/i);
    const selector = match?.[1] ? unquote(match[1]) : '';
    if (!selector) {
      return null;
    }
    return {
      type: 'browser-wait-for-selector',
      payloadTemplate: { selector, timeoutMs: parseTimeoutMs(match?.[2], 5000) },
    };
  }
  if (lower.startsWith('wait for text ')) {
    const quotedMatch = command.match(/^wait for text\s+["']([\s\S]*?)["'](?:\s+timeout\s+(\d+))?$/i);
    const looseMatch = command.match(/^wait for text\s+(.+?)(?:\s+timeout\s+(\d+))?$/i);
    const text = quotedMatch?.[1] ?? looseMatch?.[1]?.trim() ?? '';
    const timeoutRaw = quotedMatch?.[2] ?? looseMatch?.[2];
    if (!text) {
      return null;
    }
    return {
      type: 'browser-wait-for-text',
      payloadTemplate: { text, timeoutMs: parseTimeoutMs(timeoutRaw, 5000) },
    };
  }
  if (lower.startsWith('wait for url containing ')) {
    const quotedMatch = command.match(/^wait for url containing\s+["']([\s\S]*?)["'](?:\s+timeout\s+(\d+))?$/i);
    const looseMatch = command.match(/^wait for url containing\s+(.+?)(?:\s+timeout\s+(\d+))?$/i);
    const token = quotedMatch?.[1] ?? looseMatch?.[1] ?? '';
    const timeoutRaw = quotedMatch?.[2] ?? looseMatch?.[2];
    const urlContains = unquote(token);
    if (!urlContains) {
      return null;
    }
    return {
      type: 'browser-wait-for-url',
      payloadTemplate: { urlContains, timeoutMs: parseTimeoutMs(timeoutRaw, 5000) },
    };
  }
  if (lower.startsWith('wait for url ')) {
    const quotedMatch = command.match(/^wait for url\s+["']([\s\S]*?)["'](?:\s+timeout\s+(\d+))?$/i);
    const looseMatch = command.match(/^wait for url\s+(.+?)(?:\s+timeout\s+(\d+))?$/i);
    const token = quotedMatch?.[1] ?? looseMatch?.[1] ?? '';
    const timeoutRaw = quotedMatch?.[2] ?? looseMatch?.[2];
    const url = unquote(token);
    if (!url) {
      return null;
    }
    return {
      type: 'browser-wait-for-url',
      payloadTemplate: { url, timeoutMs: parseTimeoutMs(timeoutRaw, 5000) },
    };
  }
  if (lower.startsWith('assert selector ')) {
    const selector = command.replace(/^assert selector /i, '').trim();
    return selector ? { type: 'browser-assert-selector', payloadTemplate: { selector: unquote(selector) } } : null;
  }
  if (lower.startsWith('get text ')) {
    const selector = command.replace(/^get text /i, '').trim();
    return selector ? { type: 'browser-get-element-text', payloadTemplate: { selector: unquote(selector) } } : null;
  }
  if (lower === 'take screenshot' || lower === 'screenshot page') {
    return { type: 'browser-screenshot', payloadTemplate: {} };
  }
  if (lower === 'list tabs' || lower === 'list browser tabs') {
    return { type: 'browser-list-tabs', payloadTemplate: {} };
  }
  if (lower.startsWith('switch to tab with title ')) {
    const title = command.replace(/^switch to tab with title /i, '').trim();
    return title ? { type: 'browser-switch-tab', payloadTemplate: { title: unquote(title) } } : null;
  }
  if (lower.startsWith('switch to tab with url containing ')) {
    const urlContains = command.replace(/^switch to tab with url containing /i, '').trim();
    return urlContains ? { type: 'browser-switch-tab', payloadTemplate: { urlContains: unquote(urlContains) } } : null;
  }
  if (lower.startsWith('switch to tab ')) {
    const rawIndex = command.replace(/^switch to tab /i, '').trim();
    const index = Number.parseInt(rawIndex, 10);
    return Number.isFinite(index) ? { type: 'browser-switch-tab', payloadTemplate: { index } } : null;
  }
  if (lower.startsWith('close tab ')) {
    const rawIndex = command.replace(/^close tab /i, '').trim();
    const index = Number.parseInt(rawIndex, 10);
    return Number.isFinite(index) ? { type: 'browser-close-tab', payloadTemplate: { index } } : null;
  }

  return null;
};

export const parseBrowserStep = (rawCommand: string): ParsedBrowserStep | null => {
  const parsed = parseBrowserStepTemplate(rawCommand);
  if (!parsed) {
    return null;
  }

  try {
    return {
      type: parsed.type,
      payload: finalizeBrowserStepPayload(parsed.type, parsed.payloadTemplate),
    };
  } catch {
    return null;
  }
};
