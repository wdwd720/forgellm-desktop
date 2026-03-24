import path from 'node:path';

const { app, BrowserWindow, ipcMain, shell } = require('electron');

import type { IpcMainInvokeEvent } from 'electron';
import { finalizeBrowserStepPayload } from '@/lib/browser-sequence';
import type {
  AssistantPackageWritePayload,
  BrowserSkillHealthReportWritePayload,
  BrowserSkillPackageWritePayload,
  BrowserSkillPatchProposalWritePayload,
  BrowserSequenceStep,
  BrowserStepType,
  PreparedDatasetExportFilePayload,
  ProjectTrainingDraftManifestPayload,
  WorkspaceConfig,
  WorkspaceSnapshot,
} from '@/types/mvp';

import {
  importWorkspaceFiles,
  importWorkspaceFolder,
  loadWorkspaceSnapshot,
  readWorkspaceSourceText,
  saveWorkspaceSnapshot,
} from './workspace-storage';

import {
  prepareWorkspaceSource,
  readPreparedSource,
  verifyBrowserSkillHealthReportFiles,
  verifyBrowserSkillPackageFiles,
  verifyBrowserSkillPatchProposalFiles,
  verifyInstalledAssistantPackageManifest,
  verifyTrainingDraftManifest,
  writeBrowserSkillHealthReport,
  writeBrowserSkillPackage,
  writeBrowserSkillPatchProposal,
  writeInstalledAssistantPackage,
  writeDatasetExport,
  writeBrowserRunEvidenceBundle,
  writeTrainingDraftManifest,
} from './workspace-prep';
import { normalizeBrowserIntent } from './browser-intent-normalizer';
import { LocalBrowserBridge, type BrowserBridgeKind } from './browser-bridge';
import { ExtensionBridge } from './extension-bridge';

let mainWindow: InstanceType<typeof BrowserWindow> | null = null;
const browserBridge = new LocalBrowserBridge();
const extensionBridge = new ExtensionBridge();

const createWindow = async () => {
  mainWindow = new BrowserWindow({
    width: 1560,
    height: 980,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#07090d',
    frame: false,
    autoHideMenuBar: true,
    title: 'ForgeLLM Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    show: false,
  });

  const windowState = () => {
    if (!mainWindow) {
      return;
    }

    mainWindow.webContents.send('window-state', {
      isFocused: mainWindow.isFocused(),
      isMaximized: mainWindow.isMaximized(),
    });
  };

  mainWindow.on('focus', windowState);
  mainWindow.on('blur', windowState);
  mainWindow.on('maximize', windowState);
  mainWindow.on('unmaximize', windowState);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    windowState();
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
};

