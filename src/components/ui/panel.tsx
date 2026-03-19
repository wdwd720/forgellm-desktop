import type { HTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export const Panel = ({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) => (
  <section className={cn('rounded-[var(--radius-lg)]', className)} {...props}>
    {children}
  </section>
);

export const PanelHeader = ({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) => (
  <div className="flex items-start justify-between gap-4 pb-4">
    <div className="space-y-0.5">
      <h3 className="text-[0.88rem] font-semibold tracking-[-0.01em]">{title}</h3>
      {description ? <p className="text-[0.78rem] text-[var(--text-muted)]">{description}</p> : null}
    </div>
    {action}
  </div>
);

export const PanelBody = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => <div className={className}>{children}</div>;
