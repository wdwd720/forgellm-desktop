import type { WorkspaceConfig, WorkspaceSnapshot, WorkspaceSourceRecord } from '@/types/mvp';

/// <reference types="vite/client" />

declare global {
  interface Window {
    forgeDesktop?: {
      platform: string;
      versions: {
        chrome: string;
        electron: string;
        node: string;
      };
      windowControls: {
        minimize: () => Promise<void>;
        toggleMaximize: () => Promise<boolean>;
        close: () => Promise<void>;
        isMaximized: () => Promise<boolean>;
      };
      onWindowStateChange: (
        callback: (state: { isFocused: boolean; isMaximized: boolean }) => void,
      ) => () => void;
      workspace: {
        loadSnapshot: (workspace: WorkspaceConfig) => Promise<WorkspaceSnapshot | null>;
        saveSnapshot: (snapshot: WorkspaceSnapshot) => Promise<void>;
        importFiles: (workspace: WorkspaceConfig) => Promise<WorkspaceSourceRecord[]>;
        importFolder: (workspace: WorkspaceConfig) => Promise<WorkspaceSourceRecord[]>;
        prepareSource: (workspace: WorkspaceConfig, source: WorkspaceSourceRecord) => Promise<Partial<WorkspaceSourceRecord>>;
        readPreparedSource: (workspace: WorkspaceConfig, sourceId: string) => Promise<{ sourceId: string; chunks: string[] } | null>;
        executeAction: (workspace: WorkspaceConfig, type: string, payload: any) => Promise<{ success: boolean; error?: string }>;
      };
    };
  }
}

export {};
