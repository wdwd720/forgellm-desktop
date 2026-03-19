const fs = require('fs');
const path = require('path');

console.log('--- ForgeLLM Desktop Release Checker ---');

// 1. Check for GitHub Token
if (!process.env.GITHUB_TOKEN) {
  console.error('\n❌ ERROR: GITHUB_TOKEN environment variable is missing.');
  console.error('   Please set your GITHUB_TOKEN before publishing.');
  console.error('   Windows (PowerShell): $env:GITHUB_TOKEN="your_token"');
  console.error('   Mac/Linux: export GITHUB_TOKEN="your_token"\n');
  process.exit(1);
}
console.log('✅ GITHUB_TOKEN is set.');

// 2. Check forge.config.js for placeholder publisher repo
const forgeConfigPath = path.resolve(__dirname, '../forge.config.js');
const forgeConfig = require(forgeConfigPath);
const githubPublisher = forgeConfig.publishers?.find(
  (p) => p.name === '@electron-forge/publisher-github'
);

if (githubPublisher) {
  const { owner, name } = githubPublisher.config.repository;
  if (owner === 'ForgeLLM' && name === 'forgellm-desktop') {
    console.warn('\n⚠️  WARNING: You are using the placeholder repository config:');
    console.warn(`   Owner: ${owner}`);
    console.warn(`   Name:  ${name}`);
    console.warn('   If this is not the actual repository, the publish will fail.');
    console.warn('   Please update forge.config.js if needed.\n');
  } else {
    console.log(`✅ Publishing to GitHub Repository: ${owner}/${name}`);
  }
}

// 3. Confirm version being published
const packageJson = require('../package.json');
console.log(`✅ Version to publish: v${packageJson.version}`);
console.log('\nAll checks passed. Proceeding with publish...');
process.exit(0);