app.whenReady().then(() => {
  app.setName('ForgeLLM Desktop');

  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) {
      return false;
    }

    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }

    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('workspace:load-snapshot', (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig) =>
    loadWorkspaceSnapshot(workspace),
  );
  ipcMain.handle('workspace:save-snapshot', (_event: IpcMainInvokeEvent, snapshot: WorkspaceSnapshot) =>
    saveWorkspaceSnapshot(snapshot),
  );
  ipcMain.handle('workspace:import-files', (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig) =>
    importWorkspaceFiles(workspace),
  );
  ipcMain.handle('workspace:import-folder', (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig) =>
    importWorkspaceFolder(workspace),
  );
  ipcMain.handle(
    'workspace:prepare-source',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, source: any) => prepareWorkspaceSource(workspace, source),
  );
  ipcMain.handle(
    'workspace:read-prepared-source',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, sourceId: string) => readPreparedSource(workspace, sourceId),
  );
  ipcMain.handle(
    'workspace:read-source-text',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, source: any) => readWorkspaceSourceText(workspace, source),
  );
  ipcMain.handle(
    'workspace:write-dataset-export',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, exportPayload: PreparedDatasetExportFilePayload) =>
      writeDatasetExport(workspace, exportPayload),
  );
  ipcMain.handle(
    'workspace:write-browser-run-evidence-bundle',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, bundle: any) =>
      writeBrowserRunEvidenceBundle(workspace, bundle),
  );
  ipcMain.handle(
    'workspace:write-training-draft-manifest',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, manifestPayload: ProjectTrainingDraftManifestPayload) =>
      writeTrainingDraftManifest(workspace, manifestPayload),
  );
  ipcMain.handle(
    'workspace:verify-training-draft-manifest',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, manifestPath: string) =>
      verifyTrainingDraftManifest(workspace, manifestPath),
  );
  ipcMain.handle(
    'workspace:write-installed-assistant-package',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, payload: AssistantPackageWritePayload) =>
      writeInstalledAssistantPackage(workspace, payload),
  );
  ipcMain.handle(
    'workspace:verify-installed-assistant-package-manifest',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, manifestPath: string) =>
      verifyInstalledAssistantPackageManifest(workspace, manifestPath),
  );
  ipcMain.handle(
    'workspace:write-browser-skill-package',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, payload: BrowserSkillPackageWritePayload) =>
      writeBrowserSkillPackage(workspace, payload),
  );
  ipcMain.handle(
    'workspace:verify-browser-skill-package-files',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, manifestPath: string) =>
      verifyBrowserSkillPackageFiles(workspace, manifestPath),
  );
  ipcMain.handle(
    'workspace:write-browser-skill-patch-proposal',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, payload: BrowserSkillPatchProposalWritePayload) =>
      writeBrowserSkillPatchProposal(workspace, payload),
  );
  ipcMain.handle(
    'workspace:verify-browser-skill-patch-proposal-files',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, proposalPath: string) =>
      verifyBrowserSkillPatchProposalFiles(workspace, proposalPath),
  );
  ipcMain.handle(
    'workspace:write-browser-skill-health-report',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, payload: BrowserSkillHealthReportWritePayload) =>
      writeBrowserSkillHealthReport(workspace, payload),
  );
  ipcMain.handle(
    'workspace:verify-browser-skill-health-report-files',
    (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, latestPath: string, historyPath: string) =>
      verifyBrowserSkillHealthReportFiles(workspace, latestPath, historyPath),
  );
  ipcMain.handle('workspace:normalize-browser-intent', (_event: IpcMainInvokeEvent, prompt: string) =>
    normalizeBrowserIntent(prompt),
  );
  ipcMain.handle(
    'workspace:execute-action',
    async (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, type: string, payload: any) => {
      const describeMode = (mode: string) =>
        mode === 'browser-extension'
          ? 'browser extension'
          : mode === 'attached-debug-browser'
            ? 'attached debug browser'
            : mode === 'real-profile-debug-browser'
              ? 'real-profile debug browser'
              : 'managed fallback browser';

      const getPreferredBridgeSnapshot = () => {
        const extSnapshot = extensionBridge.getSnapshot();
        if (extSnapshot.status === 'connected') {
          return extSnapshot;
        }
        const bbSnapshot = browserBridge.getSnapshot();
        if (bbSnapshot.status === 'connected' && bbSnapshot.mode !== 'managed-browser') {
          return bbSnapshot;
        }
        return bbSnapshot;
      };

      let activeBridgeForRequest: typeof extensionBridge | typeof browserBridge | null = null;
      const getActiveBridgeSnapshotForMeta = () => {
        if (activeBridgeForRequest === extensionBridge) {
          return extensionBridge.getSnapshot();
        }
        if (activeBridgeForRequest === browserBridge) {
          return browserBridge.getSnapshot();
        }
        if (payload?.bridgeMode === 'browser-extension' || payload?._preferredTargetMode === 'browser-extension') {
          return extensionBridge.getSnapshot();
        }
        return getPreferredBridgeSnapshot();
      };

      const getActiveBridge = () => {
        const targetMode = payload?._preferredTargetMode || payload?._currentTargetMode || payload?.bridgeMode;
        const extStatus = extensionBridge.getSnapshot().status;
        const bbSnapshot = browserBridge.getSnapshot();

        if (extStatus === 'connected') {
          activeBridgeForRequest = extensionBridge;
          return extensionBridge;
        }

        if (bbSnapshot.status === 'connected' && bbSnapshot.mode !== 'managed-browser') {
          activeBridgeForRequest = browserBridge;
          return browserBridge;
        }

        if (targetMode === 'browser-extension') {
          activeBridgeForRequest = extensionBridge;
          return extensionBridge;
        }

        activeBridgeForRequest = browserBridge;
        return browserBridge;
      };

      class SequenceReferenceError extends Error {
        token: string;

        constructor(token: string, message: string) {
          super(message);
          this.name = 'SequenceReferenceError';
          this.token = token;
        }
      }

      const sequenceReferencePattern = /\$step(\d+)\.([A-Za-z][A-Za-z0-9_]*)/g;

      const buildSequenceStepOutput = (actionType: string, result: any): Record<string, any> | null => {
        if (actionType === 'browser-read-page') {
          const page = result?.extraMeta?.page ?? null;
          return {
            title: String(page?.title ?? result?.browserAction?.result?.title ?? ''),
            url: String(page?.url ?? result?.browserAction?.result?.url ?? ''),
            text: String(page?.text ?? ''),
          };
        }

        if (actionType === 'browser-get-element-text') {
          const elementText = result?.browserAction?.result ?? {};
          return {
            selector: String(elementText?.selector ?? ''),
            text: String(elementText?.text ?? ''),
          };
        }

        if (actionType === 'browser-screenshot') {
          const screenshot = result?.extraMeta?.screenshot ?? result?.browserAction?.result ?? {};
          return {
            path: String(screenshot?.path ?? ''),
            url: String(screenshot?.pageUrl ?? ''),
            title: String(screenshot?.pageTitle ?? ''),
            capturedAt: String(screenshot?.capturedAt ?? ''),
          };
        }

        if (actionType === 'browser-list-tabs') {
          const tabs = Array.isArray(result?.extraMeta?.tabs) ? result.extraMeta.tabs : [];
          const activeTab = result?.extraMeta?.activeTab ?? result?.browserAction?.result?.activeTab ?? null;
          return {
            tabs,
            count: tabs.length,
            activeTabIndex: Number.isFinite(activeTab?.index) ? Number(activeTab.index) : 0,
            activeUrl: String(activeTab?.url ?? ''),
            activeTitle: String(activeTab?.title ?? ''),
          };
        }

        if (actionType === 'browser-switch-tab') {
          const selectedTab = result?.extraMeta?.selectedTab ?? result?.browserAction?.result?.selectedTab ?? null;
          return {
            tabIndex: Number.isFinite(selectedTab?.index) ? Number(selectedTab.index) : 0,
            url: String(selectedTab?.url ?? ''),
            title: String(selectedTab?.title ?? ''),
          };
        }

        if (actionType === 'browser-go-to-url' || actionType === 'browser-navigate') {
          const navigation = result?.browserAction?.result ?? {};
          return {
            url: String(navigation?.finalUrl ?? ''),
            requestedUrl: String(navigation?.requestedUrl ?? ''),
            targetId: navigation?.targetId ?? null,
          };
        }

        if (actionType === 'browser-new-tab') {
          const newTab = result?.browserAction?.result?.newTab ?? result?.browserAction?.result?.activeTab ?? null;
          return {
            tabIndex: Number.isFinite(newTab?.index) ? Number(newTab.index) : 0,
            url: String(newTab?.url ?? ''),
            title: String(newTab?.title ?? ''),
            targetId: newTab?.targetId ?? null,
          };
        }

        if (actionType === 'browser-wait-for-url') {
          const urlWait = result?.browserAction?.result ?? {};
          return {
            matchedUrl: String(urlWait?.matchedUrl ?? ''),
            url: typeof urlWait?.url === 'string' ? urlWait.url : null,
            urlContains: typeof urlWait?.urlContains === 'string' ? urlWait.urlContains : null,
            timeoutMs: Number.isFinite(urlWait?.timeoutMs) ? Number(urlWait.timeoutMs) : 0,
          };
        }

        return null;
      };

      const resolveSequenceStringReferences = (
        value: string,
        completedSteps: Array<{ output: Record<string, any> | null }>,
      ) =>
        value.replace(sequenceReferencePattern, (token, rawStepNumber, field) => {
          const stepNumber = Number.parseInt(String(rawStepNumber), 10);
          if (!Number.isFinite(stepNumber) || stepNumber < 1) {
            throw new SequenceReferenceError(
              token,
              `Invalid browser sequence reference "${token}": step number must be 1 or greater.`,
            );
          }

          if (stepNumber > completedSteps.length) {
            throw new SequenceReferenceError(
              token,
              `Invalid browser sequence reference "${token}": step ${stepNumber} is not available yet.`,
            );
          }

          const referencedStep = completedSteps[stepNumber - 1];
          const output = referencedStep?.output;
          if (!output || typeof output !== 'object') {
            throw new SequenceReferenceError(
              token,
              `Invalid browser sequence reference "${token}": step ${stepNumber} has no structured output.`,
            );
          }

          if (!Object.prototype.hasOwnProperty.call(output, field)) {
            throw new SequenceReferenceError(
              token,
              `Invalid browser sequence reference "${token}": step ${stepNumber} has no field "${field}".`,
            );
          }

          const referencedValue = output[field];
          if (referencedValue === null || referencedValue === undefined) {
            throw new SequenceReferenceError(
              token,
              `Invalid browser sequence reference "${token}": step ${stepNumber} field "${field}" is empty.`,
            );
          }

          if (typeof referencedValue === 'object') {
            throw new SequenceReferenceError(
              token,
              `Invalid browser sequence reference "${token}": step ${stepNumber} field "${field}" is not substitutable.`,
            );
          }

          return String(referencedValue);
        });

      const resolveSequencePayloadTemplate = (
        payloadTemplate: Record<string, any>,
        completedSteps: Array<{ output: Record<string, any> | null }>,
      ) => {
        const resolvedPayload: Record<string, any> = {};
        Object.entries(payloadTemplate).forEach(([key, value]) => {
          if (typeof value === 'string') {
            resolvedPayload[key] = resolveSequenceStringReferences(value, completedSteps);
            return;
          }
          resolvedPayload[key] = value;
        });
        return resolvedPayload;
      };

      const extensionSequenceTargetedActions = new Set([
        'browser-read-page',
        'browser-click',
        'browser-type',
        'browser-press-key',
        'browser-wait-for-selector',
        'browser-wait-for-text',
        'browser-assert-selector',
        'browser-screenshot',
        'browser-go-to-url',
        'browser-navigate',
        'browser-clear-field',
        'browser-wait-for-url',
        'browser-get-element-text',
      ]);

      const resolveExtensionTargetOptions = (
        actionType: string,
        executionOptions: { currentSequenceTabId?: number | null },
        bridge: typeof extensionBridge | typeof browserBridge,
      ) => {
        if (bridge !== extensionBridge || !extensionSequenceTargetedActions.has(actionType)) {
          return undefined;
        }
        const tabId = executionOptions.currentSequenceTabId;
        if (!Number.isInteger(tabId) || Number(tabId) <= 0) {
          return undefined;
        }
        return { tabId: Number(tabId) };
      };

      const withExtensionTabId = (
        bridge: typeof extensionBridge | typeof browserBridge,
        result: Record<string, any> | null | undefined,
      ) => {
        if (!result || bridge !== extensionBridge) {
          return result;
        }
        return {
          ...result,
          tabId: extensionBridge.getCurrentTabId(),
        };
      };

      const executeBrowserAction = async (
        actionType: string,
        actionPayload: any = {},
        executionOptions: { currentSequenceTabId?: number | null } = {},
      ) => {
        const bridge: any = getActiveBridge();
        const extensionTargetOptions = resolveExtensionTargetOptions(actionType, executionOptions, bridge);

        if (actionType === 'browser-navigate' || actionType === 'browser-go-to-url') {
          const navigation =
            bridge === extensionBridge
              ? await bridge.goToUrl(String(actionPayload?.url ?? ''), extensionTargetOptions)
              : await bridge.goToUrl(String(actionPayload?.url ?? ''));
          return {
            snapshot: navigation.snapshot,
            data: `Navigated ${navigation.snapshot.contextLabel.toLowerCase()} to ${navigation.navigation.finalUrl || actionPayload?.url || 'the requested URL'}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, navigation.navigation),
            },
          };
        }

        if (actionType === 'browser-new-tab') {
          const result = await bridge.newTab(typeof actionPayload?.url === 'string' ? actionPayload.url : undefined);
          return {
            snapshot: result.snapshot,
            data: `Opened tab ${result.newTab.index}: ${result.newTab.url || '(blank)'}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                newTab: result.newTab,
                activeTab: result.activeTab,
              }),
            },
          };
        }

        if (actionType === 'browser-read-page') {
          const result = bridge === extensionBridge ? await bridge.readPage(extensionTargetOptions) : await bridge.readPage();
          return {
            snapshot: result.snapshot,
            data: [
              `Title: ${result.page.title || '(untitled)'}`,
              `URL: ${result.page.url || '(unknown)'}`,
              '',
              'Page text excerpt:',
              result.page.text || '(No visible text extracted from this page.)',
            ].join('\n'),
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                title: result.page.title || '',
                url: result.page.url || '',
                textLength: String(result.page.text || '').length,
              }),
            },
            extraMeta: { page: result.page },
          };
        }

        if (actionType === 'browser-refresh') {
          const snapshot = await bridge.refresh();
          return {
            snapshot,
            data: `Refreshed ${snapshot.pageUrl || 'current page'}.`,
            browserAction: {
              type: actionType,
              result: { pageUrl: snapshot.pageUrl, targetId: snapshot.targetId },
            },
          };
        }

        if (actionType === 'browser-back') {
          const snapshot = await bridge.back();
          return {
            snapshot,
            data: `Navigated back. Current page: ${snapshot.pageUrl || 'unknown'}.`,
            browserAction: {
              type: actionType,
              result: { pageUrl: snapshot.pageUrl, targetId: snapshot.targetId },
            },
          };
        }

        if (actionType === 'browser-click') {
          const selector = String(actionPayload?.selector ?? '');
          const snapshot = bridge === extensionBridge ? await bridge.click(selector, extensionTargetOptions) : await bridge.click(selector);
          return {
            snapshot,
            data: `Clicked selector ${selector}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, { selector, pageUrl: snapshot.pageUrl, targetId: snapshot.targetId }),
            },
          };
        }

        if (actionType === 'browser-type') {
          const selector = String(actionPayload?.selector ?? '');
          const text = String(actionPayload?.text ?? '');
          const snapshot =
            bridge === extensionBridge
              ? await bridge.type(selector, text, extensionTargetOptions)
              : await bridge.type(selector, text);
          return {
            snapshot,
            data: `Typed ${text.length} characters into ${selector}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                selector,
                length: text.length,
                pageUrl: snapshot.pageUrl,
                targetId: snapshot.targetId,
              }),
            },
          };
        }

        if (actionType === 'browser-clear-field') {
          const selector = String(actionPayload?.selector ?? '');
          const snapshot =
            bridge === extensionBridge
              ? await bridge.clearField(selector, extensionTargetOptions)
              : await bridge.clearField(selector);
          return {
            snapshot,
            data: `Cleared field ${selector}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                selector,
                cleared: true,
                pageUrl: snapshot.pageUrl,
                targetId: snapshot.targetId,
              }),
            },
          };
        }

        if (actionType === 'browser-press-key') {
          const key = String(actionPayload?.key ?? '');
          const snapshot = bridge === extensionBridge ? await bridge.pressKey(key, extensionTargetOptions) : await bridge.pressKey(key);
          return {
            snapshot,
            data: `Pressed key ${key}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, { key, pageUrl: snapshot.pageUrl, targetId: snapshot.targetId }),
            },
          };
        }

        if (actionType === 'browser-wait-for-selector') {
          const selector = String(actionPayload?.selector ?? '');
          const timeoutMs = Number.isFinite(actionPayload?.timeoutMs) ? Number(actionPayload.timeoutMs) : 5000;
          const snapshot =
            bridge === extensionBridge
              ? await bridge.waitForSelector(selector, timeoutMs, extensionTargetOptions)
              : await bridge.waitForSelector(selector, timeoutMs);
          return {
            snapshot,
            data: `Waited for selector ${selector} (${timeoutMs}ms timeout).`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                selector,
                timeoutMs,
                matched: true,
                pageUrl: snapshot.pageUrl,
                targetId: snapshot.targetId,
              }),
            },
          };
        }

        if (actionType === 'browser-wait-for-text') {
          const text = String(actionPayload?.text ?? '');
          const timeoutMs = Number.isFinite(actionPayload?.timeoutMs) ? Number(actionPayload.timeoutMs) : 5000;
          const snapshot =
            bridge === extensionBridge
              ? await bridge.waitForText(text, timeoutMs, extensionTargetOptions)
              : await bridge.waitForText(text, timeoutMs);
          return {
            snapshot,
            data: `Waited for text "${text}" (${timeoutMs}ms timeout).`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                text,
                timeoutMs,
                matched: true,
                pageUrl: snapshot.pageUrl,
                targetId: snapshot.targetId,
              }),
            },
          };
        }

        if (actionType === 'browser-wait-for-url') {
          const url = typeof actionPayload?.url === 'string' ? actionPayload.url : '';
          const urlContains = typeof actionPayload?.urlContains === 'string' ? actionPayload.urlContains : '';
          if ((url ? 1 : 0) + (urlContains ? 1 : 0) !== 1) {
            throw new Error('browser-wait-for-url requires exactly one of "url" or "urlContains".');
          }
          const timeoutMs = Number.isFinite(actionPayload?.timeoutMs) ? Number(actionPayload.timeoutMs) : 5000;
          const result =
            bridge === extensionBridge
              ? await bridge.waitForUrl({ url, urlContains, timeoutMs }, extensionTargetOptions)
              : await bridge.waitForUrl({ url, urlContains, timeoutMs });
          const waitResult = result.urlWait ?? {};
          const matchedUrl = String(waitResult.matchedUrl ?? result.snapshot.pageUrl ?? '');
          return {
            snapshot: result.snapshot,
            data: url
              ? `Waited for URL "${url}" (${timeoutMs}ms timeout). Matched: ${matchedUrl || '(unknown)'}.`
              : `Waited for URL containing "${urlContains}" (${timeoutMs}ms timeout). Matched: ${matchedUrl || '(unknown)'}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                matchedUrl,
                url: url || null,
                urlContains: urlContains || null,
                timeoutMs,
              }),
            },
          };
        }

        if (actionType === 'browser-assert-selector') {
          const selector = String(actionPayload?.selector ?? '');
          const snapshot =
            bridge === extensionBridge
              ? await bridge.assertSelector(selector, extensionTargetOptions)
              : await bridge.assertSelector(selector);
          return {
            snapshot,
            data: `Asserted selector ${selector} exists.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                selector,
                asserted: true,
                pageUrl: snapshot.pageUrl,
                targetId: snapshot.targetId,
              }),
            },
          };
        }

        if (actionType === 'browser-get-element-text') {
          const selector = String(actionPayload?.selector ?? '');
          const result =
            bridge === extensionBridge
              ? await bridge.getElementText(selector, extensionTargetOptions)
              : await bridge.getElementText(selector);
          const text = String(result?.elementText?.text ?? '');
          return {
            snapshot: result.snapshot,
            data: [
              `Selector: ${selector}`,
              `Text length: ${text.length}`,
              '',
              text || '(Element text was empty.)',
            ].join('\n'),
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                selector,
                text,
                textLength: text.length,
              }),
            },
          };
        }

        if (actionType === 'browser-screenshot') {
          const result =
            bridge === extensionBridge ? await bridge.screenshot(extensionTargetOptions) : await bridge.screenshot();
          return {
            snapshot: result.snapshot,
            data: [
              `Screenshot saved: ${result.screenshot.path}`,
              `Title: ${result.screenshot.pageTitle || '(untitled)'}`,
              `URL: ${result.screenshot.pageUrl || '(unknown)'}`,
            ].join('\n'),
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                path: result.screenshot.path,
                pageTitle: result.screenshot.pageTitle || '',
                pageUrl: result.screenshot.pageUrl || '',
                capturedAt: result.screenshot.capturedAt,
              }),
            },
            extraMeta: { screenshot: result.screenshot },
          };
        }

        if (actionType === 'browser-list-tabs') {
          const result = await bridge.listTabs();
          const lines = result.tabs.map(
            (tab: any) => `${tab.isActive ? '*' : ' '} [${tab.index}] ${tab.title || '(untitled)'} - ${tab.url || '(blank)'}`,
          );
          return {
            snapshot: result.snapshot,
            data: [`Active tab: ${result.activeTab.index}`, ...lines].join('\n'),
            browserAction: {
              type: actionType,
              result: {
                tabs: result.tabs,
                activeTab: result.activeTab,
              },
            },
            extraMeta: { tabs: result.tabs, activeTab: result.activeTab },
          };
        }

        if (actionType === 'browser-switch-tab') {
          const index = Number.isFinite(actionPayload?.index) ? Number(actionPayload.index) : undefined;
          const title = typeof actionPayload?.title === 'string' ? actionPayload.title : undefined;
          const urlContains = typeof actionPayload?.urlContains === 'string' ? actionPayload.urlContains : undefined;
          const result = await bridge.switchTab({ index, title, urlContains });
          return {
            snapshot: result.snapshot,
            data: `Switched to tab ${result.selectedTab.index}: ${result.selectedTab.title || '(untitled)'} - ${result.selectedTab.url || '(blank)'}`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                selectedTab: result.selectedTab,
              }),
            },
            extraMeta: { selectedTab: result.selectedTab },
          };
        }

        if (actionType === 'browser-close-tab') {
          const index = Number(actionPayload?.index);
          const result = await bridge.closeTab(index);
          return {
            snapshot: result.snapshot,
            data: `Closed tab ${result.closedTabIndex}. Active tab is now ${result.snapshot.targetId ?? 'unknown'}.`,
            browserAction: {
              type: actionType,
              result: withExtensionTabId(bridge, {
                closedTabIndex: result.closedTabIndex,
                activeTargetId: result.snapshot.targetId ?? null,
              }),
            },
            extraMeta: { closedTabIndex: result.closedTabIndex },
          };
        }

        throw new Error(`Unsupported browser action type: ${actionType}`);
      };

      try {
        if (type === 'connect-browser') {
          if (payload?.bridgeMode === 'browser-extension') {
            const timeoutMs = Number.isFinite(payload?.timeoutMs) ? Math.max(1000, Number(payload.timeoutMs)) : 6000;
            const snapshot = await extensionBridge.waitForConnected(timeoutMs);
            return {
              success: true,
              data: `Connected to browser extension bridge.`,
              meta: {
                browserBridge: snapshot,
                browserAction: {
                  type,
                  result: { bridgeMode: 'browser-extension', connected: true },
                },
              },
            };
          }

          const kind = (payload?.browserKind as BrowserBridgeKind | undefined) ?? 'chrome';
          const attachOnly = Boolean(payload?.attachOnly);
          const existingDebugOnly = Boolean(payload?.existingDebugOnly);
          const profileName =
            typeof payload?.profileName === 'string' && payload.profileName.trim().length > 0
              ? payload.profileName.trim()
              : undefined;
          const snapshot = await browserBridge.connect(kind, { attachOnly, profileName, existingDebugOnly });
          const activeSnapshot = getPreferredBridgeSnapshot();
          const modeLabel = describeMode(snapshot.mode);
          const activeModeLabel = describeMode(activeSnapshot.mode);
          return {
            success: true,
            data: snapshot.usedFallback
              ? `Connected to ${modeLabel} (${snapshot.kind}). Fallback reason: ${snapshot.lastError ?? 'Real browser attach path unavailable.'}${activeSnapshot.mode !== snapshot.mode ? ` Active backend remains ${activeModeLabel}.` : ''}`
              : `Connected to ${modeLabel} (${snapshot.kind})${snapshot.profileName ? ` using profile ${snapshot.profileName}` : ''}${existingDebugOnly ? ' via existing-debug mode' : ''}${attachOnly ? ' in attach-only mode.' : '.'}${activeSnapshot.mode !== snapshot.mode ? ` Active backend remains ${activeModeLabel}.` : ''}`,
            meta: {
              browserBridge: activeSnapshot,
              browserAction: {
                type,
                result: {
                  requestedKind: kind,
                  requestedAttachOnly: attachOnly,
                  requestedExistingDebugOnly: existingDebugOnly,
                  requestedProfileName: profileName ?? null,
                  connectedMode: snapshot.mode,
                },
              },
            },
          };
        }

        if (type === 'browser-reset') {
          await browserBridge.resetRuntime();
          extensionBridge.resetRuntime();
          return {
            success: true,
            data: 'Browser runtime reset.',
            meta: {
              browserBridge: getPreferredBridgeSnapshot(),
              browserAction: {
                type,
                result: { reset: true },
              },
            },
          };
        }

        if (type === 'browser-run-sequence') {
          const steps = Array.isArray(payload?.steps) ? (payload.steps as BrowserSequenceStep[]) : [];
          if (!steps.length) {
            throw new Error('browser-run-sequence requires a non-empty steps array.');
          }

          const allowedStepTypes = new Set([
            'browser-read-page',
            'browser-click',
            'browser-type',
            'browser-press-key',
            'browser-wait-for-selector',
            'browser-wait-for-text',
            'browser-assert-selector',
            'browser-screenshot',
            'browser-list-tabs',
            'browser-switch-tab',
            'browser-close-tab',
            'browser-new-tab',
            'browser-go-to-url',
            'browser-navigate',
            'browser-clear-field',
            'browser-wait-for-url',
            'browser-get-element-text',
          ]);

          const stepTrace: any[] = [];
          let lastSnapshot = getActiveBridgeSnapshotForMeta();
          let currentSequenceTabId: number | null = null;

          for (let index = 0; index < steps.length; index += 1) {
            const step = steps[index] ?? {};
            const stepType = String(step?.type ?? '').trim();
            const stepRaw = typeof step?.raw === 'string' && step.raw.trim() ? step.raw : stepType;
            const legacyPayload = (step as any)?.payload;
            const stepPayloadTemplate =
              step?.payloadTemplate && typeof step.payloadTemplate === 'object' && !Array.isArray(step.payloadTemplate)
                ? step.payloadTemplate
                : legacyPayload && typeof legacyPayload === 'object' && !Array.isArray(legacyPayload)
                  ? legacyPayload
                  : {};

            if (!allowedStepTypes.has(stepType)) {
              const parseError = `Invalid browser sequence step at index ${index}: unsupported action "${stepType || '(empty)'}".`;
              stepTrace.push({
                index,
                raw: stepRaw,
                type: stepType || '(empty)',
                payloadTemplate: stepPayloadTemplate,
                success: false,
                error: parseError,
              });
              return {
                success: false,
                error: parseError,
                data: parseError,
                meta: {
                  browserBridge: {
                    ...lastSnapshot,
                    lastError: parseError,
                  },
                  browserSequence: {
                    status: 'failed',
                    stopOnError: true,
                    stepCount: steps.length,
                    completedSteps: index,
                    failedStepIndex: index,
                    steps: stepTrace,
                  },
                },
              };
            }

            try {
              const resolvedPayloadTemplate = resolveSequencePayloadTemplate(stepPayloadTemplate, stepTrace);
              const finalizedPayload = finalizeBrowserStepPayload(stepType as BrowserStepType, resolvedPayloadTemplate);
              const result = await executeBrowserAction(stepType, finalizedPayload, {
                currentSequenceTabId,
              });
              const output = buildSequenceStepOutput(stepType, result);
              lastSnapshot = result.snapshot;
              if (result.snapshot?.mode === 'browser-extension') {
                currentSequenceTabId = extensionBridge.getCurrentTabId();
              }
              stepTrace.push({
                index,
                raw: stepRaw,
                type: stepType,
                payloadTemplate: stepPayloadTemplate,
                payload: finalizedPayload,
                success: true,
                result: result.browserAction?.result ?? null,
                output,
              });
            } catch (stepErr: any) {
              const stepErrorMessage = stepErr?.message || 'Sequence step failed.';
              stepTrace.push({
                index,
                raw: stepRaw,
                type: stepType,
                payloadTemplate: stepPayloadTemplate,
                success: false,
                error: stepErrorMessage,
                referenceToken: stepErr instanceof SequenceReferenceError ? stepErr.token : undefined,
              });
              return {
                success: false,
                error: `Browser sequence failed at step ${index + 1} (${stepType}): ${stepErrorMessage}`,
                data: `Sequence stopped on step ${index + 1}/${steps.length} (${stepType}).`,
                meta: {
                  browserBridge: {
                    ...lastSnapshot,
                    lastError: stepErrorMessage,
                  },
                  browserSequence: {
                    status: 'failed',
                    stopOnError: true,
                    stepCount: steps.length,
                    completedSteps: index,
                    failedStepIndex: index,
                    steps: stepTrace,
                  },
                },
              };
            }
          }

          return {
            success: true,
            data: `Browser sequence completed ${steps.length}/${steps.length} steps.`,
            meta: {
              browserBridge: lastSnapshot,
              browserAction: {
                type,
                result: {
                  stepCount: steps.length,
                  completedSteps: steps.length,
                },
              },
              browserSequence: {
                status: 'completed',
                stopOnError: true,
                stepCount: steps.length,
                completedSteps: steps.length,
                steps: stepTrace,
              },
            },
          };
        }

        const singleBrowserActions = new Set([
          'browser-navigate',
          'browser-go-to-url',
          'browser-new-tab',
          'browser-read-page',
          'browser-refresh',
          'browser-back',
          'browser-click',
          'browser-type',
          'browser-clear-field',
          'browser-press-key',
          'browser-wait-for-selector',
          'browser-wait-for-text',
          'browser-wait-for-url',
          'browser-assert-selector',
          'browser-get-element-text',
          'browser-screenshot',
          'browser-list-tabs',
          'browser-switch-tab',
          'browser-close-tab',
        ]);

        if (singleBrowserActions.has(type)) {
          const result = await executeBrowserAction(type, payload);
          return {
            success: true,
            data: result.data,
            meta: {
              browserBridge: result.snapshot,
              browserAction: result.browserAction,
              ...(result.extraMeta ?? {}),
            },
          };
        }

        if (type === 'open-url') {
          await shell.openExternal(payload.url);
          return { success: true };
        }

        if (type === 'open-file') {
          const absolutePath = path.resolve(payload.path);
          shell.showItemInFolder(absolutePath);
          return { success: true };
        }

        return { success: false, error: 'Unsupported action type.' };
      } catch (err: any) {
        const errorMessage = err?.message || 'Action executed with errors.';
        const shouldAttachBridgeMeta = String(type).startsWith('browser-') || type === 'connect-browser';
        const bridgeSnapshot = getActiveBridgeSnapshotForMeta();
        return {
          success: false,
          error: errorMessage,
          ...(shouldAttachBridgeMeta
            ? {
                meta: {
                  browserBridge: {
                    ...bridgeSnapshot,
                    lastError: errorMessage,
                  },
                },
              }
            : {}),
        };
      }
    },
  );

  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  void browserBridge.dispose();
  extensionBridge.dispose();
});
