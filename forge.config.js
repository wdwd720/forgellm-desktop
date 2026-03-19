const path = require('node:path');

module.exports = {
  packagerConfig: {
    asar: true,
    name: 'ForgeLLM Desktop',
    executableName: 'ForgeLLM',
    // icon: path.resolve(__dirname, 'assets/icon'), // Wired up for packaging. Drop icon.ico and icon.icns in assets/ to enable.
    ignore: [
      /^\/src/,
      /^\/scripts/,
      /^\/assets/,
      /^\/public/,
      /^\/\.vscode/,
      /^\/\.github/,
      /forge\.config\.js$/,
      /vite\.config\.ts$/,
      /tsconfig\..*$/,
      /README\.md$/,
      /\.gitignore$/,
    ],
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'forgellm_desktop',
        authors: 'ForgeLLM Team',
        description: 'Premium desktop shell for shaping, evaluating, packaging, and operating specialized AI assistants.',
        // setupIcon: path.resolve(__dirname, 'assets/icon.ico'), // Uncomment when real icon.ico is added
        // Enforce a web-friendly URL for the output installer by removing spaces
        setupExe: `ForgeLLM-Desktop-${require('./package.json').version}-Setup.exe`,
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'linux'], // macOS scaffold
    },
  ],
  publishers: [
    {
      name: '@electron-forge/publisher-github',
      config: {
        repository: {
          // NOTE: Update these when the actual GitHub repository is created
          owner: 'ForgeLLM', // Placeholder owner
          name: 'forgellm-desktop', // Placeholder repo
        },
        prerelease: true,
        draft: true,
      },
    },
  ],
};
