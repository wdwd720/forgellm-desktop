import { useMemo, useState } from 'react';

import { ArrowRight, Bot, Hammer, Play, Search, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import {
  getActiveVersion,
  getAssistantDisplayName,
  getAssistantLastTouchedAt,
  getAssistantStatus,
  nextAssistantAction,
  validationTone,
} from '@/lib/mvp';
import { formatRelativeTime } from '@/lib/utils';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ScreenHeader } from '@/components/ui/screen-header';

export const AssistantsPage = () => {
  const navigate = useNavigate();
  const openModal = useUIStore((state) => state.openModal);
  const assistants = useForgeStore((state) => state.assistants);
  const selectAssistant = useForgeStore((state) => state.selectAssistant);
  const selectedAssistant = useSelectedAssistant();
  const [query, setQuery] = useState('');

  const filteredAssistants = useMemo(() => {
    const normalizedQuery = query.toLowerCase();

    return [...assistants]
      .sort((left, right) => getAssistantLastTouchedAt(right).localeCompare(getAssistantLastTouchedAt(left)))
      .filter((assistant) => {
        const draft = assistant.draft.configuration;
        const status = getAssistantStatus(assistant);

        return `${getAssistantDisplayName(assistant)} ${draft.domain} ${draft.purpose} ${draft.summary} ${status.label}`
          .toLowerCase()
          .includes(normalizedQuery);
      });
  }, [assistants, query]);

  const currentAssistant = selectedAssistant ?? filteredAssistants[0] ?? null;
  const currentAction = currentAssistant ? nextAssistantAction(currentAssistant) : null;

  if (!assistants.length) {
    return (
      <div>
        <ScreenHeader
          title="Assistants"
          actions={
            <Button iconLeft={<Sparkles className="h-3.5 w-3.5" />} variant="primary" onClick={() => openModal('create-assistant')}>
              Create assistant
            </Button>
          }
        />
        <EmptyState
          action={
            <Button iconLeft={<Bot className="h-4 w-4" />} variant="primary" onClick={() => openModal('create-assistant')}>
              Create assistant
            </Button>
          }
          description="Assistants are the core of ForgeLLM. Create one to begin shaping and running it."
          icon={Bot}
          title="No assistants yet"
        />
      </div>
    );
  }

  return (
    <div>
      <ScreenHeader
        title="Assistants"
        actions={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                className="h-8 w-52 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-transparent pl-8 pr-3 text-[0.8rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition focus:border-[var(--border-medium)]"
                placeholder="Search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <Button iconLeft={<Sparkles className="h-3.5 w-3.5" />} variant="primary" size="sm" onClick={() => openModal('create-assistant')}>
              New
            </Button>
          </div>
        }
      />

      {/* Assistant list */}
      <div className="space-y-0.5">
        {filteredAssistants.map((assistant) => {
          const isSelected = currentAssistant?.id === assistant.id;
          const status = getAssistantStatus(assistant);
          const activeVersion = getActiveVersion(assistant);

          return (
            <button
              key={assistant.id}
              className={`flex w-full items-center gap-4 rounded-[var(--radius-md)] px-4 py-3.5 text-left transition ${
                isSelected
                  ? 'bg-[rgba(255,255,255,0.05)]'
                  : 'hover:bg-[rgba(255,255,255,0.02)]'
              }`}
              onClick={() => selectAssistant(assistant.id)}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-[0.9rem] font-medium truncate">{getAssistantDisplayName(assistant)}</span>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>
                <p className="mt-1 truncate text-[0.78rem] text-[var(--text-muted)]">
                  {assistant.draft.configuration.purpose || assistant.draft.configuration.summary}
                </p>
              </div>
              <div className="flex items-center gap-4 text-[0.74rem] text-[var(--text-muted)] shrink-0">
                <span>{activeVersion ? activeVersion.label : 'Draft'}</span>
                <span>{formatRelativeTime(getAssistantLastTouchedAt(assistant))}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected assistant quick-actions */}
      {currentAssistant && (
        <div className="mt-8 flex items-center gap-3 border-t border-[var(--border-subtle)] pt-6">
          <span className="text-[0.82rem] text-[var(--text-secondary)]">
            {getAssistantDisplayName(currentAssistant)}
          </span>
          <div className="flex-1" />
          <Button
            iconLeft={<Hammer className="h-3.5 w-3.5" />}
            variant="secondary"
            size="sm"
            onClick={() => navigate('/build')}
          >
            Build
          </Button>
          {getActiveVersion(currentAssistant) ? (
            <Button
              iconLeft={<Play className="h-3.5 w-3.5" />}
              variant="secondary"
              size="sm"
              onClick={() => navigate('/run')}
            >
              Run
            </Button>
          ) : null}
          {currentAction && (
            <Button
              iconRight={<ArrowRight className="h-3.5 w-3.5" />}
              variant="primary"
              size="sm"
              onClick={() => navigate(currentAction.path)}
            >
              {currentAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
