import http from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { app } from 'electron';
import type { BrowserBridgeSnapshot, BrowserScreenshotResult, BrowserTabDescriptor } from './browser-bridge';
import { EventEmitter } from 'node:events';

export type ExtensionBridgeStatus = 'disconnected' | 'connected';

export interface ExtensionBridgeSnapshot extends Omit<BrowserBridgeSnapshot, 'status' | 'mode' | 'kind'> {
  status: ExtensionBridgeStatus;
  mode: 'browser-extension';
  kind: 'chrome';
}

const PORT = 31337;
const nowIso = () => new Date().toISOString();
const DEFAULT_ACTION_TIMEOUT_MS = 16000;
const WAIT_ACTION_TIMEOUT_BUFFER_MS = 4000;

export class ExtensionBridge extends EventEmitter {
  private server: http.Server | null = null;
  private sseResponse: http.ServerResponse | null = null;
  private pendingActions = new Map<string, { resolve: (val: any) => void; reject: (err: Error) => void; timeout: NodeJS.Timeout }>();
  private currentTabId: number | null = null;
  
  private snapshot: ExtensionBridgeSnapshot = {
    status: 'disconnected',
    mode: 'browser-extension',
    kind: 'chrome',
    sessionId: null,
    targetId: null,
    pageTitle: '',
    pageUrl: '',
    lastReadAt: null,
    lastError: null,
    connectedAt: null,
    isManagedSession: false,
    contextLabel: 'Chrome Extension',
    usedFallback: false,
    diagnostics: [],
    profileName: null,
    profileDirectory: null,
  };

  constructor() {
    super();
    this.startServer();
  }

  getSnapshot(): ExtensionBridgeSnapshot {
    return { ...this.snapshot };
  }

  getCurrentTabId(): number | null {
    return this.currentTabId;
  }

  async waitForConnected(timeoutMs = 6000): Promise<ExtensionBridgeSnapshot> {
    const current = this.getSnapshot();
    if (current.status === 'connected') {
      return current;
    }

    return await new Promise<ExtensionBridgeSnapshot>((resolve, reject) => {
      const onStatusChange = (snapshot: ExtensionBridgeSnapshot) => {
        if (snapshot.status !== 'connected') {
          return;
        }
        clearTimeout(timer);
        this.off('status-change', onStatusChange);
        resolve(snapshot);
      };

      const timer = setTimeout(() => {
        this.off('status-change', onStatusChange);
        const latest = this.getSnapshot();
        const detail = latest.lastError ? ` Last error: ${latest.lastError}` : '';
        reject(
          new Error(
            `Browser extension bridge is not connected after waiting ${timeoutMs}ms. Ensure the extension is loaded and Chrome supports offscreen documents.${detail}`.trim(),
          ),
        );
      }, timeoutMs);

      this.on('status-change', onStatusChange);
      const latest = this.getSnapshot();
      if (latest.status === 'connected') {
        clearTimeout(timer);
        this.off('status-change', onStatusChange);
        resolve(latest);
      }
    });
  }

  private updateSnapshot(patch: Partial<ExtensionBridgeSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
  }

  private withDiagnostic(line: string) {
    this.snapshot = {
      ...this.snapshot,
      diagnostics: [...this.snapshot.diagnostics.slice(-29), `${nowIso()} ${line}`],
    };
  }

  private screenshotDirectory() {
    return path.join(app.getPath('userData'), 'browser-bridge-artifacts', 'screenshots');
  }

