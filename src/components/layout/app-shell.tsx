import { Outlet } from 'react-router-dom';

import { DesktopWindow } from './desktop-window';
import { Sidebar } from './sidebar';
import { TitleBar } from './title-bar';
import { Topbar } from './topbar';

export const AppShell = () => (
  <DesktopWindow>
    <div className="flex h-full w-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TitleBar />
        <Topbar />
        <main className="flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto px-8 py-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  </DesktopWindow>
);
