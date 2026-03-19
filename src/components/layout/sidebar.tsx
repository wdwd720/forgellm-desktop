import { Plus } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import { useDesktopEnvironment } from '@/app/environment/desktop';
import { navigationGroups } from '@/app/navigation';
import { useUIStore } from '@/app/store/ui-store';
import { cn } from '@/lib/utils';

import { Button } from '@/components/ui/button';

export const Sidebar = () => {
  const environment = useDesktopEnvironment();
  const openModal = useUIStore((state) => state.openModal);

  return (
    <aside className="hidden h-full w-[var(--sidebar-width)] shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-0)] xl:flex xl:flex-col">
      {/* Brand */}
      <div className="flex h-[var(--titlebar-height)] items-center gap-2.5 px-4">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-primary)] text-[0.75rem] font-semibold text-[#1a1a1a]">
          F
        </div>
        {!environment.isElectron && (
          <span className="text-[0.82rem] font-semibold tracking-[-0.02em]">ForgeLLM</span>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {navigationGroups.map((group) => (
          <div key={group.label} className="mb-4">
            <div className="mb-1.5 px-2 text-[0.68rem] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-[0.84rem] font-medium transition-colors',
                        isActive
                          ? 'bg-[rgba(255,255,255,0.06)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[rgba(255,255,255,0.04)] hover:text-[var(--text-primary)]',
                      )
                    }
                    to={item.path}
                  >
                    <Icon className="h-4 w-4 shrink-0 opacity-60" />
                    {item.label}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Create */}
      <div className="border-t border-[var(--border-subtle)] p-3">
        <Button
          className="w-full"
          iconLeft={<Plus className="h-3.5 w-3.5" />}
          variant="secondary"
          size="sm"
          onClick={() => openModal('create-assistant')}
        >
          New assistant
        </Button>
      </div>
    </aside>
  );
};
