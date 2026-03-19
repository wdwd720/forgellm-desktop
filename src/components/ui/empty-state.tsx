import type { ReactNode } from 'react';

import type { LucideIcon } from 'lucide-react';

export const EmptyState = ({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) => (
  <div className="flex min-h-[280px] flex-col items-center justify-center gap-5 text-center">
    <Icon className="h-8 w-8 text-[var(--text-muted)] opacity-40" />
    <div className="max-w-sm space-y-1.5">
      <h3 className="text-[0.96rem] font-semibold tracking-[-0.01em]">{title}</h3>
      <p className="text-[0.82rem] leading-6 text-[var(--text-secondary)]">{description}</p>
    </div>
    {action}
  </div>
);
