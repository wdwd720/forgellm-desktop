import type { ReactNode } from 'react';

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';

export const Modal = ({
  open,
  onClose,
  title,
  description,
  size = 'md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'md' | 'lg';
  children: ReactNode;
}) => (
  <AnimatePresence>
    {open ? (
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(10,10,10,0.6)] px-5 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onMouseDown={onClose}
      >
        <motion.div
          className={cn(
            'w-full overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-medium)] bg-[var(--surface-0)] shadow-[0_24px_64px_rgba(0,0,0,0.4)]',
            size === 'lg' ? 'max-w-3xl' : 'max-w-xl',
          )}
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4">
            <div className="space-y-0.5">
              <h2 className="text-[1rem] font-semibold tracking-[-0.02em]">{title}</h2>
              {description ? <p className="text-[0.8rem] text-[var(--text-secondary)]">{description}</p> : null}
            </div>
            <button
              aria-label="Close modal"
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition hover:bg-[rgba(255,255,255,0.06)]"
              onClick={onClose}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="px-5 py-5">{children}</div>
        </motion.div>
      </motion.div>
    ) : null}
  </AnimatePresence>
);
