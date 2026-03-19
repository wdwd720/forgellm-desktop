import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'quiet' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[#1a1a1a] font-semibold hover:opacity-90',
  secondary:
    'border-[var(--border-medium)] bg-transparent text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.04)]',
  ghost:
    'border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[rgba(255,255,255,0.04)] hover:text-[var(--text-primary)]',
  quiet:
    'border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-medium)] hover:text-[var(--text-primary)]',
  danger:
    'border-[var(--accent-danger)] bg-transparent text-[var(--accent-danger)] hover:bg-[rgba(199,115,112,0.08)]',
};

const sizeClasses = {
  sm: 'h-8 px-3 text-[0.8rem]',
  md: 'h-9 px-3.5 text-[0.84rem]',
};

export const Button = ({
  className,
  variant = 'secondary',
  size = 'md',
  iconLeft,
  iconRight,
  children,
  type = 'button',
  ...props
}: ButtonProps) => (
  <button
    type={type}
    className={cn(
      'no-drag inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] border font-medium tracking-[-0.01em] transition duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-info)] disabled:pointer-events-none disabled:opacity-40',
      sizeClasses[size],
      variantClasses[variant],
      className,
    )}
    {...props}
  >
    {iconLeft ? <span className="flex shrink-0 items-center">{iconLeft}</span> : null}
    <span>{children}</span>
    {iconRight ? <span className="flex shrink-0 items-center">{iconRight}</span> : null}
  </button>
);
