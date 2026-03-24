import { access, mkdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';

import { app } from 'electron';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

export type BrowserBridgeStatus = 'disconnected' | 'launching' | 'connected' | 'failed';
export type BrowserBridgeKind = 'chrome' | 'edge';
export type BrowserBridgeMode = 'attached-debug-browser' | 'real-profile-debug-browser' | 'managed-browser';
export interface BrowserBridgeConnectOptions {
  attachOnly?: boolean;
  profileName?: string;
  existingDebugOnly?: boolean;
}

export interface BrowserBridgeSnapshot {
  status: BrowserBridgeStatus;
  kind: BrowserBridgeKind;
  mode: BrowserBridgeMode;
  sessionId: string | null;
  targetId: string | null;
  pageTitle: string;
  pageUrl: string;
  lastReadAt: string | null;
  lastError: string | null;
  connectedAt: string | null;
  isManagedSession: boolean;
  contextLabel: string;
  usedFallback: boolean;
  diagnostics: string[];
  profileName: string | null;
  profileDirectory: string | null;
}

export interface BrowserScreenshotResult {
  path: string;
  pageTitle: string;
  pageUrl: string;
  capturedAt: string;
}

export interface BrowserTabDescriptor {
  index: number;
  targetId: string;
  title: string;
  url: string;
  isActive: boolean;
}

const chromeExecutableCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

const edgeExecutableCandidates = [
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

const canAccess = async (candidatePath: string) => {
  try {
    await access(candidatePath);
    return true;
  } catch {
    return false;
  }
};

const findExecutablePath = async (kind: BrowserBridgeKind) => {
  const candidates = kind === 'edge' ? edgeExecutableCandidates : chromeExecutableCandidates;

  for (const candidate of candidates) {
    if (await canAccess(candidate)) {
      return candidate;
    }
  }

  return null;
};

const toAbsoluteUrl = (rawUrl: string) => {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const nowIso = () => new Date().toISOString();
const debugPort = 9222;
const debugEndpoint = `http://127.0.0.1:${debugPort}`;
const processNameForKind = (kind: BrowserBridgeKind) => (kind === 'edge' ? 'msedge.exe' : 'chrome.exe');

const getRealProfileUserDataDir = (kind: BrowserBridgeKind) => {
  const localAppData = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
  return kind === 'edge'
    ? path.join(localAppData, 'Microsoft', 'Edge', 'User Data')
    : path.join(localAppData, 'Google', 'Chrome', 'User Data');
};

const normalizeProfileToken = (value: string) => value.trim().toLowerCase();

type ResolvedProfile = {
  profileDirectory: string;
  profileName: string;
};

const resolveProfileDirectory = async (
  userDataDir: string,
  profileHint: string,
): Promise<ResolvedProfile | null> => {
  const localStatePath = path.join(userDataDir, 'Local State');
  const normalizedHint = normalizeProfileToken(profileHint);

  try {
    const raw = await readFile(localStatePath, 'utf8');
    const parsed = JSON.parse(raw) as {
      profile?: {
        info_cache?: Record<string, { name?: string }>;
      };
    };
    const cache = parsed.profile?.info_cache ?? {};

    for (const [directory, info] of Object.entries(cache)) {
      const directoryMatch = normalizeProfileToken(directory) === normalizedHint;
      const nameMatch = normalizeProfileToken(String(info?.name ?? '')) === normalizedHint;
      if (directoryMatch || nameMatch) {
        return {
          profileDirectory: directory,
          profileName: String(info?.name ?? directory),
        };
      }
    }
  } catch {
    // Fall through to direct directory match.
  }

  if (await canAccess(path.join(userDataDir, profileHint))) {
    return {
      profileDirectory: profileHint,
      profileName: profileHint,
    };
  }

  return null;
};

const waitForDebugEndpoint = async (timeoutMs = 5000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${debugEndpoint}/json/version`);
      if (response.ok) {
        return true;
      }
    } catch {
      // polling
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
};

const isBrowserProcessRunning = (kind: BrowserBridgeKind) => {
  try {
    const result = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${processNameForKind(kind)}`], { encoding: 'utf8' });
    const stdout = result.stdout || '';
    return stdout.toLowerCase().includes(processNameForKind(kind).toLowerCase());
  } catch {
    return false;
  }
};

const hasBrowserProcessWithDebugPort = (kind: BrowserBridgeKind, port: number) => {
  const processName = processNameForKind(kind).replace('.exe', '');
  const script = `(Get-CimInstance Win32_Process -Filter "name='${processName}.exe'" | Where-Object { $_.CommandLine -match '--remote-debugging-port=${port}' }).Count`;
  try {
    const result = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
    const count = Number.parseInt((result.stdout || '').trim(), 10);
    return Number.isFinite(count) && count > 0;
  } catch {
    return false;
  }
};

export class LocalBrowserBridge {
  private context: BrowserContext | null = null;
  private cdpBrowser: Browser | null = null;
  private page: Page | null = null;
  private ownedDebugProcess: ChildProcess | null = null;
  private snapshot: BrowserBridgeSnapshot = {
    status: 'disconnected',
    kind: 'chrome',
    mode: 'managed-browser',
    sessionId: null,
    targetId: null,
    pageTitle: '',
    pageUrl: '',
    lastReadAt: null,
    lastError: null,
    connectedAt: null,
    isManagedSession: true,
    contextLabel: 'Managed browser session',
    usedFallback: false,
    diagnostics: [],
    profileName: null,
    profileDirectory: null,
  };

  getSnapshot() {
    return { ...this.snapshot };
  }

