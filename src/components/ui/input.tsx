import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

const baseClassName =
  'w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-transparent px-3 text-[0.86rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition duration-150 focus:border-[var(--border-medium)] focus:ring-1 focus:ring-[rgba(122,173,204,0.15)]';

export const Input = ({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) => (
  <input className={cn(baseClassName, 'h-9', className)} {...props} />
);

export const Textarea = ({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={cn(baseClassName, 'min-h-[100px] resize-none py-2.5', className)} {...props} />
);
