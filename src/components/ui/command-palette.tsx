import { startTransition, useDeferredValue, useEffect, useMemo, useState } from 'react';

import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { navigationGroups } from '@/app/navigation';
import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import {
  buildSteps,
  getActiveVersion,
  getAssistantDisplayName,
  getAssistantStatus,
  hasPendingDraftChanges,
  nextAssistantAction,
} from '@/lib/mvp';

type CommandItem = {
  id: string;
  title: string;
  detail: string;
  section: string;
  shortcut?: string;
  action: () => void;
};

const sectionOrder = ['Navigate', 'Assistants', 'Build', 'Run', 'Workspace'];

export const CommandPalette = () => {
  const navigate = useNavigate();
  const isOpen = useUIStore((state) => state.commandPaletteOpen);
  const setOpen = useUIStore((state) => state.setCommandPaletteOpen);
  const openModal = useUIStore((state) => state.openModal);
  const assistants = useForgeStore((state) => state.assistants);
  const selectAssistant = useForgeStore((state) => state.selectAssistant);
  const setBuildStep = useForgeStore((state) => state.setBuildStep);
  const selectedAssistant = useSelectedAssistant();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  const selectedAssistantAction = selectedAssistant ? nextAssistantAction(selectedAssistant) : null;
  const selectedActiveVersion = selectedAssistant ? getActiveVersion(selectedAssistant) : null;
  const selectedHasPendingDraft = selectedAssistant ? hasPendingDraftChanges(selectedAssistant) : false;

  const commands = useMemo<CommandItem[]>(
    () => [
      ...navigationGroups.flatMap((group) =>
        group.items.map((item) => ({
          id: item.path,
          title: item.label,
          detail: item.summary,
          section: 'Navigate',
          action: () => { navigate(item.path); setOpen(false); },
        })),
      ),
      {
        id: 'create-assistant',
        title: 'Create assistant',
        detail: 'Open assistant creation.',
        section: 'Workspace',
        shortcut: 'N',
        action: () => { openModal('create-assistant'); setOpen(false); },
      },
      ...assistants.slice(0, 8).map((assistant) => {
        const status = getAssistantStatus(assistant);
        return {
          id: `assistant-${assistant.id}`,
          title: getAssistantDisplayName(assistant),
          detail: status.label,
          section: 'Assistants',
          action: () => { selectAssistant(assistant.id); navigate('/assistants'); setOpen(false); },
        };
      }),
      ...(selectedAssistant
        ? [
            ...buildSteps.map((step) => ({
              id: `build-${step.id}`,
              title: `Build → ${step.label}`,
              detail: step.summary,
              section: 'Build',
              action: () => { setBuildStep(selectedAssistant.id, step.id); navigate('/build'); setOpen(false); },
            })),
            {
              id: 'build-next',
              title: selectedAssistantAction?.label ?? 'Open Build',
              detail: selectedAssistantAction?.summary ?? 'Continue shaping.',
              section: 'Build',
              action: () => { navigate(selectedAssistantAction?.path ?? '/build'); setOpen(false); },
            },
            {
              id: 'run-selected',
              title: `Run ${getAssistantDisplayName(selectedAssistant)}`,
              detail: selectedActiveVersion ? `${selectedActiveVersion.label} is live.` : 'Activate first.',
              section: 'Run',
              action: () => { navigate(selectedActiveVersion ? '/run' : '/build'); setOpen(false); },
            },
            ...(selectedHasPendingDraft && selectedActiveVersion ? [{
              id: 'reset-draft',
              title: 'Reset draft',
              detail: `Discard changes, keep ${selectedActiveVersion.label}.`,
              section: 'Build',
              action: () => { openModal('confirm-reset-draft'); setOpen(false); },
            }] : []),
          ]
        : []),
      {
        id: 'release-notes',
        title: 'Release notes',
        detail: 'View milestone notes.',
        section: 'Workspace',
        action: () => { openModal('release-notes'); setOpen(false); },
      },
    ],
    [assistants, navigate, openModal, selectAssistant, selectedActiveVersion, selectedAssistant, selectedAssistantAction, selectedHasPendingDraft, setBuildStep, setOpen],
  );

  const filteredCommands = commands.filter((item) => {
    if (!deferredQuery.trim()) return true;
    return `${item.title} ${item.detail} ${item.section}`.toLowerCase().includes(deferredQuery.toLowerCase());
  });

  const groupedCommands = sectionOrder
    .map((section) => ({ section, items: filteredCommands.filter((item) => item.section === section) }))
    .filter((group) => group.items.length > 0);

  return (
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          className="fixed inset-0 z-40 flex items-start justify-center bg-[rgba(10,10,10,0.5)] px-4 pt-[15vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={() => setOpen(false)}
        >
          <motion.div
            className="w-full max-w-xl overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-medium)] bg-[var(--surface-0)] shadow-[0_24px_64px_rgba(0,0,0,0.4)]"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Search */}
            <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                autoFocus
                className="h-8 flex-1 bg-transparent text-[0.9rem] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                placeholder="Search commands..."
                value={query}
                onChange={(e) => startTransition(() => setQuery(e.target.value))}
              />
              <kbd className="text-mono text-[0.68rem] text-[var(--text-muted)]">esc</kbd>
            </div>

            {/* Results */}
            <div className="max-h-[400px] overflow-y-auto p-2">
              {groupedCommands.length ? (
                <div className="space-y-3">
                  {groupedCommands.map((group) => (
                    <div key={group.section}>
                      <div className="mb-1 px-2 text-[0.68rem] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        {group.section}
                      </div>
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] px-3 py-2 text-left transition hover:bg-[rgba(255,255,255,0.04)]"
                          onClick={item.action}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[0.84rem] font-medium truncate">{item.title}</span>
                              {item.shortcut && (
                                <span className="text-mono text-[0.64rem] text-[var(--text-muted)]">{item.shortcut}</span>
                              )}
                            </div>
                            <div className="truncate text-[0.74rem] text-[var(--text-muted)]">{item.detail}</div>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-40" />
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex min-h-[120px] items-center justify-center text-[0.82rem] text-[var(--text-muted)]">
                  No results
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
