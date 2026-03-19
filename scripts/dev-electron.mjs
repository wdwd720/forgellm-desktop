import { spawn } from 'node:child_process';

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const child = spawn(command, ['vite'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    FORGE_DESKTOP_PREVIEW: 'electron',
  },
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