  private startServer() {
    this.server = http.createServer((req, res) => {
      // CORS headers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.url === '/events' && req.method === 'GET') {
        this.handleSSE(req, res);
      } else if (req.url === '/register' && req.method === 'POST') {
        this.handleRegister(req, res);
      } else if (req.url === '/result' && req.method === 'POST') {
        this.handleResult(req, res);
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    this.server.listen(PORT, '127.0.0.1', () => {
      this.withDiagnostic(`Extension Bridge listening on 127.0.0.1:${PORT}`);
    });
  }

  private handleSSE(req: http.IncomingMessage, res: http.ServerResponse) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    if (this.sseResponse) {
      this.sseResponse.end();
    }
    
    this.sseResponse = res;
    this.currentTabId = null;
    
    this.updateSnapshot({ 
        status: 'connected', 
        connectedAt: nowIso(),
        sessionId: `ext-${randomUUID()}`
    });
    this.withDiagnostic('Extension connected to SSE stream.');
    this.emit('status-change', this.getSnapshot());

    req.on('close', () => {
      this.sseResponse = null;
      this.currentTabId = null;
      this.updateSnapshot({ status: 'disconnected', connectedAt: null });
      this.withDiagnostic('Extension disconnected from SSE stream.');
      this.emit('status-change', this.getSnapshot());
    });
  }

  private handleRegister(req: http.IncomingMessage, res: http.ServerResponse) {
    this.withDiagnostic('Extension pinged /register.');
    res.writeHead(200);
    res.end('OK');
  }

  private handleResult(req: http.IncomingMessage, res: http.ServerResponse) {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const { actionId, error, result } = data;
        
        if (actionId && this.pendingActions.has(actionId)) {
          const { resolve, reject, timeout } = this.pendingActions.get(actionId)!;
          clearTimeout(timeout);
          this.pendingActions.delete(actionId);
          
          if (error) {
            reject(new Error(error));
          } else {
            resolve(result);
          }
        }
        
        res.writeHead(200);
        res.end('OK');
      } catch (err) {
        res.writeHead(400);
        res.end('Bad Request');
      }
    });
  }

  private async dispatchAction(type: string, payload: any = {}, timeoutMs = DEFAULT_ACTION_TIMEOUT_MS): Promise<any> {
    if (!this.sseResponse) {
      throw new Error("Extension is not connected.");
    }

    const actionId = randomUUID();
    
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingActions.delete(actionId);
        reject(new Error(`Action ${type} timed out waiting for extension response.`));
      }, timeoutMs);

      this.pendingActions.set(actionId, { resolve, reject, timeout });

      const data = JSON.stringify({ actionId, type, payload });
      this.sseResponse!.write(`data: ${data}\n\n`);
      this.withDiagnostic(`Dispatched ${type} action: ${data}`);
    });
  }

  private normalizeTabId(value: any): number | null {
    return Number.isInteger(value) && Number(value) > 0 ? Number(value) : null;
  }

  private applyResolvedTabId(result: any) {
    if (result && Object.prototype.hasOwnProperty.call(result, 'tabId')) {
      this.currentTabId = this.normalizeTabId(result.tabId);
    }
  }

  private withTargetPayload(payload: Record<string, any> = {}, options?: { tabId?: number }) {
    const tabId = this.normalizeTabId(options?.tabId);
    if (tabId === null) {
      return payload;
    }
    return {
      ...payload,
      tabId,
    };
  }

  private applyPageSnapshot(result: { pageTitle?: string; pageUrl?: string; targetId?: string } | null | undefined) {
    if (!result) {
      return;
    }
    this.updateSnapshot({
      pageTitle: result.pageTitle ?? this.snapshot.pageTitle,
      pageUrl: result.pageUrl ?? this.snapshot.pageUrl,
      targetId: result.targetId ?? this.snapshot.targetId,
      lastError: null,
    });
  }

  private applyActiveTab(result: any) {
    const activeTab = result?.activeTab;
    if (!activeTab) {
      return;
    }
    this.updateSnapshot({
      pageTitle: activeTab.title || '',
      pageUrl: activeTab.url || '',
      targetId: activeTab.targetId || this.snapshot.targetId,
      lastError: null,
    });
  }

  resetRuntime() {
    if (this.sseResponse) {
      this.sseResponse.end();
      this.sseResponse = null;
    }
    this.pendingActions.forEach(({ reject, timeout }) => {
      clearTimeout(timeout);
      reject(new Error('Extension runtime reset.'));
    });
    this.pendingActions.clear();
    this.currentTabId = null;
    this.snapshot = {
      ...this.snapshot,
      status: 'disconnected',
      sessionId: null,
      connectedAt: null,
      targetId: null,
      pageTitle: '',
      pageUrl: '',
      lastReadAt: null,
      lastError: null,
      diagnostics: [],
      profileName: null,
      profileDirectory: null,
      usedFallback: false,
      isManagedSession: false,
      contextLabel: 'Chrome Extension',
    };
    this.emit('status-change', this.getSnapshot());
  }

  async readPage(options?: { tabId?: number }) {
    const result = await this.dispatchAction('read-page', this.withTargetPayload({}, options));
    this.applyResolvedTabId(result);
    this.updateSnapshot({
      pageTitle: result.title || '',
      pageUrl: result.url || '',
      targetId: result.targetId || this.snapshot.targetId,
      lastReadAt: nowIso(),
      lastError: null,
    });
    return {
      snapshot: this.getSnapshot(),
      page: result
    };
  }

  async click(selector: string, options?: { tabId?: number }) {
    const result = await this.dispatchAction('click', this.withTargetPayload({ selector }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async type(selector: string, text: string, options?: { tabId?: number }) {
    const result = await this.dispatchAction('type', this.withTargetPayload({ selector, text }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async pressKey(key: string, options?: { tabId?: number }) {
    const result = await this.dispatchAction('press-key', this.withTargetPayload({ key }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async navigate(url: string): Promise<ExtensionBridgeSnapshot> {
    const result = await this.goToUrl(url);
    return result.snapshot;
  }

  async goToUrl(url: string, options?: { tabId?: number }): Promise<{ snapshot: ExtensionBridgeSnapshot; navigation: { requestedUrl: string; finalUrl: string; targetId: string | null } }> {
    const result = await this.dispatchAction('go-to-url', this.withTargetPayload({ url }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    this.applyActiveTab(result);
    const requestedUrl = String(result?.requestedUrl ?? url ?? '');
    const finalUrl = String(result?.finalUrl ?? result?.pageUrl ?? this.snapshot.pageUrl ?? '');
    return {
      snapshot: this.getSnapshot(),
      navigation: {
        requestedUrl,
        finalUrl,
        targetId: result?.targetId ?? this.snapshot.targetId,
      },
    };
  }

  async newTab(url?: string): Promise<{ snapshot: ExtensionBridgeSnapshot; newTab: BrowserTabDescriptor; activeTab: BrowserTabDescriptor }> {
    const result = await this.dispatchAction('new-tab', { url: url ?? '' });
    this.applyResolvedTabId(result);
    const newTab = (result?.newTab ?? result?.activeTab) as BrowserTabDescriptor | undefined;
    const activeTab = (result?.activeTab ?? result?.newTab) as BrowserTabDescriptor | undefined;
    if (!newTab || !activeTab) {
      throw new Error('Extension did not return tab data for new-tab.');
    }
    this.applyActiveTab({ activeTab });
    return {
      snapshot: this.getSnapshot(),
      newTab,
      activeTab,
    };
  }

  async clearField(selector: string, options?: { tabId?: number }): Promise<ExtensionBridgeSnapshot> {
    const result = await this.dispatchAction('clear-field', this.withTargetPayload({ selector }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async waitForUrl(
    options: { url?: string; urlContains?: string; timeoutMs?: number },
    targetOptions?: { tabId?: number },
  ): Promise<{ snapshot: ExtensionBridgeSnapshot; urlWait: { matchedUrl: string; url: string | null; urlContains: string | null; timeoutMs: number } }> {
    const timeoutMs = Number.isFinite(options?.timeoutMs) ? Number(options.timeoutMs) : 5000;
    const result = await this.dispatchAction(
      'wait-for-url',
      this.withTargetPayload({ ...options, timeoutMs }, targetOptions),
      Math.max(DEFAULT_ACTION_TIMEOUT_MS, timeoutMs + WAIT_ACTION_TIMEOUT_BUFFER_MS),
    );
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    this.applyActiveTab(result);
    return {
      snapshot: this.getSnapshot(),
      urlWait: {
        matchedUrl: String(result?.matchedUrl ?? result?.pageUrl ?? this.snapshot.pageUrl ?? ''),
        url: typeof result?.url === 'string' ? result.url : null,
        urlContains: typeof result?.urlContains === 'string' ? result.urlContains : null,
        timeoutMs: Number.isFinite(result?.timeoutMs) ? Number(result.timeoutMs) : timeoutMs,
      },
    };
  }

  async getElementText(selector: string, options?: { tabId?: number }): Promise<{ snapshot: ExtensionBridgeSnapshot; elementText: { selector: string; text: string } }> {
    const result = await this.dispatchAction('get-element-text', this.withTargetPayload({ selector }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return {
      snapshot: this.getSnapshot(),
      elementText: {
        selector: String(result?.selector ?? selector),
        text: String(result?.text ?? ''),
      },
    };
  }

  async refresh(): Promise<ExtensionBridgeSnapshot> {
    throw new Error('Refresh is not yet implemented in Extension Bridge.');
  }

  async back(): Promise<ExtensionBridgeSnapshot> {
    throw new Error('Back is not yet implemented in Extension Bridge.');
  }

  async waitForSelector(selector: string, timeoutMs: number, options?: { tabId?: number }): Promise<ExtensionBridgeSnapshot> {
    const result = await this.dispatchAction(
      'wait-for-selector',
      this.withTargetPayload({ selector, timeoutMs }, options),
      Math.max(DEFAULT_ACTION_TIMEOUT_MS, timeoutMs + WAIT_ACTION_TIMEOUT_BUFFER_MS),
    );
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async waitForText(text: string, timeoutMs: number, options?: { tabId?: number }): Promise<ExtensionBridgeSnapshot> {
    const result = await this.dispatchAction(
      'wait-for-text',
      this.withTargetPayload({ text, timeoutMs }, options),
      Math.max(DEFAULT_ACTION_TIMEOUT_MS, timeoutMs + WAIT_ACTION_TIMEOUT_BUFFER_MS),
    );
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async assertSelector(selector: string, options?: { tabId?: number }): Promise<ExtensionBridgeSnapshot> {
    const result = await this.dispatchAction('assert-selector', this.withTargetPayload({ selector }, options));
    this.applyResolvedTabId(result);
    this.applyPageSnapshot(result);
    return this.getSnapshot();
  }

  async screenshot(options?: { tabId?: number }): Promise<{ snapshot: ExtensionBridgeSnapshot, screenshot: BrowserScreenshotResult }> {
    const result = await this.dispatchAction('screenshot', this.withTargetPayload({}, options));
    this.applyResolvedTabId(result);
    if (!result?.dataUrl || typeof result.dataUrl !== 'string') {
      throw new Error('Extension screenshot did not return image data.');
    }
    await mkdir(this.screenshotDirectory(), { recursive: true });
    const filePath = path.join(
      this.screenshotDirectory(),
      `${new Date().toISOString().replace(/[:.]/g, '-')}-extension.png`,
    );
    const base64Payload = result.dataUrl.replace(/^data:image\/png;base64,/, '');
    await writeFile(filePath, Buffer.from(base64Payload, 'base64'));
    this.updateSnapshot({
      pageTitle: result.pageTitle || this.snapshot.pageTitle,
      pageUrl: result.pageUrl || this.snapshot.pageUrl,
      lastError: null,
    });
    this.withDiagnostic(`Extension screenshot captured: ${filePath}`);
    return {
      snapshot: this.getSnapshot(),
      screenshot: {
        path: filePath,
        pageTitle: result.pageTitle || '',
        pageUrl: result.pageUrl || '',
        capturedAt: result.capturedAt || nowIso(),
      },
    };
  }

  async listTabs(): Promise<{ snapshot: ExtensionBridgeSnapshot, tabs: BrowserTabDescriptor[], activeTab: BrowserTabDescriptor }> {
    const result = await this.dispatchAction('list-tabs');
    const activeTab = result?.activeTab as BrowserTabDescriptor | undefined;
    if (!activeTab) {
      throw new Error('Extension did not return an active tab.');
    }
    this.updateSnapshot({
      pageTitle: activeTab.title || '',
      pageUrl: activeTab.url || '',
      targetId: activeTab.targetId || null,
      lastError: null,
    });
    return {
      snapshot: this.getSnapshot(),
      tabs: (result?.tabs ?? []) as BrowserTabDescriptor[],
      activeTab,
    };
  }

  async switchTab(options: { index?: number; title?: string; urlContains?: string }): Promise<{ snapshot: ExtensionBridgeSnapshot, selectedTab: BrowserTabDescriptor }> {
    const result = await this.dispatchAction('switch-tab', options);
    this.applyResolvedTabId(result);
    const selectedTab = result?.selectedTab as BrowserTabDescriptor | undefined;
    if (!selectedTab) {
      throw new Error('Extension did not return the selected tab.');
    }
    this.updateSnapshot({
      pageTitle: selectedTab.title || '',
      pageUrl: selectedTab.url || '',
      targetId: selectedTab.targetId || null,
      lastError: null,
    });
    return {
      snapshot: this.getSnapshot(),
      selectedTab,
    };
  }

  async closeTab(index: number): Promise<{ snapshot: ExtensionBridgeSnapshot, closedTabIndex: number }> {
    const result = await this.dispatchAction('close-tab', { index });
    this.applyResolvedTabId(result);
    const activeTab = result?.activeTab as BrowserTabDescriptor | undefined;
    this.updateSnapshot({
      pageTitle: activeTab?.title || '',
      pageUrl: activeTab?.url || '',
      targetId: activeTab?.targetId || null,
      lastError: null,
    });
    return {
      snapshot: this.getSnapshot(),
      closedTabIndex: Number(result?.closedTabIndex ?? index),
    };
  }

  dispose() {
    if (this.sseResponse) {
      this.sseResponse.end();
    }
    if (this.server) {
      this.server.close();
    }
  }
}
