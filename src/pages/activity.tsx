import { useEffect, useMemo, useState } from 'react';

import { Clock3 } from 'lucide-react';

import { useForgeStore } from '@/app/store/forge-store';
import { getAssistantDisplayName } from '@/lib/mvp';
import { formatRelativeTime } from '@/lib/utils';

import { Badge } from '@/components/ui/badge';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SegmentedControl } from '@/components/ui/segmented-control';

const filters = [
  { label: 'All', value: 'all' },
  { label: 'Draft', value: 'draft' },
  { label: 'Activation', value: 'activation' },
  { label: 'Runtime', value: 'runtime' },
];

export const ActivityPage = () => {
  const assistants = useForgeStore((state) => state.assistants);
  const activity = useForgeStore((state) => state.activity);
  const [filter, setFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'draft') {
      return activity.filter((e) => ['Assistant', 'Draft', 'Knowledge', 'Model', 'Capabilities', 'Validate'].includes(e.category));
    }
    if (filter === 'activation') return activity.filter((e) => e.category === 'Activate');
    if (filter === 'runtime') return activity.filter((e) => e.category === 'Run');
    return activity;
  }, [activity, filter]);

  useEffect(() => {
    if (expandedId && !filtered.find((e) => e.id === expandedId)) {
      setExpandedId(null);
    }
  }, [filtered, expandedId]);

  return (
    <div>
      <ScreenHeader
        title="Activity"
        actions={<SegmentedControl options={filters} value={filter} onChange={setFilter} />}
      />

      <div className="space-y-0.5">
        {filtered.map((entry) => {
          const isExpanded = expandedId === entry.id;
          const assistant = assistants.find((a) => a.id === entry.assistantId);

          return (
            <div key={entry.id}>
              <button
                className={`flex w-full items-center justify-between gap-4 rounded-[var(--radius-md)] px-4 py-3 text-left transition ${
                  isExpanded ? 'bg-[rgba(255,255,255,0.04)]' : 'hover:bg-[rgba(255,255,255,0.02)]'
                }`}
                onClick={() => setExpandedId(isExpanded ? null : entry.id)}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-[0.84rem] font-medium truncate">{entry.title}</span>
                  <Badge tone={entry.level === 'Error' ? 'critical' : entry.level === 'Warning' ? 'attention' : 'muted'}>
                    {entry.category}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 text-[0.72rem] text-[var(--text-muted)] shrink-0">
                  <Clock3 className="h-3 w-3" />
                  {formatRelativeTime(entry.timestamp)}
                </div>
              </button>

              {isExpanded && (
                <div className="mx-4 mb-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-3">
                  <div className="text-[0.8rem] text-[var(--text-secondary)] leading-relaxed">{entry.summary}</div>
                  {assistant && (
                    <div className="mt-2 text-[0.74rem] text-[var(--text-muted)]">
                      {getAssistantDisplayName(assistant)}
                    </div>
                  )}
                  {entry.detail.length > 0 && (
                    <div className="mt-3 rounded-[var(--radius-sm)] bg-[rgba(255,255,255,0.02)] px-3 py-2 text-mono text-[0.74rem] text-[var(--text-muted)]">
                      {entry.detail.map((line) => (
                        <div key={line}>{line}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
