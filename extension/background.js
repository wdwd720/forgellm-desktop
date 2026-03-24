// ForgeLLM Extension Background Worker

const BRIDGE_PORT = 31337;
const BRIDGE_URL = `http://127.0.0.1:${BRIDGE_PORT}`;
const OFFSCREEN_DOCUMENT = "offscreen.html";
const OFFSCREEN_JUSTIFICATION = "Keep a local desktop bridge connection alive independent of service worker suspension.";
const ACTION_TIMEOUT_MS = 12000;
const CONTENT_MESSAGE_CHANNEL = "forge-content-action";
const CONTENT_PING_TYPE = "__forge_ping__";
const CONTENT_PING_TIMEOUT_MS = 1500;
const CONTENT_CONTEXT_REBIND_TIMEOUT_MS = 2500;
const ENTER_NAVIGATION_DETECT_TIMEOUT_MS = 1500;
const CONTENT_CONTEXT_INVALIDATED_ERROR = "ForgeLLM content context was invalidated by navigation.";

const ACTION_ALIASES = new Map([
  ["read-page", "read-page"],
  ["browser-read-page", "read-page"],
  ["click", "click"],
  ["browser-click", "click"],
  ["type", "type"],
  ["browser-type", "type"],
  ["clear-field", "clear-field"],
  ["browser-clear-field", "clear-field"],
  ["press-key", "press-key"],
  ["browser-press-key", "press-key"],
  ["wait-for-selector", "wait-for-selector"],
  ["browser-wait-for-selector", "wait-for-selector"],
  ["wait-for-text", "wait-for-text"],
  ["browser-wait-for-text", "wait-for-text"],
  ["assert-selector", "assert-selector"],
  ["browser-assert-selector", "assert-selector"],
  ["get-element-text", "get-element-text"],
  ["browser-get-element-text", "get-element-text"],
  ["list-tabs", "list-tabs"],
  ["browser-list-tabs", "list-tabs"],
  ["switch-tab", "switch-tab"],
  ["browser-switch-tab", "switch-tab"],
  ["close-tab", "close-tab"],
  ["browser-close-tab", "close-tab"],
  ["new-tab", "new-tab"],
  ["browser-new-tab", "new-tab"],
  ["go-to-url", "go-to-url"],
  ["browser-go-to-url", "go-to-url"],
  ["browser-navigate", "go-to-url"],
  ["wait-for-url", "wait-for-url"],
  ["browser-wait-for-url", "wait-for-url"],
  ["screenshot", "screenshot"],
  ["browser-screenshot", "screenshot"],
]);

const TAB_ACTIONS = new Set([
  "list-tabs",
  "switch-tab",
  "close-tab",
  "new-tab",
  "go-to-url",
  "wait-for-url",
  "screenshot",
]);

const CONTENT_ACTIONS = new Set([
  "read-page",
  "click",
  "type",
  "clear-field",
  "press-key",
  "wait-for-selector",
  "wait-for-text",
  "assert-selector",
  "get-element-text",
]);

const RESTRICTED_URL_PREFIXES = [
  "chrome://",
  "edge://",
  "about:",
  "https://chrome.google.com/webstore/",
  "https://microsoftedge.microsoft.com/addons/",
];

async function reportResult(actionId, type, result, error = null) {
  try {
    await fetch(`${BRIDGE_URL}/result`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionId, type, result, error }),
    });
  } catch (err) {
    console.warn("Failed to report result to ForgeLLM bridge", err);
  }
}

function errorMessage(err) {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err?.message === "string" && err.message) {
    return err.message;
  }
  return String(err || "Unknown extension error.");
}

function toAbsoluteUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return "";
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function normalizeActionType(rawType) {
  const token = String(rawType || "").trim();
  if (!token) {
    return null;
  }
  return ACTION_ALIASES.get(token) || null;
}

