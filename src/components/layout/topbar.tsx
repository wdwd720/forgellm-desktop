import { Command } from 'lucide-react';
import { useLocation } from 'react-router-dom';

import { routeMeta } from '@/app/navigation';
import { useSelectedAssistant } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import { getAssistantDisplayName } from '@/lib/mvp';

import { Button } from '@/components/ui/button';

export const Topbar = () => {
  const location = useLocation();
  const toggleCommandPalette = useUIStore((state) => state.toggleCommandPalette);
  const selectedAssistant = useSelectedAssistant();

  const meta = routeMeta[location.pathname] ?? routeMeta['/home'];
  const showAssistantName = ['/build', '/run'].includes(location.pathname) && selectedAssistant;

  return (
    <div className="flex h-[var(--topbar-height)] items-center justify-between border-b border-[var(--border-subtle)] px-8">
      <div className="flex items-baseline gap-3">
        <h2 className="text-[1.1rem] font-semibold tracking-[-0.02em]">{meta.title}</h2>
        {showAssistantName && (
          <span className="text-[0.82rem] text-[var(--text-muted)]">
            {getAssistantDisplayName(selectedAssistant)}
          </span>
        )}
      </div>

      <button
        className="no-drag hidden items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-1.5 text-[0.78rem] text-[var(--text-muted)] transition hover:border-[var(--border-medium)] hover:text-[var(--text-secondary)] xl:inline-flex"
        onClick={toggleCommandPalette}
      >
        <Command className="h-3 w-3" />
        Search
        <kbd className="ml-1 text-mono text-[0.68rem] opacity-50">⌘K</kbd>
      </button>
    </div>
  );
};
