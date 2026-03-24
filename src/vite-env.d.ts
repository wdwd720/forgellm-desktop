import type {
  AssistantPackageManifestVerifyResult,
  AssistantPackageWritePayload,
  AssistantPackageWriteResult,
  BrowserIntentNormalizationOutcome,
  BrowserSkillHealthReportVerifyResult,
  BrowserSkillHealthReportWritePayload,
  BrowserSkillHealthReportWriteResult,
  BrowserSkillPackageVerifyResult,
  BrowserSkillPackageWritePayload,
  BrowserSkillPackageWriteResult,
  DatasetExportWriteResult,
  BrowserRunEvidenceBundle,
  BrowserRunEvidenceBundleWriteResult,
  BrowserSkillPatchProposalWritePayload,
  BrowserSkillPatchProposalWriteResult,
  BrowserSkillPatchProposalVerifyResult,
  PreparedDatasetExportFilePayload,
  ProjectTrainingDraftManifestPayload,
  TrainingDraftManifestVerifyResult,
  TrainingDraftManifestWriteResult,
  WorkspaceConfig,
  WorkspaceSnapshot,
  WorkspaceSourceTextReadResult,
  WorkspaceSourceRecord,
} from '@/types/mvp';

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
        readSourceText: (
          workspace: WorkspaceConfig,
          source: WorkspaceSourceRecord,
        ) => Promise<WorkspaceSourceTextReadResult | null>;
        writeDatasetExport: (
          workspace: WorkspaceConfig,
          exportPayload: PreparedDatasetExportFilePayload,
        ) => Promise<DatasetExportWriteResult>;
        writeBrowserRunEvidenceBundle: (
          workspace: WorkspaceConfig,
          bundle: BrowserRunEvidenceBundle,
        ) => Promise<BrowserRunEvidenceBundleWriteResult>;
        writeTrainingDraftManifest: (
          workspace: WorkspaceConfig,
          manifestPayload: ProjectTrainingDraftManifestPayload,
        ) => Promise<TrainingDraftManifestWriteResult>;
        verifyTrainingDraftManifest: (
          workspace: WorkspaceConfig,
          manifestPath: string,
        ) => Promise<TrainingDraftManifestVerifyResult>;
        writeInstalledAssistantPackage: (
          workspace: WorkspaceConfig,
          payload: AssistantPackageWritePayload,
        ) => Promise<AssistantPackageWriteResult>;
        verifyInstalledAssistantPackageManifest: (
          workspace: WorkspaceConfig,
          manifestPath: string,
        ) => Promise<AssistantPackageManifestVerifyResult>;
        writeBrowserSkillPackage: (
          workspace: WorkspaceConfig,
          payload: BrowserSkillPackageWritePayload,
        ) => Promise<BrowserSkillPackageWriteResult>;
        verifyBrowserSkillPackageFiles: (
          workspace: WorkspaceConfig,
          manifestPath: string,
        ) => Promise<BrowserSkillPackageVerifyResult>;
        writeBrowserSkillPatchProposal: (
          workspace: WorkspaceConfig,
          payload: BrowserSkillPatchProposalWritePayload,
        ) => Promise<BrowserSkillPatchProposalWriteResult>;
        verifyBrowserSkillPatchProposalFiles: (
          workspace: WorkspaceConfig,
          proposalPath: string,
        ) => Promise<BrowserSkillPatchProposalVerifyResult>;
        writeBrowserSkillHealthReport: (
          workspace: WorkspaceConfig,
          payload: BrowserSkillHealthReportWritePayload,
        ) => Promise<BrowserSkillHealthReportWriteResult>;
        verifyBrowserSkillHealthReportFiles: (
          workspace: WorkspaceConfig,
          latestPath: string,
          historyPath: string,
        ) => Promise<BrowserSkillHealthReportVerifyResult>;
        normalizeBrowserIntent: (prompt: string) => Promise<BrowserIntentNormalizationOutcome>;
        executeAction: (
          workspace: WorkspaceConfig,
          type: string,
          payload: any,
        ) => Promise<{ success: boolean; error?: string; data?: string; meta?: any }>;
      };
    };
  }
}

export {};
