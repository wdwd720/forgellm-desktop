import { useEffect } from 'react';

import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';

import { useUIStore } from '@/app/store/ui-store';

const toneMap = {
  stable: {
    icon: CheckCircle2,
    iconColor: 'text-[var(--accent-emerald)]',
  },
  active: {
    icon: Info,
    iconColor: 'text-[var(--accent-cyan)]',
  },
  attention: {
    icon: TriangleAlert,
    iconColor: 'text-[var(--accent-amber)]',
  },
  warning: {
    icon: TriangleAlert,
    iconColor: 'text-[var(--accent-amber)]',
  },
  critical: {
    icon: TriangleAlert,
    iconColor: 'text-[var(--accent-red)]',
  },
  muted: {
    icon: Info,
    iconColor: 'text-[var(--text-secondary)]',
  },
} as const;

export const ToastRegion = () => {
  const toasts = useUIStore((state) => state.toasts);
  const dismissToast = useUIStore((state) => state.dismissToast);

  useEffect(() => {
    const timers = toasts.map((toast) =>
      window.setTimeout(() => {
        dismissToast(toast.id);
      }, 3600),
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [dismissToast, toasts]);

  return (
    <div className="pointer-events-none fixed right-5 top-[calc(var(--titlebar-height)+20px)] z-[60] flex w-[360px] flex-col gap-3">
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon = toneMap[toast.tone].icon;

          return (
            <motion.div
              key={toast.id}
              className="pointer-events-auto surface-panel flex items-start gap-3 px-4 py-4"
              initial={{ opacity: 0, x: 18, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 20 }}
            >
              <div className={toneMap[toast.tone].iconColor}>
                <Icon className="mt-0.5 h-[18px] w-[18px]" />
              </div>
              <div className="min-w-0">
                <div className="text-[0.85rem] font-semibold">{toast.title}</div>
                <p className="mt-1 text-[0.82rem] leading-6 text-[var(--text-secondary)]">{toast.message}</p>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
