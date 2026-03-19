import { Copy, Minus, Square, X } from 'lucide-react';

import { useDesktopEnvironment, useDesktopWindowState } from '@/app/environment/desktop';

export const TitleBar = () => {
  const environment = useDesktopEnvironment();
  const windowState = useDesktopWindowState();

  if (!environment.isElectron && !environment.isPreview) {
    return null;
  }

  return (
    <div className="drag-region flex h-[var(--titlebar-height)] items-center justify-between px-4">
      <div className="flex items-center gap-2 text-[0.78rem] text-[var(--text-muted)]">
        {environment.isElectron && (
          <span className="font-medium">ForgeLLM Desktop</span>
        )}
      </div>

      <div className="no-drag flex items-center gap-0.5">
        <button
          aria-label="Minimize window"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition hover:bg-[rgba(255,255,255,0.06)] hover:text-[var(--text-secondary)]"
          onClick={() => void environment.windowControls.minimize()}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          aria-label={windowState.isMaximized ? 'Restore window' : 'Maximize window'}
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition hover:bg-[rgba(255,255,255,0.06)] hover:text-[var(--text-secondary)]"
          onClick={() => void environment.windowControls.toggleMaximize()}
        >
          {windowState.isMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
        </button>
        <button
          aria-label="Close window"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition hover:bg-[rgba(196,115,112,0.14)] hover:text-[var(--accent-danger)]"
          onClick={() => void environment.windowControls.close()}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
