import path from 'node:path';

const { app, BrowserWindow, ipcMain, shell } = require('electron');

import type { IpcMainInvokeEvent } from 'electron';
import type { WorkspaceConfig, WorkspaceSnapshot } from '@/types/mvp';

import {
  importWorkspaceFiles,
  importWorkspaceFolder,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
} from './workspace-storage';

import { prepareWorkspaceSource, readPreparedSource } from './workspace-prep';

let mainWindow: InstanceType<typeof BrowserWindow> | null = null;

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
    'workspace:execute-action',
    async (_event: IpcMainInvokeEvent, workspace: WorkspaceConfig, type: string, payload: any) => {
      try {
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
        return { success: false, error: err.message || 'Action executed with errors.' };
      }
    }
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
