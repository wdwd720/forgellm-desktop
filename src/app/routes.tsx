import { useEffect } from 'react';

import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { normalizeRoute } from '@/app/navigation';
import { useForgeStore } from '@/app/store/forge-store';
import { AppShell } from '@/components/layout/app-shell';
import { ActivityPage } from '@/pages/activity';
import { AssistantsPage } from '@/pages/assistants';
import { BuildPage } from '@/pages/build';
import { HomePage } from '@/pages/home';
import { RunPage } from '@/pages/run';
import { SettingsPage } from '@/pages/settings';

const PersistedShell = () => {
  const location = useLocation();
  const setLastRoute = useForgeStore((state) => state.setLastRoute);

  useEffect(() => {
    if (location.pathname !== '/') {
      setLastRoute(normalizeRoute(location.pathname));
    }
  }, [location.pathname, setLastRoute]);

  return <AppShell />;
};

const IndexRedirect = () => {
  const lastRoute = useForgeStore((state) => state.lastRoute);
  return <Navigate replace to={normalizeRoute(lastRoute || '/home')} />;
};

export const AppRoutes = () => (
  <Routes>
    <Route element={<PersistedShell />}>
      <Route index element={<IndexRedirect />} />
      <Route path="/home" element={<HomePage />} />
      <Route path="/assistants" element={<AssistantsPage />} />
      <Route path="/build" element={<BuildPage />} />
      <Route path="/run" element={<RunPage />} />
      <Route path="/activity" element={<ActivityPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/browser" element={<Navigate replace to="/home" />} />
      <Route path="/overview" element={<Navigate replace to="/home" />} />
      <Route path="/projects" element={<Navigate replace to="/assistants" />} />
      <Route path="/datasets" element={<Navigate replace to="/build" />} />
      <Route path="/builder" element={<Navigate replace to="/build" />} />
      <Route path="/capabilities" element={<Navigate replace to="/build" />} />
      <Route path="/train" element={<Navigate replace to="/build" />} />
      <Route path="/evaluate" element={<Navigate replace to="/build" />} />
      <Route path="/package" element={<Navigate replace to="/build" />} />
      <Route path="/runtime" element={<Navigate replace to="/run" />} />
    </Route>
  </Routes>
);