function toTabDescriptor(tab) {
  const index = Number.isFinite(tab?.index) ? tab.index + 1 : 1;
  return {
    index,
    targetId: `tab-${index}`,
    title: tab?.title || "",
    url: tab?.url || "",
    isActive: Boolean(tab?.active),
  };
}

function isRestrictedUrl(url) {
  if (!url) {
    return true;
  }
  return RESTRICTED_URL_PREFIXES.some((prefix) => String(url).startsWith(prefix));
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRecoverableContentChannelError(err) {
  const message = errorMessage(err).toLowerCase();
  return (
    message.includes("receiving end does not exist") ||
    message.includes("message port closed before a response was received") ||
    message.includes("message channel is closed") ||
    message.includes("moved into back/forward cache") ||
    message.includes("frame was removed") ||
    message.includes("frame with id") ||
    message.includes("timed out waiting for content-script response") ||
    message.includes(CONTENT_CONTEXT_INVALIDATED_ERROR.toLowerCase())
  );
}

async function withTimeout(promise, timeoutMs, label) {
  let timeout = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error(`Timed out handling extension action "${label}" within ${timeoutMs}ms.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function resolveActionTimeoutMs(type, payload) {
  const requestedTimeout = Number.isFinite(payload?.timeoutMs) ? Number(payload.timeoutMs) : 0;
  if (type === "wait-for-url" || type === "wait-for-selector" || type === "wait-for-text") {
    return Math.max(ACTION_TIMEOUT_MS, requestedTimeout + 3000);
  }
  return ACTION_TIMEOUT_MS;
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs?.[0];
  if (!tab || typeof tab.id !== "number") {
    throw new Error("No active tab found.");
  }
  return tab;
}

async function resolveActionTab(payload) {
  const requestedTabId = Number(payload?.tabId);
  if (Number.isInteger(requestedTabId) && requestedTabId > 0) {
    try {
      const tab = await chrome.tabs.get(requestedTabId);
      if (!tab || typeof tab.id !== "number") {
        throw new Error(`Target tab ${requestedTabId} is not available.`);
      }
      return tab;
    } catch (err) {
      throw new Error(`Target tab ${requestedTabId} is not available: ${errorMessage(err)}`);
    }
  }
  return await getActiveTab();
}

async function getCurrentWindowTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  if (!tabs || tabs.length === 0) {
    throw new Error("No browser tabs are currently open.");
  }
  return tabs;
}

async function waitForTabReady(tabId, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (tab?.status === "complete") {
      return tab;
    }
    await wait(150);
  }
  throw new Error(`Timed out waiting for tab ${tabId} to finish loading within ${timeoutMs}ms.`);
}

async function injectContentScript(tabId, url) {
  if (isRestrictedUrl(url)) {
    throw new Error(`Cannot inject content script into restricted page: ${url}`);
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
  } catch (err) {
    throw new Error(`Failed to inject content script: ${errorMessage(err)}`);
  }
}

async function sendContentMessage(tabId, request, timeoutMs = 0) {
  if (!timeoutMs || timeoutMs <= 0) {
    return await chrome.tabs.sendMessage(tabId, request);
  }

  let timeout = null;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, request),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error(`Timed out waiting for content-script response within ${timeoutMs}ms.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

async function ensureLiveContentContext(tabId, timeoutMs = CONTENT_CONTEXT_REBIND_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;

  while (Date.now() < deadline) {
    let tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch (err) {
      throw new Error(`Target tab ${tabId} is not available: ${errorMessage(err)}`);
    }

    if (!tab || typeof tab.id !== "number") {
      throw new Error(`Target tab ${tabId} is not available.`);
    }

    if (tab.status === "loading") {
      lastError = new Error(`Tab ${tabId} is still loading.`);
      await wait(150);
      continue;
    }

    if (isRestrictedUrl(tab.url)) {
      throw new Error(`Cannot inject content script into restricted page: ${tab.url}`);
    }

    try {
      const response = await sendContentMessage(
        tabId,
        {
          channel: CONTENT_MESSAGE_CHANNEL,
          type: CONTENT_PING_TYPE,
          payload: {},
        },
        CONTENT_PING_TIMEOUT_MS
      );
      if (response?.error) {
        throw new Error(response.error);
      }
      return tab;
    } catch (err) {
      lastError = err;
      if (!isRecoverableContentChannelError(err)) {
        throw err;
      }
      try {
        await injectContentScript(tabId, tab.url);
      } catch (injectErr) {
        lastError = injectErr;
        if (!isRecoverableContentChannelError(injectErr)) {
          throw injectErr;
        }
      }
      await wait(150);
    }
  }

  if (lastError) {
    throw new Error(`Failed to establish live content context for tab ${tabId}: ${errorMessage(lastError)}`);
  }
  throw new Error(`Timed out waiting for a live content context in tab ${tabId} within ${timeoutMs}ms.`);
}

async function executeContentAction(tab, type, payload) {
  const tabId = tab.id;
  if (typeof tabId !== "number") {
    throw new Error("Active tab is missing an id.");
  }
  const request = {
    channel: CONTENT_MESSAGE_CHANNEL,
    type,
    payload,
  };
  return await sendContentMessage(tabId, request);
}

async function waitForEnterNavigation(tabId, baselineUrl, timeoutMs = ENTER_NAVIGATION_DETECT_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    const currentUrl = String(tab?.url || "");
    if (tab?.status === "loading" || (baselineUrl && currentUrl && currentUrl !== baselineUrl)) {
      await waitForTabReady(tabId, 10000);
      await ensureLiveContentContext(tabId, CONTENT_CONTEXT_REBIND_TIMEOUT_MS);
      return await chrome.tabs.get(tabId);
    }
    await wait(100);
  }
  return await chrome.tabs.get(tabId);
}

function resolveTabByCriteria(tabs, payload) {
  if (Number.isInteger(payload?.index)) {
    const selected = tabs[payload.index - 1];
    if (!selected) {
      throw new Error(`Invalid tab index ${payload.index}. Available tab range is 1-${tabs.length}.`);
    }
    return selected;
  }

  if (typeof payload?.title === "string" && payload.title.trim()) {
    const token = payload.title.trim().toLowerCase();
    const selected = tabs.find((tab) => (tab.title || "").toLowerCase().includes(token));
    if (!selected) {
      throw new Error(`No tab matched title containing "${payload.title}".`);
    }
    return selected;
  }

  if (typeof payload?.urlContains === "string" && payload.urlContains.trim()) {
    const token = payload.urlContains.trim().toLowerCase();
    const selected = tabs.find((tab) => (tab.url || "").toLowerCase().includes(token));
    if (!selected) {
      throw new Error(`No tab matched URL containing "${payload.urlContains}".`);
    }
    return selected;
  }

  throw new Error("Switch tab requires one of: index, title, or urlContains.");
}

async function handleContentBackedAction(type, payload) {
  const resolvedTab = await resolveActionTab(payload);
  if (typeof resolvedTab.id !== "number") {
    throw new Error("Target tab is missing an id.");
  }

  const runAction = async (baselineUrl) => {
    const liveTab = await chrome.tabs.get(resolvedTab.id);
    const response = await executeContentAction(liveTab, type, payload);
    if (response?.error) {
      throw new Error(response.error);
    }
    if (type === "press-key" && String(payload?.key || "").toLowerCase() === "enter") {
      await waitForEnterNavigation(resolvedTab.id, baselineUrl);
    }
    return response;
  };

  const initialTab = await ensureLiveContentContext(resolvedTab.id, CONTENT_CONTEXT_REBIND_TIMEOUT_MS);
  let response;
  try {
    response = await runAction(String(initialTab?.url || ""));
  } catch (err) {
    if (!isRecoverableContentChannelError(err)) {
      throw err;
    }
    const reboundTab = await ensureLiveContentContext(resolvedTab.id, CONTENT_CONTEXT_REBIND_TIMEOUT_MS);
    response = await runAction(String(reboundTab?.url || ""));
  }

  const refreshedTab = await chrome.tabs.get(resolvedTab.id);
  const descriptor = toTabDescriptor(refreshedTab);

  if (type === "read-page" && response?.result) {
    return {
      ...response.result,
      tabId: typeof refreshedTab.id === "number" ? refreshedTab.id : null,
      title: response.result.title || descriptor.title,
      url: response.result.url || descriptor.url,
      targetId: descriptor.targetId,
    };
  }

  const result =
    response?.result && typeof response.result === "object"
      ? response.result
      : { value: response?.result ?? "ok" };

  return {
    ...result,
    tabId: typeof refreshedTab.id === "number" ? refreshedTab.id : null,
    pageTitle: descriptor.title,
    pageUrl: descriptor.url,
    targetId: descriptor.targetId,
  };
}

async function handleListTabs() {
  const tabs = await getCurrentWindowTabs();
  const descriptors = tabs.map(toTabDescriptor);
  const activeTab = descriptors.find((tab) => tab.isActive) || descriptors[0];
  return { tabs: descriptors, activeTab };
}

async function handleSwitchTab(payload) {
  const tabs = await getCurrentWindowTabs();
  const selected = resolveTabByCriteria(tabs, payload);
  if (typeof selected.id !== "number") {
    throw new Error("Selected tab is missing an id.");
  }

  await chrome.tabs.update(selected.id, { active: true });
  if (Number.isInteger(selected.windowId)) {
    await chrome.windows.update(selected.windowId, { focused: true });
  }

  const refreshedTab = await chrome.tabs.get(selected.id);
  return {
    tabId: typeof refreshedTab.id === "number" ? refreshedTab.id : null,
    selectedTab: {
      ...toTabDescriptor(refreshedTab),
      isActive: true,
    },
  };
}

async function handleCloseTab(payload) {
  const tabs = await getCurrentWindowTabs();
  const index = Number(payload?.index);
  if (!Number.isInteger(index) || index < 1 || index > tabs.length) {
    throw new Error(`Invalid tab index ${index}. Available tab range is 1-${tabs.length}.`);
  }

  const selected = tabs[index - 1];
  if (typeof selected.id !== "number") {
    throw new Error(`Unable to resolve tab ${index} for close operation.`);
  }

  await chrome.tabs.remove(selected.id);
  const remainingTabs = await chrome.tabs.query({ currentWindow: true });
  const activeTab = remainingTabs.find((tab) => tab.active) || remainingTabs[0] || null;
  return {
    tabId: activeTab && typeof activeTab.id === "number" ? activeTab.id : null,
    closedTabIndex: index,
    activeTab: activeTab ? toTabDescriptor(activeTab) : null,
  };
}

async function handleNewTab(payload) {
  const requestedUrl = String(payload?.url || "").trim();
  const createProperties = { active: true };
  if (requestedUrl) {
    createProperties.url = toAbsoluteUrl(requestedUrl);
  }
  const created = await chrome.tabs.create(createProperties);
  if (typeof created?.id !== "number") {
    throw new Error("Failed to create new tab.");
  }
  if (Number.isInteger(created.windowId)) {
    await chrome.windows.update(created.windowId, { focused: true });
  }
  const resolved = requestedUrl ? await waitForTabReady(created.id, 10000) : await chrome.tabs.get(created.id);
  const descriptor = toTabDescriptor(resolved);
  return {
    tabId: typeof resolved.id === "number" ? resolved.id : null,
    requestedUrl: requestedUrl ? toAbsoluteUrl(requestedUrl) : null,
    newTab: descriptor,
    activeTab: { ...descriptor, isActive: true },
    pageTitle: descriptor.title,
    pageUrl: descriptor.url,
    targetId: descriptor.targetId,
  };
}

async function handleGoToUrl(payload) {
  const rawUrl = String(payload?.url || "").trim();
  if (!rawUrl) {
    throw new Error("Missing URL for go-to-url action.");
  }
  const requestedUrl = toAbsoluteUrl(rawUrl);
  const targetTab = await resolveActionTab(payload);
  if (typeof targetTab.id !== "number") {
    throw new Error("Target tab is missing an id.");
  }
  await chrome.tabs.update(targetTab.id, { url: requestedUrl, active: true });
  if (Number.isInteger(targetTab.windowId)) {
    await chrome.windows.update(targetTab.windowId, { focused: true });
  }
  const resolved = await waitForTabReady(targetTab.id, 10000);
  const descriptor = toTabDescriptor(resolved);
  return {
    tabId: typeof resolved.id === "number" ? resolved.id : null,
    requestedUrl,
    finalUrl: descriptor.url,
    activeTab: { ...descriptor, isActive: true },
    pageTitle: descriptor.title,
    pageUrl: descriptor.url,
    targetId: descriptor.targetId,
  };
}

async function handleWaitForUrl(payload) {
  const rawExpectedUrl = typeof payload?.url === "string" ? payload.url.trim() : "";
  const rawUrlContains = typeof payload?.urlContains === "string" ? payload.urlContains.trim() : "";
  const timeoutMs = Number.isFinite(payload?.timeoutMs) ? Number(payload.timeoutMs) : 5000;
  if ((rawExpectedUrl ? 1 : 0) + (rawUrlContains ? 1 : 0) !== 1) {
    throw new Error('wait-for-url requires exactly one of "url" or "urlContains".');
  }

  const tab = await resolveActionTab(payload);
  if (typeof tab.id !== "number") {
    throw new Error("Target tab is missing an id.");
  }
  const expectedUrl = rawExpectedUrl ? toAbsoluteUrl(rawExpectedUrl) : "";
  const normalizeUrl = (value) => String(value || "").replace(/\/+$/, "");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const refreshed = await chrome.tabs.get(tab.id);
    const currentUrl = String(refreshed?.url || "");
    if (expectedUrl && (currentUrl === expectedUrl || normalizeUrl(currentUrl) === normalizeUrl(expectedUrl))) {
      const descriptor = toTabDescriptor(refreshed);
      return {
        tabId: typeof refreshed.id === "number" ? refreshed.id : null,
        matchedUrl: currentUrl,
        url: expectedUrl,
        urlContains: null,
        timeoutMs,
        activeTab: descriptor,
        pageTitle: descriptor.title,
        pageUrl: descriptor.url,
        targetId: descriptor.targetId,
      };
    }
    if (rawUrlContains && currentUrl.includes(rawUrlContains)) {
      const descriptor = toTabDescriptor(refreshed);
      return {
        tabId: typeof refreshed.id === "number" ? refreshed.id : null,
        matchedUrl: currentUrl,
        url: null,
        urlContains: rawUrlContains,
        timeoutMs,
        activeTab: descriptor,
        pageTitle: descriptor.title,
        pageUrl: descriptor.url,
        targetId: descriptor.targetId,
      };
    }
    await wait(150);
  }

  if (expectedUrl) {
    throw new Error(`Timed out waiting for URL "${expectedUrl}" within ${timeoutMs}ms.`);
  }
  throw new Error(`Timed out waiting for URL containing "${rawUrlContains}" within ${timeoutMs}ms.`);
}

async function handleScreenshot(payload) {
  const tab = await resolveActionTab(payload);
  if (typeof tab.id !== "number") {
    throw new Error("Target tab is missing an id.");
  }
  await chrome.tabs.update(tab.id, { active: true });
  const windowId = Number.isInteger(tab.windowId) ? tab.windowId : chrome.windows.WINDOW_ID_CURRENT;
  if (Number.isInteger(tab.windowId)) {
    await chrome.windows.update(tab.windowId, { focused: true });
  }
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  const refreshedTab = await chrome.tabs.get(tab.id);
  return {
    tabId: typeof refreshedTab.id === "number" ? refreshedTab.id : null,
    dataUrl,
    pageTitle: refreshedTab.title || "",
    pageUrl: refreshedTab.url || "",
    capturedAt: new Date().toISOString(),
  };
}

async function executeActionByType(type, payload) {
  if (TAB_ACTIONS.has(type)) {
    if (type === "list-tabs") {
      return await handleListTabs();
    }
    if (type === "switch-tab") {
      return await handleSwitchTab(payload);
    }
    if (type === "close-tab") {
      return await handleCloseTab(payload);
    }
    if (type === "new-tab") {
      return await handleNewTab(payload);
    }
    if (type === "go-to-url") {
      return await handleGoToUrl(payload);
    }
    if (type === "wait-for-url") {
      return await handleWaitForUrl(payload);
    }
    if (type === "screenshot") {
      return await handleScreenshot(payload);
    }
  }

  if (CONTENT_ACTIONS.has(type)) {
    return await handleContentBackedAction(type, payload);
  }

  throw new Error(`Unsupported extension action type: ${type}`);
}

async function handleAction(actionId, incomingType, payload) {
  const reportType = String(incomingType || "unknown-action");
  const canonicalType = normalizeActionType(incomingType);

  if (!canonicalType) {
    await reportResult(actionId, reportType, null, `Unsupported extension action type: ${reportType}`);
    return;
  }

  try {
    const timeoutMs = resolveActionTimeoutMs(canonicalType, payload);
    const result = await withTimeout(executeActionByType(canonicalType, payload), timeoutMs, canonicalType);
    await reportResult(actionId, reportType, result);
  } catch (err) {
    const message = errorMessage(err);
    console.error("Action execution failed", err);
    await reportResult(actionId, reportType, null, message);
  }
}

async function hasOffscreenDocument() {
  if (!chrome.offscreen) {
    return false;
  }

  if (typeof chrome.offscreen.hasDocument === "function") {
    return await chrome.offscreen.hasDocument();
  }

  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT);
  const extensionClients = await clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  return extensionClients.some((client) => client.url === offscreenUrl);
}

