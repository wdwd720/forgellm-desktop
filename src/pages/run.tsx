import { useState } from 'react';

import { ArrowRight, Bot, FileText, Loader2, Pause, Play, RotateCcw, Send } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { useForgeStore, useSelectedAssistant } from '@/app/store/forge-store';
import { getActiveVersion, getAssistantDisplayName, hasPendingDraftChanges } from '@/lib/mvp';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ScreenHeader } from '@/components/ui/screen-header';

import type { RunMessage } from '@/types/mvp';

// ---------------------------------------------------------------------------
// Source citation component
// ---------------------------------------------------------------------------

const SourceCitations = ({ sources }: { sources: NonNullable<RunMessage['sources']> }) => {
  if (!sources.length) return null;

  const uniqueSources = [...new Map(sources.map((s) => [s.sourceId, s])).values()];

  return (
    <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
      <div className="mb-2.5 flex items-center gap-1.5 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
        <FileText className="h-3 w-3" />
        Sources used
      </div>
      <div className="grid gap-2 grid-cols-1 sm:grid-cols-2">
        {uniqueSources.map((source) => (
          <div key={source.sourceId} className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-2">
            <div className="flex items-center gap-1.5 overflow-hidden">
               <FileText className="h-3 w-3 flex-shrink-0 text-[var(--text-muted)]" />
               <span className="truncate text-[0.75rem] font-medium text-[var(--text-primary)]">{source.sourceName}</span>
            </div>
            <p className="truncate text-[0.7rem] text-[var(--text-muted)]">{source.snippet}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Message component
// ---------------------------------------------------------------------------

const MessageBubble = ({ message }: { message: RunMessage }) => {
  const isUser = message.role === 'user';

  return (
    <div
      className={`max-w-[72%] rounded-[var(--radius-lg)] px-4 py-3 ${
        isUser
          ? 'ml-auto bg-[var(--surface-2)] text-[var(--text-primary)]'
          : 'bg-transparent'
      }`}
    >
      <div className="text-[0.72rem] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)] mb-1.5">
        {message.role}
      </div>
      {message.isLoading ? (
        <div className="flex items-center gap-2 text-[0.86rem] leading-7 text-[var(--text-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {message.content}
        </div>
      ) : (
        <div className="text-[0.86rem] leading-7 text-[var(--text-secondary)] whitespace-pre-line">{message.content}</div>
      )}
      {message.requiresApproval && (
        <div className="mt-2"><Badge tone="attention">Approval required</Badge></div>
      )}
      {message.sources && message.sources.length > 0 && !message.isLoading && (
        <SourceCitations sources={message.sources} />
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Run page
// ---------------------------------------------------------------------------

export const RunPage = () => {
  const navigate = useNavigate();
  const assistants = useForgeStore((state) => state.assistants);
  const appendRunMessage = useForgeStore((state) => state.appendRunMessage);
  const setRuntimeStatus = useForgeStore((state) => state.setRuntimeStatus);
  const resetRunSession = useForgeStore((state) => state.resetRunSession);
  const assistant = useSelectedAssistant();
  const [draftMessage, setDraftMessage] = useState('');

  if (!assistants.length) {
    return (
      <div>
        <ScreenHeader title="Run" />
        <EmptyState icon={Bot} title="No assistants" description="Create and activate an assistant before using Run." />
      </div>
    );
  }

  const activeVersion = assistant ? getActiveVersion(assistant) : null;
  const pendingChanges = assistant ? hasPendingDraftChanges(assistant) : false;

  if (!assistant || !activeVersion) {
    return (
      <div>
        <ScreenHeader title="Run" />
        <EmptyState
          action={<Button iconRight={<ArrowRight className="h-3.5 w-3.5" />} variant="primary" onClick={() => navigate('/build')}>Open Build</Button>}
          description={assistant ? 'Finish validation and activate this assistant in Build first.' : 'Select an assistant to run.'}
          icon={Bot}
          title={assistant ? `${getAssistantDisplayName(assistant)} needs activation` : 'Select an assistant'}
        />
      </div>
    );
  }

  const handleSend = () => {
    if (!draftMessage.trim()) return;
    appendRunMessage(assistant.id, draftMessage.trim());
    setDraftMessage('');
  };

  return (
    <div className="flex h-full flex-col">
      {/* Slim header */}
      <div className="flex items-center justify-between pb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-[1.1rem] font-semibold tracking-[-0.02em]">{getAssistantDisplayName(assistant)}</h2>
          <Badge tone="stable">{activeVersion.label}</Badge>
          {pendingChanges && <Badge tone="attention">Draft pending</Badge>}
        </div>
        <div className="flex items-center gap-2">
          <Button
            iconLeft={assistant.runtime.status === 'Running' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            variant="ghost"
            size="sm"
            onClick={() => setRuntimeStatus(assistant.id, assistant.runtime.status === 'Running' ? 'Paused' : 'Running')}
          >
            {assistant.runtime.status === 'Running' ? 'Pause' : assistant.runtime.status === 'Paused' ? 'Resume' : 'Start'}
          </Button>
          <Button
            iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
            variant="ghost"
            size="sm"
            onClick={() => resetRunSession(assistant.id)}
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Pending changes notice */}
      {pendingChanges && (
        <div className="mb-4 rounded-[var(--radius-md)] bg-[rgba(255,255,255,0.02)] px-4 py-2.5 text-[0.78rem] text-[var(--text-muted)]">
          Build has unpublished draft changes. Run stays on {activeVersion.label} until you activate.
        </div>
      )}

      {/* Conversation */}
      <div className="flex-1 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-0)] p-5">
        <div className="space-y-3">
          {assistant.runtime.conversation.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
        </div>
      </div>

      {/* Input */}
      <div className="mt-4 flex items-center gap-3">
        <input
          className="h-10 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-transparent px-4 text-[0.86rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition focus:border-[var(--border-medium)]"
          placeholder={`Ask ${getAssistantDisplayName(assistant)}...`}
          value={draftMessage}
          onChange={(e) => setDraftMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draftMessage.trim()) {
              handleSend();
            }
          }}
        />
        <Button
          iconLeft={<Send className="h-3.5 w-3.5" />}
          variant="primary"
          onClick={handleSend}
        >
          Send
        </Button>
      </div>
    </div>
  );
};