  private updateSnapshot(patch: Partial<BrowserBridgeSnapshot>) {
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

  private async captureScreenshotInternal(label: string) {
    const page = await this.getOrCreatePage();
    await mkdir(this.screenshotDirectory(), { recursive: true });
    const safeLabel = label.replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
    const filePath = path.join(
      this.screenshotDirectory(),
      `${new Date().toISOString().replace(/[:.]/g, '-')}-${safeLabel}.png`,
    );
    await page.screenshot({ path: filePath, fullPage: true });
    return filePath;
  }

  private async runActionWithForensics<T>(actionName: string, runner: (page: Page) => Promise<T>) {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const page = await this.getOrCreatePage();
    try {
      const result = await runner(page);
      this.updateSnapshot({
        pageUrl: page.url(),
        pageTitle: await page.title(),
        targetId: this.getTargetIdForPage(page),
        lastError: null,
      });
      return result;
    } catch (error) {
      let screenshotPath: string | null = null;
      let currentUrl = '';
      let currentTitle = '';
      try {
        currentUrl = page.url();
      } catch {
        currentUrl = '';
      }
      try {
        currentTitle = await page.title();
      } catch {
        currentTitle = '';
      }
      try {
        screenshotPath = await this.captureScreenshotInternal(`${actionName}-failed`);
      } catch {
        screenshotPath = null;
      }
      const baseMessage = error instanceof Error ? error.message : `${actionName} failed.`;
      const forensicParts = [
        `url=${currentUrl || '(unknown)'}`,
        `title=${currentTitle || '(untitled)'}`,
        screenshotPath ? `screenshot=${screenshotPath}` : 'screenshot=(capture unavailable)',
      ];
      const forensicMessage = `${baseMessage} | forensic: ${forensicParts.join(' | ')}`;
      this.updateSnapshot({
        pageUrl: currentUrl || this.snapshot.pageUrl,
        pageTitle: currentTitle || this.snapshot.pageTitle,
        targetId: this.getTargetIdForPage(page) ?? this.snapshot.targetId,
        lastError: forensicMessage,
      });
      this.withDiagnostic(`${actionName} failed with forensics. ${forensicParts.join(' | ')}`);
      throw new Error(forensicMessage);
    }
  }

  private async readDebugVersion() {
    const response = await fetch(`${debugEndpoint}/json/version`);
    if (!response.ok) {
      throw new Error(`CDP endpoint responded with HTTP ${response.status}.`);
    }
    return (await response.json()) as Record<string, unknown>;
  }

  private async readDebugTargets() {
    const response = await fetch(`${debugEndpoint}/json/list`);
    if (!response.ok) {
      throw new Error(`CDP target list responded with HTTP ${response.status}.`);
    }
    return (await response.json()) as Array<Record<string, unknown>>;
  }

  private async attachToExistingDebugBrowser(kind: BrowserBridgeKind) {
    const version = await this.readDebugVersion();
    const product = String(version.Browser ?? '');
    if (!product) {
      throw new Error('CDP endpoint exists but did not return browser product metadata.');
    }
    const matchesKind =
      kind === 'chrome' ? product.toLowerCase().includes('chrome') : product.toLowerCase().includes('edge');
    if (!matchesKind) {
      throw new Error(`CDP endpoint is serving "${product}", not the requested ${kind} instance.`);
    }

    const targets = await this.readDebugTargets();
    const pageTargets = targets.filter((target) => String(target.type ?? '') === 'page');
    if (!pageTargets.length) {
      const hasProfilePicker = targets.some((target) => String(target.url ?? '').includes('profile-picker'));
      if (hasProfilePicker) {
        throw new Error('CDP endpoint is present, but browser is on profile picker with no attachable page target.');
      }
      throw new Error('CDP endpoint is present, but no attachable page target was found.');
    }

    const browser = await chromium.connectOverCDP(debugEndpoint);
    const context = browser.contexts()[0];

    if (!context) {
      await browser.close();
      throw new Error('Connected to debug browser endpoint but found no available context.');
    }

    this.cdpBrowser = browser;
    this.context = context;
    const existingPages = context.pages().filter((candidate) => !candidate.isClosed());
    if (!existingPages.length) {
      await browser.close();
      throw new Error('Attached to CDP browser context, but no page is currently open/attachable.');
    }
    this.page = existingPages[0];
    this.bindPageListeners(this.page);

    this.updateSnapshot({
      kind,
      mode: 'attached-debug-browser',
      isManagedSession: false,
      contextLabel: `Attached to existing ${kind === 'edge' ? 'Edge' : 'Chrome'} debug session on port ${debugPort}`,
      usedFallback: false,
    });
    this.withDiagnostic(`Attached to existing debug browser (${product}).`);
  }

  private async launchRealProfileDebugBrowser(kind: BrowserBridgeKind, profileHint?: string) {
    const executablePath = await findExecutablePath(kind);
    if (!executablePath) {
      throw new Error(kind === 'edge' ? 'Could not find Microsoft Edge executable on this machine.' : 'Could not find Google Chrome executable on this machine.');
    }

    const userDataDir = getRealProfileUserDataDir(kind);
    if (!(await canAccess(userDataDir))) {
      throw new Error(`Could not access the ${kind === 'edge' ? 'Edge' : 'Chrome'} user profile directory.`);
    }

    let resolvedProfile: ResolvedProfile | null = null;
    if (profileHint) {
      resolvedProfile = await resolveProfileDirectory(userDataDir, profileHint);
      if (!resolvedProfile) {
        throw new Error(
          `Requested profile "${profileHint}" was not found under ${kind === 'edge' ? 'Edge' : 'Chrome'} user data.`,
        );
      }
      this.withDiagnostic(
        `Resolved requested profile "${profileHint}" to directory "${resolvedProfile.profileDirectory}".`,
      );
    } else {
      this.withDiagnostic('No explicit profile requested; browser may open profile picker.');
    }

    const child = spawn(
      executablePath,
      [
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${userDataDir}`,
        ...(resolvedProfile ? [`--profile-directory=${resolvedProfile.profileDirectory}`] : []),
        '--no-first-run',
        '--no-default-browser-check',
        'about:blank',
      ],
      { detached: true, stdio: ['ignore', 'ignore', 'pipe'] },
    );
    let stderrBuffer = '';
    child.stderr?.on('data', (chunk) => {
      stderrBuffer = `${stderrBuffer}${chunk.toString()}`.slice(-4000);
    });
    child.unref();
    this.ownedDebugProcess = child;

    const available = await waitForDebugEndpoint(7000);
    if (!available) {
      const profileLockLikely =
        stderrBuffer.includes('user data directory is already in use') ||
        stderrBuffer.includes('SingletonLock') ||
        stderrBuffer.includes('Profile error occurred');
      if (profileLockLikely) {
        throw new Error('Real-profile debug launch failed because the profile appears locked by another running browser process.');
      }
      if (isBrowserProcessRunning(kind)) {
        const hasDebugFlaggedProcess = hasBrowserProcessWithDebugPort(kind, debugPort);
        if (!hasDebugFlaggedProcess) {
          throw new Error(
            `Real-profile debug launch did not create a ${kind} process with --remote-debugging-port=${debugPort}. Chrome likely reused an existing process and ignored debug flags.`,
          );
        }
        throw new Error(
          `Real-profile debug launch started with debug flags but CDP still did not respond on port ${debugPort}. The profile may be blocked by policy/lock or remote debugging for this user data dir may be restricted.`,
        );
      }
      throw new Error('Launched browser with debug flags, but no CDP endpoint became available on port 9222.');
    }

    await this.attachToExistingDebugBrowser(kind);
    this.updateSnapshot({
      mode: 'real-profile-debug-browser',
      isManagedSession: false,
      contextLabel: `Launched ${kind === 'edge' ? 'Edge' : 'Chrome'} debug browser with user profile${resolvedProfile ? ` ${resolvedProfile.profileName}` : ''}`,
      usedFallback: false,
      profileName: resolvedProfile?.profileName ?? null,
      profileDirectory: resolvedProfile?.profileDirectory ?? null,
    });
    this.withDiagnostic(`Launched and attached ${kind} with real profile debug mode.`);
  }

  private async launchManagedFallback(kind: BrowserBridgeKind) {
    const executablePath = await findExecutablePath(kind);
    if (!executablePath) {
      throw new Error(kind === 'edge' ? 'Could not find Microsoft Edge executable on this machine.' : 'Could not find Google Chrome executable on this machine.');
    }

    const profileDir = path.join(app.getPath('userData'), 'browser-bridge-profile', kind);
    await mkdir(profileDir, { recursive: true });

    this.context = await chromium.launchPersistentContext(profileDir, {
      headless: false,
      executablePath,
      viewport: null,
    });
    this.page = null;

    this.updateSnapshot({
      kind,
      mode: 'managed-browser',
      isManagedSession: true,
      contextLabel: `Managed ${kind === 'edge' ? 'Edge' : 'Chrome'} automation session`,
      usedFallback: true,
      profileName: null,
      profileDirectory: null,
    });
    this.withDiagnostic(`Using managed fallback session for ${kind}.`);
  }

  private async getOrCreatePage() {
    if (!this.context) {
      throw new Error('Browser bridge is not connected.');
    }

    if (this.page && !this.page.isClosed()) {
      return this.page;
    }

    const firstExistingPage = this.context.pages().find((candidate) => !candidate.isClosed());
    this.page = firstExistingPage ?? (await this.context.newPage());
    this.bindPageListeners(this.page);
    return this.page;
  }

  private getOpenPages() {
    if (!this.context) {
      throw new Error('Browser bridge is not connected.');
    }
    return this.context.pages().filter((candidate) => !candidate.isClosed());
  }

  private getTargetIdForPage(page: Page) {
    const pages = this.context?.pages().filter((candidate) => !candidate.isClosed()) ?? [];
    const index = pages.findIndex((candidate) => candidate === page);
    return index >= 0 ? `tab-${index + 1}` : null;
  }

  private getActivePage() {
    const pages = this.getOpenPages();
    if (!pages.length) {
      throw new Error('No browser tabs are currently open.');
    }
    if (this.page && !this.page.isClosed()) {
      return this.page;
    }
    this.page = pages[0];
    this.bindPageListeners(this.page);
    return this.page;
  }

  private async describeTabs() {
    const activePage = this.getActivePage();
    const pages = this.getOpenPages();
    const tabs: BrowserTabDescriptor[] = [];
    for (let index = 0; index < pages.length; index += 1) {
      const page = pages[index];
      let title = '';
      try {
        title = await page.title();
      } catch {
        title = '';
      }
      tabs.push({
        index: index + 1,
        targetId: `tab-${index + 1}`,
        title,
        url: page.url(),
        isActive: page === activePage,
      });
    }
    return tabs;
  }

  private bindPageListeners(page: Page) {
    page.on('domcontentloaded', async () => {
      const url = page.url();
      let title = '';
      try {
        title = await page.title();
      } catch {
        title = '';
      }

      this.updateSnapshot({
        pageUrl: url,
        pageTitle: title,
      });
    });
  }

  async connect(kind: BrowserBridgeKind = 'chrome', options: BrowserBridgeConnectOptions = {}) {
    const attachOnly = Boolean(options.attachOnly);
    const profileName = options.profileName?.trim() || undefined;
    const existingDebugOnly = Boolean(options.existingDebugOnly);

    if (this.snapshot.status === 'connected' && this.context) {
      return this.getSnapshot();
    }

    this.updateSnapshot({
      status: 'launching',
      kind,
      lastError: null,
      diagnostics: [],
      profileName: profileName ?? null,
      profileDirectory: null,
    });
    this.withDiagnostic(
      `Connect requested for ${kind}${attachOnly ? ' (attach-only)' : ''}${existingDebugOnly ? ' (existing-debug)' : ''}${profileName ? ` profile="${profileName}"` : ''}.`,
    );

    try {
      let attachFailureReason: string | null = null;
      const cdpAvailable = await waitForDebugEndpoint(1200);
      if (cdpAvailable) {
        this.withDiagnostic('CDP endpoint detected on port 9222; attempting attach.');
        try {
          await this.attachToExistingDebugBrowser(kind);
          if (profileName) {
            this.withDiagnostic(
              `Attached to existing debug browser while profile "${profileName}" was requested; existing debug instance profile could not be strictly verified.`,
            );
          }
        } catch (error) {
          attachFailureReason =
            error instanceof Error ? error.message : 'Attach to existing debug browser failed.';
          this.withDiagnostic(`Attach path failed: ${attachFailureReason}`);
        }
      } else {
        this.withDiagnostic('No CDP endpoint detected on port 9222.');
        attachFailureReason = `No CDP endpoint detected on port ${debugPort}.`;
      }

      if (!this.context && existingDebugOnly) {
        const runningNonDebug = isBrowserProcessRunning(kind) && !hasBrowserProcessWithDebugPort(kind, debugPort);
        const reason = runningNonDebug
          ? `Existing-debug attach failed (relaunch/fallback disabled). ${kind} is running but not with --remote-debugging-port=${debugPort}.`
          : `Existing-debug attach failed (relaunch/fallback disabled). ${attachFailureReason ?? 'No attachable debug browser endpoint was found.'}`;
        this.updateSnapshot({
          status: 'failed',
          mode: 'attached-debug-browser',
          isManagedSession: false,
          usedFallback: false,
          contextLabel: 'Existing-debug attach failed',
          lastError: reason,
        });
        this.withDiagnostic('Existing-debug mode stopped before real-profile launch and fallback.');
        throw new Error(reason);
      }

      if (!this.context) {
        let realProfileFailureReason: string | null = null;
        try {
          this.withDiagnostic('Attempting real-profile debug launch.');
          await this.launchRealProfileDebugBrowser(kind, profileName);
        } catch (error) {
          realProfileFailureReason =
            error instanceof Error ? error.message : 'Real-profile debug launch failed.';
          this.withDiagnostic(`Real-profile path failed: ${realProfileFailureReason}`);
        }

        if (!this.context) {
          if (attachOnly) {
            const reason = `Attach-only failed (fallback not allowed). ${realProfileFailureReason ?? attachFailureReason ?? 'No attachable real browser path was available.'}`;
            this.updateSnapshot({
              status: 'failed',
              mode: 'attached-debug-browser',
              isManagedSession: false,
              usedFallback: false,
              contextLabel: 'Attach-only failed (fallback disabled)',
              lastError: reason,
            });
            this.withDiagnostic('Attach-only mode stopped before managed fallback.');
            throw new Error(reason);
          }

          await this.launchManagedFallback(kind);
          this.updateSnapshot({
            lastError: `Real browser paths unavailable; using managed fallback. ${realProfileFailureReason ?? attachFailureReason ?? ''}`.trim(),
          });
        }
      }

      const page = await this.getOrCreatePage();

      let title = '';
      try {
        title = await page.title();
      } catch {
        title = '';
      }

      this.updateSnapshot({
        status: 'connected',
        kind,
        mode: this.snapshot.mode,
        sessionId: this.snapshot.sessionId ?? `bridge-${randomUUID()}`,
        targetId: this.getTargetIdForPage(page),
        pageUrl: page.url(),
        pageTitle: title,
        connectedAt: this.snapshot.connectedAt ?? nowIso(),
        lastError: this.snapshot.usedFallback ? this.snapshot.lastError : null,
        profileName: this.snapshot.profileName,
        profileDirectory: this.snapshot.profileDirectory,
      });

      return this.getSnapshot();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to connect browser bridge.';
      this.updateSnapshot({
        status: 'failed',
        lastError: message,
      });
      this.withDiagnostic(`Connect failed: ${message}`);
      throw new Error(message);
    }
  }

  async navigate(rawUrl: string) {
    const result = await this.goToUrl(rawUrl);
    return result.snapshot;
  }

  async goToUrl(rawUrl: string) {
    const normalized = rawUrl.trim();
    if (!normalized) {
      throw new Error('Missing URL for browser navigation.');
    }

    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }

    const page = await this.getOrCreatePage();
    const requestedUrl = toAbsoluteUrl(normalized);
    await page.goto(requestedUrl, { waitUntil: 'domcontentloaded' });

    const finalUrl = page.url();
    const title = await page.title();
    const targetId = this.getTargetIdForPage(page);

    this.updateSnapshot({
      pageUrl: finalUrl,
      pageTitle: title,
      targetId,
      lastError: null,
    });

    return {
      snapshot: this.getSnapshot(),
      navigation: {
        requestedUrl,
        finalUrl,
        pageTitle: title,
        targetId,
      },
    };
  }

  async newTab(rawUrl?: string) {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }

    const page = await this.context!.newPage();
    if (rawUrl && rawUrl.trim()) {
      await page.goto(toAbsoluteUrl(rawUrl), { waitUntil: 'domcontentloaded' });
    }
    await page.bringToFront();
    this.page = page;
    this.bindPageListeners(page);

    const tabs = await this.describeTabs();
    const activeTab = tabs.find((tab) => tab.isActive) ?? tabs[tabs.length - 1];
    if (!activeTab) {
      throw new Error('New tab opened but could not resolve active tab descriptor.');
    }
    this.updateSnapshot({
      pageTitle: activeTab.title,
      pageUrl: activeTab.url,
      targetId: activeTab.targetId,
      lastError: null,
    });
    this.withDiagnostic(`Opened new tab ${activeTab.index}: ${activeTab.url || '(blank)'}`);
    return {
      snapshot: this.getSnapshot(),
      newTab: activeTab,
      activeTab,
    };
  }

  async clearField(selector: string) {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector) {
      throw new Error('Missing selector for browser-clear-field action.');
    }
    await this.runActionWithForensics('browser-clear-field', async (page) => {
      const locator = page.locator(normalizedSelector).first();
      await locator.waitFor({ state: 'visible', timeout: 5000 });
      await locator.fill('', { timeout: 5000 });
    });
    return this.getSnapshot();
  }

  async waitForUrl(criteria: { url?: string; urlContains?: string; timeoutMs?: number }) {
    const timeoutMs = Number.isFinite(criteria?.timeoutMs) ? Number(criteria.timeoutMs) : 5000;
    const expectedUrl = typeof criteria?.url === 'string' ? criteria.url.trim() : '';
    const expectedContains = typeof criteria?.urlContains === 'string' ? criteria.urlContains.trim() : '';
    if ((expectedUrl ? 1 : 0) + (expectedContains ? 1 : 0) !== 1) {
      throw new Error('browser-wait-for-url requires exactly one of "url" or "urlContains".');
    }

    await this.runActionWithForensics('browser-wait-for-url', async (page) => {
      try {
        await page.waitForFunction(
          ({ exact, contains }) => {
            const runtime = globalThis as any;
            const current = String(runtime.location?.href || '');
            const normalize = (value: string) => value.replace(/\/+$/, '');
            if (exact) {
              return current === exact || normalize(current) === normalize(exact);
            }
            if (contains) {
              return current.includes(contains);
            }
            return false;
          },
          { exact: expectedUrl || null, contains: expectedContains || null },
          { timeout: timeoutMs },
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'waitForUrl failed';
        if (expectedUrl) {
          throw new Error(`Timed out waiting for URL "${expectedUrl}" within ${timeoutMs}ms. ${message}`);
        }
        throw new Error(`Timed out waiting for URL containing "${expectedContains}" within ${timeoutMs}ms. ${message}`);
      }
    });

    return {
      snapshot: this.getSnapshot(),
      urlWait: {
        matchedUrl: this.snapshot.pageUrl,
        url: expectedUrl || null,
        urlContains: expectedContains || null,
        timeoutMs,
      },
    };
  }

  async getElementText(selector: string) {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector) {
      throw new Error('Missing selector for browser-get-element-text action.');
    }

    let text = '';
    await this.runActionWithForensics('browser-get-element-text', async (page) => {
      const locator = page.locator(normalizedSelector).first();
      await locator.waitFor({ state: 'attached', timeout: 5000 });
      const raw = await locator.innerText({ timeout: 5000 });
      text = raw.trim();
    });

    return {
      snapshot: this.getSnapshot(),
      elementText: {
        selector: normalizedSelector,
        text,
      },
    };
  }

  async readPage() {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }

    const page = await this.getOrCreatePage();
    await page.waitForLoadState('domcontentloaded');

      const readResult = await page.evaluate(() => {
        const runtime = globalThis as any;
        const documentRef = runtime.document as any;
        const locationRef = runtime.location as any;
        const RESULT_CANDIDATE_ROOT_SELECTOR = ['main', '[role="main"]', '#search', '#centerCol'].join(', ');
        const RESULT_CANDIDATE_CONTAINER_SELECTOR = [
          '[data-asin]:not([data-asin=""])',
          '[data-component-type="s-search-result"]',
          '[data-component-type]',
          'article',
          'li',
          '[role="listitem"]',
          '.s-result-item',
          '.sg-col-inner',
          '.product',
          '.product-card',
          '.search-result',
        ].join(', ');
        const PRODUCT_PAGE_ACTION_ROOT_SELECTOR = [
          '#desktop_buybox',
          '#buybox',
          '#buybox_feature_div',
          '#rightCol',
          '[data-feature-name*="buybox"]',
          '[data-feature-name*="BuyBox"]',
          '[data-feature-name*="addToCart"]',
          '[data-feature-name*="buyNow"]',
          '[id*="buybox"]',
          '[id*="BuyBox"]',
        ].join(', ');
        const PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR = ['#ppd', '#centerCol', 'main', '[role="main"]'].join(', ');
        const PRODUCT_PAGE_ACTION_SELECTOR = [
          'button',
          'input[type="submit"]',
          'input[type="button"]',
          'a[href]',
          '[role="button"]',
        ].join(', ');
        const PRODUCT_PAGE_RELATED_REGION_SELECTOR = [
          '[data-feature-name*="bundle"]',
          '[data-feature-name*="sims"]',
          '[data-feature-name*="similarities"]',
          '[id*="bundle"]',
          '[id*="sims"]',
          '.a-carousel',
        ].join(', ');
        const PRODUCT_PAGE_STICKY_REGION_SELECTOR = [
          '[data-feature-name*="sticky"]',
          '[id*="sticky"]',
          '[class*="sticky"]',
        ].join(', ');
        const PRODUCT_PAGE_MODAL_REGION_SELECTOR = ['[role="dialog"]', '.a-modal'].join(', ');
        const SHOPPING_BADGE_LABELS = new Set([
          'sponsored',
          'overall pick',
          'best seller',
          "amazon's choice",
          'amazon choice',
          'add to cart',
          'buy now',
          'see options',
          'shop now',
          'more buying choices',
          'save',
          'coupon',
          'limited time deal',
          'prime',
          'prime delivery',
          'free delivery',
          'free shipping',
          'delivery',
          'shipping',
        ]);
        const SHOPPING_BADGE_PATTERN =
          /\b(sponsored|overall pick|best seller|amazon'?s choice|add to cart|buy now|see options|shop now|more buying choices|coupon|save(?: with coupon)?|limited time deal|free delivery|free shipping|prime(?: delivery)?|delivery|shipping)\b/i;
        const SHOPPING_META_ONLY_PATTERN =
          /^(?:\$ ?\d+(?:\.\d{1,2})?|\d+(?:\.\d+)?\s*(?:star|stars|ratings?|reviews?)|prime(?: delivery)?|free delivery|free shipping|delivery|shipping)$/i;
        const cleanVisibleText = (value: string, maxLength = 240) =>
          String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
        const extractPriceText = (value: string) => String(value || '').match(/\$ ?\d+(?:\.\d{1,2})?/)?.[0] ?? null;
        const escapeCssAttributeValue = (value: string) =>
          String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const escapeCssIdentifier = (value: string) => {
          if (typeof runtime.CSS?.escape === 'function') {
            return runtime.CSS.escape(String(value || ''));
          }

          return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '\\$&');
        };
        const buildHrefSelector = (href: string) => {
          if (!href) {
            return null;
          }

          try {
            const parsed = new URL(href, locationRef?.href || '');
            if (!/^https?:$/i.test(parsed.protocol) || /void\s*\(\s*0\s*\)/i.test(href)) {
              return null;
            }
            const fragment = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : parsed.hostname;
            return fragment ? `a[href*="${escapeCssAttributeValue(fragment)}"]` : null;
          } catch {
            return null;
          }
        };
        const isLikelyProductDetailUrl = (url: string) =>
          /\/dp\/|\/gp\/product\/|\/product\/|\/item\/|\/p\//i.test(String(url || '').toLowerCase());
        const isJunkShoppingHref = (rawHref: string, resolvedHref: string) => {
          const normalizedRaw = cleanVisibleText(rawHref || '', 240).toLowerCase();
          const normalizedResolved = cleanVisibleText(resolvedHref || '', 300).toLowerCase();
          if (!normalizedRaw && !normalizedResolved) {
            return true;
          }
          if (
            normalizedRaw === '#' ||
            normalizedRaw.startsWith('#') ||
            normalizedRaw.startsWith('javascript:') ||
            normalizedResolved.startsWith('javascript:') ||
            /void\s*\(\s*0\s*\)/i.test(normalizedRaw) ||
            /void\s*\(\s*0\s*\)/i.test(normalizedResolved)
          ) {
            return true;
          }

          try {
            const parsed = new URL(normalizedResolved || normalizedRaw, locationRef?.href || '');
            return !/^https?:$/i.test(parsed.protocol);
          } catch {
            return true;
          }
        };
        const isLikelyShoppingProductHref = (href: string) =>
          /\/dp\/|\/gp\/product\/|\/product\/|\/item\/|\/p\//i.test(String(href || '').toLowerCase());
        const isBadShoppingCandidateText = (text: string) => {
          const normalized = cleanVisibleText(text || '', 200).toLowerCase();
          if (!normalized || normalized.length < 10) {
            return true;
          }
          if (SHOPPING_BADGE_LABELS.has(normalized) || SHOPPING_META_ONLY_PATTERN.test(normalized)) {
            return true;
          }
          if (normalized.split(/\s+/).length <= 4 && SHOPPING_BADGE_PATTERN.test(normalized)) {
            return true;
          }
          if (/^\$ ?\d+(?:\.\d{1,2})?$/.test(normalized)) {
            return true;
          }
          if (/^\d+(?:\.\d+)?\s*(?:star|stars|ratings?|reviews?)$/.test(normalized)) {
            return true;
          }
          return false;
        };
        const hasShoppingProductSignals = (contextText: string, priceText: string | null) => {
          const normalizedContext = cleanVisibleText(contextText || '', 400).toLowerCase();
          return (
            Boolean(priceText) ||
            /\$ ?\d/.test(normalizedContext) ||
            /\b(star|stars|ratings?|reviews?|prime|delivery|in stock|returns?)\b/i.test(normalizedContext)
          );
        };
        const isVisibleElement = (element: any) => {
          if (!element || !documentRef) {
            return false;
          }
          const style = runtime.getComputedStyle?.(element);
          if (!style) {
            return false;
          }
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            return false;
          }
          const rect = element.getBoundingClientRect?.();
          return Boolean(rect && rect.width > 0 && rect.height > 0);
        };
        const isDisabledElement = (element: any) =>
          Boolean(
            element &&
              ((element.disabled ?? false) ||
                element.getAttribute?.('aria-disabled') === 'true'),
          );
        const getResultCandidateRoot = (anchor: any) =>
          anchor.closest?.('[data-asin]:not([data-asin=""])') ||
          anchor.closest?.('[data-component-type="s-search-result"]') ||
          anchor.closest?.(RESULT_CANDIDATE_CONTAINER_SELECTOR) ||
          anchor.closest?.('main, [role="main"]') ||
          anchor.parentElement;
        const getResultCandidateContext = (anchor: any, fallbackText: string) =>
          cleanVisibleText(
            getResultCandidateRoot(anchor)?.textContent ||
              getResultCandidateRoot(anchor)?.innerText ||
              fallbackText ||
              '',
          );
        const classifyResultCandidate = (anchor: any, rawHref: string, href: string, text: string, contextText: string) => {
          const lowerHref = String(href || '').toLowerCase();
          const lowerText = String(text || '').toLowerCase();
          const lowerContext = String(contextText || '').toLowerCase();
          const inNav = Boolean(anchor.closest?.('header, nav, footer, [role="navigation"], [role="banner"]'));
          const inAside = Boolean(anchor.closest?.('aside, [role="complementary"]'));
          const hasPrice = /\$ ?\d/.test(contextText);
          const hasProductSignals = hasShoppingProductSignals(contextText, extractPriceText(contextText));
          const isLikelyRefinementHref =
            /\/s\?|\/search/i.test(lowerHref) ||
            /\/gp\/browse/i.test(lowerHref) ||
            /\/stores/i.test(lowerHref) ||
            /\/b\//i.test(lowerHref) ||
            /\/c\//i.test(lowerHref) ||
            /[?&](k|rh|node|bbn|ref)=/i.test(lowerHref);
          const looksLikeFilterContext = /\b(filter|department|brand|sort by|customer reviews|prime|delivery)\b/i.test(
            lowerContext,
          );
          const looksLikePromoContext = /\b(sponsored|deal|promotion|advertisement)\b/i.test(lowerContext);

          if (isBadShoppingCandidateText(text) || isJunkShoppingHref(rawHref, href)) {
            return looksLikePromoContext ? 'promo' : inAside || looksLikeFilterContext ? 'filter' : 'navigation';
          }
          if ((isLikelyShoppingProductHref(href) || hasProductSignals) && !inNav && !inAside && !isLikelyRefinementHref) {
            return 'product';
          }
          if (looksLikePromoContext && !hasPrice) {
            return 'promo';
          }
          if (inAside || looksLikeFilterContext) {
            return 'filter';
          }
          if (inNav || isLikelyRefinementHref || lowerText.split(/\s+/).length <= 2) {
            return 'navigation';
          }
          return hasPrice ? 'product' : 'unknown';
        };
        const scoreResultCandidate = (
          anchor: any,
          rawHref: string,
          href: string,
          text: string,
          contextText: string,
          candidateKind: string,
        ) => {
          if (
            !text ||
            isBadShoppingCandidateText(text) ||
            isJunkShoppingHref(rawHref, href) ||
            candidateKind === 'navigation' ||
            candidateKind === 'filter' ||
            candidateKind === 'promo'
          ) {
            return Number.NEGATIVE_INFINITY;
          }

          const lowerContext = String(contextText || '').toLowerCase();
          let score = 0;
          if (candidateKind === 'product') {
            score += 6;
          }
          if (isLikelyShoppingProductHref(href)) {
            score += 6;
          }
          if (hasShoppingProductSignals(contextText, extractPriceText(contextText))) {
            score += 3;
          }
          if (/\b(star|stars|ratings?|reviews?)\b/i.test(lowerContext)) {
            score += 1;
          }
          if (text.length >= 18 && text.length <= 180) {
            score += 1;
          }
          if (cleanVisibleText(text, 220).split(/\s+/).length >= 3) {
            score += 1;
          }
          if (anchor.closest?.('header, nav, footer, aside, [role="navigation"], [role="banner"], [role="complementary"]')) {
            score -= 10;
          }
          return score;
        };
        const buildResultCandidateFromRoot = (root: any, ordinal: number) => {
          const anchors = Array.from(root?.querySelectorAll?.('a[href]') ?? []) as any[];
          let bestCandidate: {
            text: string;
            href: string | null;
            selector: string | null;
            ordinal: number | null;
            candidateKind: string;
            priceText: string | null;
            contextText: string | null;
          } | null = null;
          let bestScore = Number.NEGATIVE_INFINITY;

          for (const anchor of anchors) {
            if (!isVisibleElement(anchor) || isDisabledElement(anchor)) {
              continue;
            }

            const rawHref = cleanVisibleText(anchor.getAttribute?.('href') || '', 300);
            const href = cleanVisibleText(anchor.href || rawHref, 300);
            const text = cleanVisibleText(anchor.innerText || anchor.textContent || '', 160);
            const contextText = cleanVisibleText(root?.innerText || root?.textContent || text || '', 400);
            const candidateKind = classifyResultCandidate(anchor, rawHref, href, text, contextText);
            const score = scoreResultCandidate(anchor, rawHref, href, text, contextText, candidateKind);

            if (score <= bestScore || score < 6) {
              continue;
            }

            bestScore = score;
            bestCandidate = {
              text,
              href: href || null,
              selector: buildHrefSelector(href),
              ordinal,
              candidateKind,
              priceText: extractPriceText(contextText),
              contextText,
            };
          }

          return bestCandidate;
        };
        const collectResultCandidates = () => {
          const roots = Array.from(documentRef?.querySelectorAll?.(RESULT_CANDIDATE_ROOT_SELECTOR) ?? []);
          const searchRoots = roots.length ? roots : [documentRef?.body].filter(Boolean);
          const candidateRoots = searchRoots.flatMap((root) =>
            Array.from(root?.querySelectorAll?.(RESULT_CANDIDATE_CONTAINER_SELECTOR) ?? []),
          ) as any[];
          const rootPool = candidateRoots.length ? candidateRoots : searchRoots;
          const seen = new Set<string>();
          const candidates: Array<{
            text: string;
            href: string | null;
            selector: string | null;
            ordinal: number | null;
            candidateKind: string;
            priceText: string | null;
            contextText: string | null;
          }> = [];

          for (const root of rootPool) {
            if (!root || !isVisibleElement(root)) {
              continue;
            }
            if (root.parentElement?.closest?.(RESULT_CANDIDATE_CONTAINER_SELECTOR)) {
              continue;
            }

            const candidate = buildResultCandidateFromRoot(root, candidates.length + 1);
            if (!candidate) {
              continue;
            }

            const key = `${candidate.href}::${candidate.text.toLowerCase()}`;
            if (seen.has(key)) {
              continue;
            }
            seen.add(key);
            candidates.push(candidate);

            if (candidates.length >= 12) {
              break;
            }
          }

          return candidates;
        };
        const getProductPageActionVisibleText = (element: any) =>
          cleanVisibleText(
            element?.innerText ||
              element?.textContent ||
              element?.getAttribute?.('value') ||
              element?.getAttribute?.('aria-label') ||
              element?.getAttribute?.('title') ||
              '',
            160,
          );
        const getProductPageActionControlType = (element: any) => {
          const tagName = element?.tagName?.toLowerCase?.();
          if (tagName === 'button') {
            return 'button';
          }
          if (tagName === 'input') {
            const inputType = cleanVisibleText(element?.getAttribute?.('type') || '', 40).toLowerCase();
            if (inputType === 'submit') {
              return 'input_submit';
            }
            if (inputType === 'button') {
              return 'input_button';
            }
          }
          if (tagName === 'a') {
            return 'anchor';
          }
          if (element?.getAttribute?.('role') === 'button') {
            return 'role_button';
          }
          return 'unknown';
        };
        const getProductPageActionContainerHint = (root: any, element: any) => {
          const container =
            root ||
            element?.closest?.(PRODUCT_PAGE_ACTION_ROOT_SELECTOR) ||
            element?.closest?.(PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR) ||
            element?.parentElement;
          if (!container) {
            return null;
          }

          const featureName = cleanVisibleText(container.getAttribute?.('data-feature-name') || '', 120);
          if (featureName) {
            return featureName;
          }
          const id = cleanVisibleText(container.id || '', 120);
          if (id) {
            return `#${id}`;
          }
          const className = cleanVisibleText(typeof container.className === 'string' ? container.className : '', 120);
          return className || container.tagName?.toLowerCase() || null;
        };
        const getProductPageActionRegion = (root: any, sourcePass: string, element: any) => {
          if (element?.closest?.(PRODUCT_PAGE_RELATED_REGION_SELECTOR)) {
            return 'related_item';
          }
          if (element?.closest?.(PRODUCT_PAGE_MODAL_REGION_SELECTOR)) {
            return 'modal';
          }
          if (element?.closest?.(PRODUCT_PAGE_STICKY_REGION_SELECTOR)) {
            return 'sticky';
          }
          if (
            sourcePass === 'strict-buybox' ||
            root?.matches?.(PRODUCT_PAGE_ACTION_ROOT_SELECTOR) ||
            element?.closest?.(PRODUCT_PAGE_ACTION_ROOT_SELECTOR)
          ) {
            return 'primary';
          }
          return 'unknown';
        };
        const getProductPageActionBuyBoxSignals = (root: any, element: any) => {
          const signalContexts = [
            root,
            element?.closest?.('#desktop_buybox, #buybox, #buybox_feature_div, #rightCol, #centerCol, #ppd'),
            element?.closest?.('form'),
            element?.closest?.(
              '#availability, #merchant-info, #corePrice_feature_div, #mir-layout-DELIVERY_BLOCK-slot-PRIMARY_DELIVERY_MESSAGE_LARGE',
            ),
          ].filter(Boolean);
          const signalText = cleanVisibleText(
            signalContexts
              .map((node: any) => node?.innerText || node?.textContent || '')
              .join(' '),
            1800,
          ).toLowerCase();
          const signals: string[] = [];

          if (/\bin stock\b/i.test(signalText)) {
            signals.push('in_stock');
          }
          if (/\bquantity\b/i.test(signalText)) {
            signals.push('quantity');
          }
          if (/\b(sold by|seller)\s+amazon\.com\b|\bamazon\.com\b[\s\S]{0,24}\b(sold by|seller)\b/i.test(signalText)) {
            signals.push('seller_amazon');
          }
          if (/\b(ships from|shipped by|shipper|fulfilled by)\s+amazon\.com\b/i.test(signalText)) {
            signals.push('shipping_amazon');
          }
          if (/\brefund|replacement|return\b/i.test(signalText)) {
            signals.push('refund_or_return');
          }
          if (/\$ ?\d/.test(signalText)) {
            signals.push('price_visible');
          }

          return Array.from(new Set(signals));
        };
        const detectProductPageActionKind = (element: any) => {
          const combined = cleanVisibleText(
            [
              getProductPageActionVisibleText(element),
              element?.getAttribute?.('aria-label'),
              element?.getAttribute?.('title'),
              element?.getAttribute?.('value'),
              element?.getAttribute?.('name'),
              element?.getAttribute?.('id'),
              element?.getAttribute?.('data-action'),
            ]
              .filter(Boolean)
              .join(' '),
            240,
          ).toLowerCase();

          if (/\badd all to cart\b/i.test(combined)) {
            return 'add_to_cart';
          }
          if (/\badd(?:ed)?\s+to\s+cart\b|\badd\s+to\s+cart\b/i.test(combined)) {
            return 'add_to_cart';
          }
          if (/\bbuy\s+now\b|\binstant\s+buy\b/i.test(combined)) {
            return 'buy_now';
          }
          if (/\bgo\s+to\s+cart\b/i.test(combined)) {
            return 'go_to_cart';
          }
          if (/\bproceed\s+to\s+checkout\b|\bcheckout\b/i.test(combined)) {
            return 'checkout';
          }
          if (/\bquantity\b/.test(combined)) {
            return 'quantity_control';
          }
          return 'unknown';
        };
        const buildProductPageActionSelector = (element: any, href: string) => {
          const id = cleanVisibleText(element?.id || '', 160);
          if (id) {
            return `#${escapeCssIdentifier(id)}`;
          }

          const tag = element?.tagName?.toLowerCase?.() || 'button';
          const name = cleanVisibleText(element?.getAttribute?.('name') || '', 120);
          if (name) {
            return `${tag}[name="${escapeCssAttributeValue(name)}"]`;
          }

          const dataAction = cleanVisibleText(element?.getAttribute?.('data-action') || '', 120);
          if (dataAction) {
            return `${tag}[data-action*="${escapeCssAttributeValue(dataAction)}"]`;
          }

          const dataTestId = cleanVisibleText(element?.getAttribute?.('data-testid') || '', 120);
          if (dataTestId) {
            return `${tag}[data-testid="${escapeCssAttributeValue(dataTestId)}"]`;
          }

          const ariaLabel = cleanVisibleText(element?.getAttribute?.('aria-label') || '', 120);
          if (ariaLabel && /\b(cart|buy|checkout|quantity)\b/i.test(ariaLabel)) {
            return `${tag}[aria-label*="${escapeCssAttributeValue(ariaLabel)}"]`;
          }

          const value = cleanVisibleText(element?.getAttribute?.('value') || '', 120);
          if (value && /\b(cart|buy|checkout|quantity)\b/i.test(value)) {
            const inputType = cleanVisibleText(element?.getAttribute?.('type') || '', 40).toLowerCase();
            return tag === 'input' && inputType
              ? `${tag}[type="${escapeCssAttributeValue(inputType)}"][value="${escapeCssAttributeValue(value)}"]`
              : `${tag}[value="${escapeCssAttributeValue(value)}"]`;
          }

          const title = cleanVisibleText(element?.getAttribute?.('title') || '', 120);
          if (title && /\b(cart|buy|checkout|quantity)\b/i.test(title)) {
            return `${tag}[title*="${escapeCssAttributeValue(title)}"]`;
          }

          return buildHrefSelector(href);
        };
        const getProductPageActionBlockedReason = (
          element: any,
          kind: string,
          region: string,
          rawHref: string,
          href: string,
          controlType: string,
          selector: string | null,
          visibleText: string,
        ) => {
          if (isDisabledElement(element)) {
            return 'control-disabled';
          }
          if (region === 'related_item') {
            return 'related-item-region';
          }
          if (/\badd all to cart\b/i.test(visibleText)) {
            return 'add-all-control';
          }
          if (element?.tagName?.toLowerCase?.() === 'a' && isJunkShoppingHref(rawHref, href)) {
            return 'unsafe-href';
          }
          if (!selector && controlType !== 'anchor' && !href) {
            return 'button-like-without-selector';
          }
          if (kind === 'unknown') {
            return 'unknown-action';
          }
          return null;
        };
        const scoreProductPageActionCandidate = (
          element: any,
          kind: string,
          region: string,
          selector: string | null,
          href: string,
          blockedReason: string | null,
          controlType: string,
          sourcePass: string,
          buyBoxSignals: string[],
          visibleText: string,
        ) => {
          let score = 0.12;

          if (kind === 'add_to_cart') {
            score += 0.42;
          } else if (kind === 'buy_now') {
            score += 0.28;
          } else if (kind === 'go_to_cart' || kind === 'checkout') {
            score += 0.24;
          } else if (kind === 'quantity_control') {
            score += 0.08;
          }

          if (region === 'primary') {
            score += 0.28;
          } else if (region === 'sticky') {
            score += 0.16;
          } else if (region === 'modal') {
            score += 0.1;
          } else if (region === 'related_item') {
            score -= 0.45;
          }

          if (sourcePass === 'strict-buybox') {
            score += 0.22;
          } else {
            score += 0.06;
          }

          if (controlType === 'button' || controlType === 'input_submit' || controlType === 'input_button') {
            score += 0.16;
          } else if (controlType === 'role_button') {
            score += 0.12;
          } else if (controlType === 'anchor') {
            score += 0.04;
          }

          score += Math.min(buyBoxSignals.length, 5) * 0.05;

          const controlSignature = cleanVisibleText(
            [
              visibleText,
              element?.id,
              element?.getAttribute?.('name'),
              element?.getAttribute?.('data-action'),
              element?.getAttribute?.('aria-label'),
            ]
              .filter(Boolean)
              .join(' '),
            180,
          ).toLowerCase();
          if (/\badd(?:-|\s*)to(?:-|\s*)cart\b/.test(controlSignature)) {
            score += 0.18;
          }
          if (/\bbuy(?:-|\s*)now\b/.test(controlSignature)) {
            score += 0.14;
          }
          if (selector) {
            score += 0.08;
          }
          if (href && /\/gp\/cart\/|\/cart\/|\/checkout\//i.test(href)) {
            score += 0.08;
          }
          if (blockedReason) {
            score -= 0.3;
          }

          return Math.max(0, Math.min(0.99, Number(score.toFixed(2))));
        };
        const isStrongTrustedPurchaseCandidate = (candidate: any) => {
          if (!candidate || candidate.kind !== 'add_to_cart' || candidate.disabled || candidate.blockedReason) {
            return false;
          }

          if (!candidate.selector || candidate.buyBoxRegion === 'related_item') {
            return false;
          }

          if (candidate.buyBoxRegion === 'primary') {
            return candidate.confidence >= 0.55;
          }

          const buttonLike =
            candidate.controlType === 'button' ||
            candidate.controlType === 'input_submit' ||
            candidate.controlType === 'input_button' ||
            candidate.controlType === 'role_button';
          return (
            buttonLike &&
            candidate.confidence >= 0.68 &&
            (candidate.sourcePass === 'strict-buybox' || (candidate.buyBoxSignals || []).length >= 2)
          );
        };
        const sortProductPageActionCandidates = (candidates: any[]) => {
          const regionRank = (value: string) =>
            value === 'primary' ? 4 : value === 'sticky' ? 3 : value === 'modal' ? 2 : value === 'unknown' ? 1 : 0;
          const sourcePassRank = (value: string) => (value === 'strict-buybox' ? 2 : 1);
          const controlTypeRank = (value: string) =>
            value === 'input_submit' || value === 'input_button'
              ? 4
              : value === 'button'
                ? 3
                : value === 'role_button'
                  ? 2
                  : value === 'anchor'
                    ? 1
                    : 0;

          return [...candidates].sort(
            (left, right) =>
              regionRank(right.buyBoxRegion) - regionRank(left.buyBoxRegion) ||
              sourcePassRank(right.sourcePass) - sourcePassRank(left.sourcePass) ||
              (right.buyBoxSignals?.length || 0) - (left.buyBoxSignals?.length || 0) ||
              controlTypeRank(right.controlType) - controlTypeRank(left.controlType) ||
              right.confidence - left.confidence,
          );
        };
        const collectProductPageActionCandidatesFromRoots = (roots: any[], sourcePass: string, seen: Set<string>) => {
          const candidates: Array<{
            kind: string;
            selector: string | null;
            href: string | null;
            visibleText: string;
            controlId: string | null;
            controlName: string | null;
            containerHint: string | null;
            confidence: number;
            disabled: boolean;
            blockedReason: string | null;
            buyBoxRegion: string;
            controlType: string;
            sourcePass: string;
            buyBoxSignals: string[];
          }> = [];

          for (const root of roots) {
            if (!root || !isVisibleElement(root)) {
              continue;
            }
            if (
              root.parentElement?.closest?.(
                sourcePass === 'strict-buybox' ? PRODUCT_PAGE_ACTION_ROOT_SELECTOR : PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR,
              )
            ) {
              continue;
            }

            const controls = Array.from(root.querySelectorAll?.(PRODUCT_PAGE_ACTION_SELECTOR) ?? []) as any[];
            for (const control of controls) {
              if (!control || !isVisibleElement(control)) {
                continue;
              }

              const kind = detectProductPageActionKind(control);
              const visibleText = getProductPageActionVisibleText(control);
              const rawHref = cleanVisibleText(control.getAttribute?.('href') || '', 300);
              const href = cleanVisibleText(control.href || rawHref, 300);
              const selector = buildProductPageActionSelector(control, href);
              const controlType = getProductPageActionControlType(control);
              const buyBoxSignals = getProductPageActionBuyBoxSignals(root, control);
              if (
                kind === 'unknown' &&
                buyBoxSignals.length < 2 &&
                !/\b(cart|buy|checkout|quantity)\b/i.test(visibleText)
              ) {
                continue;
              }
              if (!selector && !href && controlType === 'anchor') {
                continue;
              }
              const buyBoxRegion = getProductPageActionRegion(root, sourcePass, control);
              const blockedReason = getProductPageActionBlockedReason(
                control,
                kind,
                buyBoxRegion,
                rawHref,
                href,
                controlType,
                selector,
                visibleText,
              );

              const candidate = {
                kind,
                selector,
                href: href || null,
                visibleText,
                controlId: cleanVisibleText(control.id || '', 120) || null,
                controlName: cleanVisibleText(control.getAttribute?.('name') || '', 120) || null,
                containerHint: getProductPageActionContainerHint(root, control),
                confidence: scoreProductPageActionCandidate(
                  control,
                  kind,
                  buyBoxRegion,
                  selector,
                  href,
                  blockedReason,
                  controlType,
                  sourcePass,
                  buyBoxSignals,
                  visibleText,
                ),
                disabled: isDisabledElement(control),
                blockedReason,
                buyBoxRegion,
                controlType,
                sourcePass,
                buyBoxSignals,
              };
              const key = `${candidate.kind}::${candidate.selector || candidate.href || ''}::${cleanVisibleText(candidate.visibleText, 120).toLowerCase()}`;
              if (seen.has(key)) {
                continue;
              }
              seen.add(key);
              candidates.push(candidate);
            }
          }

          return sortProductPageActionCandidates(candidates).slice(0, 10);
        };
        const collectProductPageActionCandidates = () => {
          if (!isLikelyProductDetailUrl(locationRef?.href || '')) {
            return [];
          }

          const seen = new Set<string>();
          const primaryRoots = Array.from(documentRef?.querySelectorAll?.(PRODUCT_PAGE_ACTION_ROOT_SELECTOR) ?? []).filter(
            (root) => isVisibleElement(root),
          ) as any[];
          const strictCandidates = collectProductPageActionCandidatesFromRoots(primaryRoots, 'strict-buybox', seen);
          if (strictCandidates.some((candidate) => isStrongTrustedPurchaseCandidate(candidate))) {
            return strictCandidates;
          }

          const fallbackRoots = Array.from(
            documentRef?.querySelectorAll?.(PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR) ?? [],
          ).filter((root) => isVisibleElement(root)) as any[];
          const fallbackCandidates = collectProductPageActionCandidatesFromRoots(
            fallbackRoots,
            'fallback-buybox',
            seen,
          );
          return sortProductPageActionCandidates([...strictCandidates, ...fallbackCandidates]).slice(0, 10);
        };
        const title = documentRef?.title || '';
        const url = locationRef?.href || '';
        const text = (documentRef?.body?.innerText || '')
          .replace(/\s+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
          .slice(0, 12000);

        return {
          title,
          url,
          text,
          readyState: documentRef?.readyState || null,
          resultCandidates: collectResultCandidates(),
          productPageActionCandidates: collectProductPageActionCandidates(),
        };
      });

    this.updateSnapshot({
      pageTitle: readResult.title,
      pageUrl: readResult.url,
      targetId: this.getTargetIdForPage(page),
      lastReadAt: nowIso(),
      lastError: null,
    });

    return {
      snapshot: this.getSnapshot(),
      page: readResult,
    };
  }