async function ensureBridgeHost() {
  if (!chrome.offscreen || typeof chrome.offscreen.createDocument !== "function") {
    throw new Error("chrome.offscreen API is unavailable. ForgeLLM extension bridge requires Chrome offscreen document support.");
  }

  if (await hasOffscreenDocument()) {
    return;
  }

  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_DOCUMENT,
      reasons: ["WORKERS"],
      justification: OFFSCREEN_JUSTIFICATION,
    });
  } catch (err) {
    const message = errorMessage(err);
    const alreadyExists =
      message.includes("Only a single offscreen document may be created.") || message.includes("already exists");
    if (!alreadyExists) {
      throw new Error(`Failed to create offscreen bridge host: ${message}`);
    }
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.source !== "forge-offscreen" || message?.kind !== "dispatch-action") {
    return undefined;
  }

  const actionId = message?.actionId;
  const type = message?.type;
  if (!actionId || !type) {
    sendResponse({ ok: false, error: "Missing actionId or type in offscreen dispatch message." });
    return false;
  }

  // Ack dispatch receipt immediately. Completion/failure is reported via /result only.
  sendResponse({ ok: true });
  void handleAction(actionId, type, message?.payload).catch(async (err) => {
    const messageText = errorMessage(err);
    await reportResult(actionId, String(type), null, messageText);
  });
  return false;
});

chrome.runtime.onStartup.addListener(() => {
  void ensureBridgeHost().catch((err) => {
    console.error("Failed to ensure offscreen bridge host on startup", err);
  });
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureBridgeHost().catch((err) => {
    console.error("Failed to ensure offscreen bridge host on install/update", err);
  });
});

void ensureBridgeHost().catch((err) => {
  console.error("Failed to ensure offscreen bridge host", err);
});
