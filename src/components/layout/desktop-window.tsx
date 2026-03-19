import type { ReactNode } from 'react';

import { motion } from 'framer-motion';

import { useDesktopEnvironment, useDesktopWindowState } from '@/app/environment/desktop';
import { cn } from '@/lib/utils';

export const DesktopWindow = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => {
  const environment = useDesktopEnvironment();
  const windowState = useDesktopWindowState();

  return (
    <div
      className={cn(
        'app-frame relative',
        environment.isPreview && !windowState.isMaximized && 'px-5 py-5 xl:px-8 xl:py-8',
        environment.isPreview && windowState.isMaximized && 'p-0',
      )}
    >
      <motion.div
        animate={{
          opacity: windowState.isFocused ? 1 : 0.94,
        }}
        className={cn(
          'surface-panel-strong relative flex h-full overflow-hidden',
          environment.isPreview && 'desktop-window-shell',
          environment.isPreview && !windowState.isMaximized && 'mx-auto max-w-[1800px] rounded-[16px]',
          environment.isPreview && windowState.isMaximized && 'rounded-none border-x-0 border-y-0',
          className,
        )}
        transition={{ duration: 0.15, ease: 'easeOut' }}
      >
        {children}
      </motion.div>
    </div>
  );
};