  async refresh() {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const page = await this.getOrCreatePage();
    await page.reload({ waitUntil: 'domcontentloaded' });
    this.updateSnapshot({
      pageUrl: page.url(),
      pageTitle: await page.title(),
      targetId: this.getTargetIdForPage(page),
      lastError: null,
    });
    return this.getSnapshot();
  }

  async back() {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const page = await this.getOrCreatePage();
    await page.goBack({ waitUntil: 'domcontentloaded' });
    this.updateSnapshot({
      pageUrl: page.url(),
      pageTitle: await page.title(),
      targetId: this.getTargetIdForPage(page),
      lastError: null,
    });
    return this.getSnapshot();
  }

  async click(selector: string) {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector) {
      throw new Error('Missing selector for browser-click action.');
    }
    await this.runActionWithForensics('browser-click', async (page) => {
      const locator = page.locator(normalizedSelector).first();
      await locator.waitFor({ state: 'visible', timeout: 5000 });
      await locator.click({ timeout: 5000 });
    });
    return this.getSnapshot();
  }

  async type(selector: string, text: string) {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector) {
      throw new Error('Missing selector for browser-type action.');
    }
    await this.runActionWithForensics('browser-type', async (page) => {
      const locator = page.locator(normalizedSelector).first();
      await locator.waitFor({ state: 'visible', timeout: 5000 });
      await locator.click({ timeout: 5000 });
      await locator.type(text, { delay: 0 });
    });
    return this.getSnapshot();
  }

  async pressKey(key: string) {
    const normalizedKey = key.trim();
    if (!normalizedKey) {
      throw new Error('Missing key for browser-press-key action.');
    }
    await this.runActionWithForensics('browser-press-key', async (page) => {
      await page.keyboard.press(normalizedKey);
    });
    return this.getSnapshot();
  }

  async waitForSelector(selector: string, timeoutMs = 5000) {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector) {
      throw new Error('Missing selector for browser-wait-for-selector action.');
    }
    await this.runActionWithForensics('browser-wait-for-selector', async (page) => {
      try {
        await page.locator(normalizedSelector).first().waitFor({ state: 'attached', timeout: timeoutMs });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'waitForSelector failed';
        throw new Error(`Timed out waiting for selector "${normalizedSelector}" within ${timeoutMs}ms. ${message}`);
      }
    });
    return this.getSnapshot();
  }

  async waitForText(text: string, timeoutMs = 5000) {
    const normalizedText = text.trim();
    if (!normalizedText) {
      throw new Error('Missing text for browser-wait-for-text action.');
    }
    await this.runActionWithForensics('browser-wait-for-text', async (page) => {
      try {
        await page.getByText(normalizedText, { exact: false }).first().waitFor({ state: 'visible', timeout: timeoutMs });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'waitForText failed';
        throw new Error(`Timed out waiting for text "${normalizedText}" within ${timeoutMs}ms. ${message}`);
      }
    });
    return this.getSnapshot();
  }

  async assertSelector(selector: string) {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector) {
      throw new Error('Missing selector for browser-assert-selector action.');
    }
    await this.runActionWithForensics('browser-assert-selector', async (page) => {
      const count = await page.locator(normalizedSelector).count();
      if (count < 1) {
        throw new Error(`Assertion failed: selector "${normalizedSelector}" was not found on the current page.`);
      }
    });
    return this.getSnapshot();
  }

  async screenshot() {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const page = await this.getOrCreatePage();
    const filePath = await this.captureScreenshotInternal('manual');
    let pageTitle = '';
    try {
      pageTitle = await page.title();
    } catch {
      pageTitle = '';
    }
    const pageUrl = page.url();
    const capturedAt = nowIso();
    this.updateSnapshot({
      pageUrl,
      pageTitle,
      targetId: this.getTargetIdForPage(page),
      lastError: null,
    });
    this.withDiagnostic(`Manual screenshot captured: ${filePath}`);
    return {
      snapshot: this.getSnapshot(),
      screenshot: {
        path: filePath,
        pageTitle,
        pageUrl,
        capturedAt,
      } as BrowserScreenshotResult,
    };
  }

  async resetRuntime() {
    if (this.context && this.snapshot.mode === 'managed-browser') {
      await this.context.close();
    }
    if (this.cdpBrowser) {
      await this.cdpBrowser.close();
    }
    this.context = null;
    this.cdpBrowser = null;
    this.page = null;
    this.ownedDebugProcess = null;
    this.snapshot = {
      status: 'disconnected',
      kind: this.snapshot.kind,
      mode: 'managed-browser',
      sessionId: null,
      targetId: null,
      pageTitle: '',
      pageUrl: '',
      lastReadAt: null,
      lastError: null,
      connectedAt: null,
      isManagedSession: true,
      contextLabel: 'Managed browser session',
      usedFallback: false,
      diagnostics: [],
      profileName: null,
      profileDirectory: null,
    };
  }

  async dispose() {
    if (this.context && this.snapshot.mode === 'managed-browser') {
      await this.context.close();
    }
    if (this.cdpBrowser) {
      await this.cdpBrowser.close();
    }
    this.context = null;
    this.cdpBrowser = null;
    this.page = null;
    this.snapshot = {
      status: 'disconnected',
      kind: this.snapshot.kind,
      mode: this.snapshot.mode,
      sessionId: null,
      targetId: null,
      pageTitle: '',
      pageUrl: '',
      lastReadAt: null,
      lastError: null,
      connectedAt: null,
      isManagedSession: this.snapshot.mode === 'managed-browser',
      contextLabel: this.snapshot.contextLabel,
      usedFallback: this.snapshot.mode === 'managed-browser',
      diagnostics: this.snapshot.diagnostics,
      profileName: this.snapshot.profileName,
      profileDirectory: this.snapshot.profileDirectory,
    };
  }

  async listTabs() {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const tabs = await this.describeTabs();
    if (!tabs.length) {
      throw new Error('No browser tabs are currently open.');
    }
    const activeTab = tabs.find((tab) => tab.isActive) ?? tabs[0];
    const activePage = this.getActivePage();
    this.updateSnapshot({
      pageTitle: activeTab.title,
      pageUrl: activeTab.url,
      targetId: activeTab.targetId,
      lastError: null,
    });
    this.withDiagnostic(`Listed ${tabs.length} tab(s); active tab ${activeTab.index}.`);
    return {
      snapshot: this.getSnapshot(),
      tabs,
      activeTab,
    };
  }

  async switchTab(criteria: { index?: number; title?: string; urlContains?: string }) {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const tabs = await this.describeTabs();
    if (!tabs.length) {
      throw new Error('No browser tabs are currently open.');
    }

    let selected = tabs[0];
    if (Number.isFinite(criteria.index)) {
      const desiredIndex = Number(criteria.index);
      if (!Number.isInteger(desiredIndex) || desiredIndex < 1 || desiredIndex > tabs.length) {
        throw new Error(`Invalid tab index ${desiredIndex}. Available tab range is 1-${tabs.length}.`);
      }
      selected = tabs[desiredIndex - 1];
    } else if (criteria.title && criteria.title.trim()) {
      const token = criteria.title.trim().toLowerCase();
      const match = tabs.find((tab) => tab.title.toLowerCase().includes(token));
      if (!match) {
        throw new Error(`No tab matched title containing "${criteria.title}".`);
      }
      selected = match;
    } else if (criteria.urlContains && criteria.urlContains.trim()) {
      const token = criteria.urlContains.trim().toLowerCase();
      const match = tabs.find((tab) => tab.url.toLowerCase().includes(token));
      if (!match) {
        throw new Error(`No tab matched URL containing "${criteria.urlContains}".`);
      }
      selected = match;
    } else {
      throw new Error('Switch tab requires one of: index, title, or urlContains.');
    }

    const pages = this.getOpenPages();
    const selectedPage = pages[selected.index - 1];
    if (!selectedPage) {
      throw new Error(`Unable to resolve selected tab ${selected.index} to an attachable page.`);
    }
    await selectedPage.bringToFront();
    this.page = selectedPage;
    this.bindPageListeners(selectedPage);
    let title = '';
    try {
      title = await selectedPage.title();
    } catch {
      title = '';
    }
    this.updateSnapshot({
      pageTitle: title,
      pageUrl: selectedPage.url(),
      targetId: `tab-${selected.index}`,
      lastError: null,
    });
    this.withDiagnostic(`Switched to tab ${selected.index}: ${selectedPage.url() || '(blank)'}`);
    return {
      snapshot: this.getSnapshot(),
      selectedTab: {
        ...selected,
        title,
        url: selectedPage.url(),
        isActive: true,
      } as BrowserTabDescriptor,
    };
  }

  async closeTab(index: number) {
    if (!this.context || this.snapshot.status !== 'connected') {
      await this.connect(this.snapshot.kind);
    }
    const tabs = await this.describeTabs();
    if (!tabs.length) {
      throw new Error('No browser tabs are currently open.');
    }
    if (!Number.isInteger(index) || index < 1 || index > tabs.length) {
      throw new Error(`Invalid tab index ${index}. Available tab range is 1-${tabs.length}.`);
    }

    const pages = this.getOpenPages();
    const page = pages[index - 1];
    if (!page) {
      throw new Error(`Unable to resolve tab ${index} for close operation.`);
    }
    await page.close();
    const remainingPages = this.getOpenPages();
    const nextPage = remainingPages[0] ?? (await this.context!.newPage());
    this.page = nextPage;
    this.bindPageListeners(nextPage);
    await nextPage.bringToFront();
    let title = '';
    try {
      title = await nextPage.title();
    } catch {
      title = '';
    }
    this.updateSnapshot({
      pageTitle: title,
      pageUrl: nextPage.url(),
      targetId: this.getTargetIdForPage(nextPage),
      lastError: null,
    });
    this.withDiagnostic(`Closed tab ${index}; active tab now ${this.snapshot.targetId ?? '(unknown)'}.`);
    return {
      snapshot: this.getSnapshot(),
      closedTabIndex: index,
    };
  }
}
