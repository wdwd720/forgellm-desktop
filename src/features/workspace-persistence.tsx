import { useEffect, useMemo, useRef, useState } from 'react';

import { workspaceEnvironment } from '@/app/environment/workspace';
import { useForgeStore } from '@/app/store/forge-store';
import type { WorkspaceSnapshot } from '@/types/mvp';

export const WorkspacePersistence = () => {
  const hasCompletedOnboarding = useForgeStore((state) => state.hasCompletedOnboarding);
  const workspace = useForgeStore((state) => state.workspace);
  const builderStyle = useForgeStore((state) => state.builderStyle);
  const assistants = useForgeStore((state) => state.assistants);
  const sources = useForgeStore((state) => state.sources);
  const selectedAssistantId = useForgeStore((state) => state.selectedAssistantId);
  const lastRoute = useForgeStore((state) => state.lastRoute);
  const activity = useForgeStore((state) => state.activity);
  const settings = useForgeStore((state) => state.settings);
  const hydrateWorkspaceSnapshot = useForgeStore((state) => state.hydrateWorkspaceSnapshot);
  const recordActivity = useForgeStore((state) => state.recordActivity);
  const [hasPersistedStoreHydrated, setHasPersistedStoreHydrated] = useState(() => useForgeStore.persist.hasHydrated());

  const workspaceKey = `${workspace.id}::${workspace.path}`;
  const snapshot = useMemo<WorkspaceSnapshot>(
    () => ({
      version: 1,
      updatedAt: new Date().toISOString(),
      workspace,
      builderStyle,
      assistants,
      sources,
      selectedAssistantId,
      lastRoute,
      activity,
      settings,
    }),
    [activity, assistants, builderStyle, lastRoute, selectedAssistantId, settings, sources, workspace],
  );

  const loadedKeyRef = useRef<string | null>(null);
  const hydratingRef = useRef(false);
  const initializedKeysRef = useRef(new Set<string>());
  const lastPersistedDescriptorRef = useRef<{ key: string; name: string; path: string; sourceCount: number } | null>(null);

  useEffect(() => {
    setHasPersistedStoreHydrated(useForgeStore.persist.hasHydrated());

    const unsubscribeHydrate = useForgeStore.persist.onHydrate(() => {
      setHasPersistedStoreHydrated(false);
    });
    const unsubscribeFinish = useForgeStore.persist.onFinishHydration(() => {
      setHasPersistedStoreHydrated(true);
    });

    return () => {
      unsubscribeHydrate();
      unsubscribeFinish();
    };
  }, []);

  useEffect(() => {
    if (
      !hasCompletedOnboarding ||
      !hasPersistedStoreHydrated ||
      loadedKeyRef.current === workspaceKey ||
      hydratingRef.current
    ) {
      return;
    }

    let cancelled = false;
    hydratingRef.current = true;

    void (async () => {
      try {
        const persisted = await workspaceEnvironment.loadSnapshot(workspace);

        if (cancelled) {
          return;
        }

        if (persisted) {
          hydrateWorkspaceSnapshot(persisted);
          lastPersistedDescriptorRef.current = {
            key: workspaceKey,
            name: persisted.workspace.name,
            path: persisted.workspace.path,
            sourceCount: persisted.sources.length,
          };
        } else if (!initializedKeysRef.current.has(workspaceKey)) {
          initializedKeysRef.current.add(workspaceKey);
          recordActivity({
            assistantId: null,
            category: 'System',
            title: 'Workspace initialized',
            summary: `${workspace.name} now has a local ForgeLLM workspace manifest.`,
            level: 'Info',
            detail: [`workspace.path=${workspace.path}`],
          });
        }

        loadedKeyRef.current = workspaceKey;
      } catch (error) {
        console.error('Failed to load workspace snapshot', error);
      } finally {
        hydratingRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hasCompletedOnboarding, hasPersistedStoreHydrated, hydrateWorkspaceSnapshot, recordActivity, workspace, workspaceKey]);

  useEffect(() => {
    if (
      !hasCompletedOnboarding ||
      !hasPersistedStoreHydrated ||
      hydratingRef.current ||
      loadedKeyRef.current !== workspaceKey
    ) {
      return;
    }

    const handle = window.setTimeout(() => {
      const previous = lastPersistedDescriptorRef.current;

      if (previous && previous.key === workspaceKey) {
        if (previous.name !== workspace.name || previous.path !== workspace.path) {
          recordActivity({
            assistantId: null,
            category: 'System',
            title: 'Workspace updated',
            summary: `${workspace.name} workspace settings were updated locally.`,
            level: 'Info',
            detail: [`workspace.path=${workspace.path}`],
          });
        } else if (previous.sourceCount !== snapshot.sources.length) {
          recordActivity({
            assistantId: null,
            category: 'System',
            title: 'Workspace updated',
            summary: `${workspace.name} workspace was updated due to source changes.`,
            level: 'Info',
            detail: [`sources.managed=${snapshot.sources.length}`],
          });
        }
      }

      lastPersistedDescriptorRef.current = {
        key: workspaceKey,
        name: workspace.name,
        path: workspace.path,
        sourceCount: snapshot.sources.length,
      };

      void workspaceEnvironment.saveSnapshot(snapshot).catch((error) => {
        console.error('Failed to save workspace snapshot', error);
      });
    }, 250);

    return () => {
      window.clearTimeout(handle);
    };
  }, [hasCompletedOnboarding, hasPersistedStoreHydrated, recordActivity, snapshot, workspace, workspaceKey]);

  return null;
};
