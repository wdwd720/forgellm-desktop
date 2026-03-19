import type { ReactNode } from 'react';

export const ScreenHeader = ({
  title,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) => (
  <header className="mb-8 flex items-center justify-between gap-4">
    <h1 className="text-[1.4rem] font-semibold tracking-[-0.03em]">{title}</h1>
    {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
  </header>
);
