import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';
import type { StatusTone } from '@/types/domain';

const toneClasses: Record<StatusTone, string> = {
  stable: 'text-[var(--accent-success)]',
  active: 'text-[var(--accent-info)]',
  attention: 'text-[var(--accent-warn)]',
  warning: 'text-[var(--accent-warn)]',
  critical: 'text-[var(--accent-danger)]',
  muted: 'text-[var(--text-muted)]',
};

const dotClasses: Record<StatusTone, string> = {
  stable: 'bg-[var(--accent-success)]',
  active: 'bg-[var(--accent-info)]',
  attention: 'bg-[var(--accent-warn)]',
  warning: 'bg-[var(--accent-warn)]',
  critical: 'bg-[var(--accent-danger)]',
  muted: 'bg-[var(--text-muted)]',
};

export const Badge = ({
  tone = 'muted',
  className,
  children,
}: {
  tone?: StatusTone;
  className?: string;
  children: ReactNode;
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1.5 text-[0.72rem] font-medium',
      toneClasses[tone],
      className,
    )}
  >
    <span className={cn('h-1.5 w-1.5 rounded-full', dotClasses[tone])} />
    {children}
  </span>
);
