import { useEffect } from 'react';

import { BrowserRouter, HashRouter } from 'react-router-dom';

import { useDesktopEnvironment } from '@/app/environment/desktop';
import { useForgeStore } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import { CommandPalette } from '@/components/ui/command-palette';
import { ToastRegion } from '@/components/ui/toast-region';
import { DialogHost } from '@/features/dialog-host';
import { WorkspacePersistence } from '@/features/workspace-persistence';
import { OnboardingPage } from '@/pages/onboarding';

import { AppRoutes } from './routes';

const isTypingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return ['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable;
};

export const App = () => {
  const environment = useDesktopEnvironment();
  const hasCompletedOnboarding = useForgeStore((state) => state.hasCompletedOnboarding);
  const toggleCommandPalette = useUIStore((state) => state.toggleCommandPalette);
  const setCommandPaletteOpen = useUIStore((state) => state.setCommandPaletteOpen);
  const Router = environment.isElectron ? HashRouter : BrowserRouter;

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'k' && (event.ctrlKey || event.metaKey) && !isTypingTarget(event.target)) {
        event.preventDefault();
        if (hasCompletedOnboarding) {
          toggleCommandPalette();
        }
      }

      if (event.key === 'Escape') {
        setCommandPaletteOpen(false);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hasCompletedOnboarding, setCommandPaletteOpen, toggleCommandPalette]);

  return hasCompletedOnboarding ? (
    <Router>
      <AppRoutes />
      <CommandPalette />
      <DialogHost />
      <WorkspacePersistence />
      <ToastRegion />
    </Router>
  ) : (
    <>
      <OnboardingPage />
      <DialogHost />
      <ToastRegion />
    </>
  );
};
