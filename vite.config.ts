import path from 'node:path';

import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import electron from 'vite-plugin-electron/simple';

export default defineConfig(({ command }) => {
  const shouldRunElectronPlugin =
    command === 'build' || process.env.FORGE_DESKTOP_PREVIEW === 'electron';

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(shouldRunElectronPlugin
        ? [
            electron({
              main: {
                entry: 'electron/main.ts',
                vite: {
                  build: {
                    rollupOptions: {
                      external: ['playwright-core'],
                    },
                  },
                },
              },
              preload: {
                input: 'electron/preload.ts',
              },
            }),
          ]
        : []),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      watch: {
        ignored: ['**/.forge/**'],
      },
    },
  };
});
