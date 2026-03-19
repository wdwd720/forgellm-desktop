import { ArrowRight, Bot, Hammer, Play, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { useUIStore } from '@/app/store/ui-store';
import {
  getActiveVersion,
  getAssistantDisplayName,
  getAssistantLastTouchedAt,
  getAssistantStatus,
  nextAssistantAction,
} from '@/lib/mvp';
import { formatRelativeTime } from '@/lib/utils';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ScreenHeader } from '@/components/ui/screen-header';

export const HomePage = () => {
  const navigate = useNavigate();
  const openModal = useUIStore((state) => state.openModal);
  const assistants = useForgeStore((state) => state.assistants);
  const activity = useForgeStore((state) => state.activity);
  const selectAssistant = useForgeStore((state) => state.selectAssistant);
  const selectedAssistant = useSelectedAssistant();

  const sortedAssistants = [...assistants].sort(
    (left, right) => getAssistantLastTouchedAt(right).localeCompare(getAssistantLastTouchedAt(left)),
  );
  const currentAssistant = selectedAssistant ?? sortedAssistants[0] ?? null;
  const currentAction = currentAssistant ? nextAssistantAction(currentAssistant) : null;
  const currentActiveVersion = currentAssistant ? getActiveVersion(currentAssistant) : null;
  const currentStatus = currentAssistant ? getAssistantStatus(currentAssistant) : null;

  if (!assistants.length) {
    return (
      <div>
        <ScreenHeader title="Home" />
        <EmptyState
          action={
            <Button iconLeft={<Bot className="h-4 w-4" />} variant="primary" onClick={() => openModal('create-assistant')}>
              Create first assistant
            </Button>
          }
          description="Create an assistant to begin. Shape its identity, attach knowledge, validate, and run it here."
          icon={Bot}
          title="No assistants yet"
        />
      </div>
    );
  }

  return (
    <div>
      <ScreenHeader
        title="Home"
        actions={
          <Button iconLeft={<Sparkles className="h-3.5 w-3.5" />} variant="ghost" size="sm" onClick={() => openModal('create-assistant')}>
            New assistant
          </Button>
        }
      />

      {/* Continue card */}
      {currentAssistant && (
        <div className="mb-10 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-1)] p-6">
          <div className="flex items-start justify-between gap-6">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h2 className="text-[1.25rem] font-semibold tracking-[-0.03em]">
                  {getAssistantDisplayName(currentAssistant)}
                </h2>
                {currentStatus && <Badge tone={currentStatus.tone}>{currentStatus.label}</Badge>}
              </div>
              <p className="mt-2 max-w-xl text-[0.84rem] leading-relaxed text-[var(--text-secondary)]">
                {currentAssistant.draft.configuration.purpose || currentAssistant.draft.configuration.summary}
              </p>
              <div className="mt-3 flex items-center gap-4 text-[0.76rem] text-[var(--text-muted)]">
                <span>{currentActiveVersion ? currentActiveVersion.label : 'No live version'}</span>
                <span>·</span>
                <span>{formatRelativeTime(getAssistantLastTouchedAt(currentAssistant))}</span>
              </div>
            </div>
            {currentAction && (
              <Button
                iconLeft={currentAction.path === '/run' ? <Play className="h-3.5 w-3.5" /> : <Hammer className="h-3.5 w-3.5" />}
                iconRight={<ArrowRight className="h-3.5 w-3.5" />}
                variant="primary"
                onClick={() => navigate(currentAction.path)}
              >
                {currentAction.label}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Recent assistants */}
      {sortedAssistants.length > 1 && (
        <div className="mb-10">
          <h3 className="mb-4 text-[0.82rem] font-medium text-[var(--text-muted)]">Recent assistants</h3>
          <div className="space-y-1">
            {sortedAssistants.slice(0, 5).map((assistant) => {
              const status = getAssistantStatus(assistant);
              const activeVersion = getActiveVersion(assistant);
              return (
                <button
                  key={assistant.id}
                  className="flex w-full items-center justify-between gap-4 rounded-[var(--radius-md)] px-3 py-2.5 text-left transition hover:bg-[rgba(255,255,255,0.03)]"
                  onClick={() => {
                    selectAssistant(assistant.id);
                    navigate('/assistants');
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-[0.86rem] font-medium truncate">{getAssistantDisplayName(assistant)}</span>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </div>
                  <div className="flex items-center gap-4 text-[0.76rem] text-[var(--text-muted)] shrink-0">
                    <span>{activeVersion ? activeVersion.label : 'Draft'}</span>
                    <span>{formatRelativeTime(getAssistantLastTouchedAt(assistant))}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent activity */}
      {activity.length > 0 && (
        <div>
          <h3 className="mb-4 text-[0.82rem] font-medium text-[var(--text-muted)]">Recent activity</h3>
          <div className="space-y-1">
            {activity.slice(0, 4).map((entry) => (
              <button
                key={entry.id}
                className="flex w-full items-center justify-between gap-4 rounded-[var(--radius-md)] px-3 py-2.5 text-left transition hover:bg-[rgba(255,255,255,0.03)]"
                onClick={() => navigate('/activity')}
              >
                <span className="text-[0.84rem] font-medium truncate">{entry.title}</span>
                <span className="text-[0.74rem] text-[var(--text-muted)] shrink-0">
                  {formatRelativeTime(entry.timestamp)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
