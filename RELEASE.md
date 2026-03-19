# ForgeLLM Desktop — Release Engineering Guide

This document outlines the end-to-end packaging and distribution strategy for the ForgeLLM Desktop application. It relies on Electron Forge to provide cross-platform executable artifacts.

## Prerequisites
- Node.js (v18+)
- Ensure `npm install` has been run

## Development
- run `npm run dev:browser` to test the UI quickly in browser preview.
- run `npm run dev:electron` to test the full desktop shell logic locally.

## Prerelease Distribution Flow (Operator Guide)

### 1. Preparing the Release
Before triggering a publish, ensure the `forge.config.js` is updated if this repository has moved. The `publishers` array must list the correct GitHub `owner` and `name`.

**Artifact Cleanup & Naming Requirements:**
- The artifact output is designed to produce URL-friendly names (e.g., `ForgeLLM-Desktop-0.1.0-Setup.exe`).
- **Icons:** To apply branding, drop `icon.ico` (Windows) and `icon.icns` (macOS) into the `assets/` directory and uncomment the icon paths in `forge.config.js`.

### 2. Required Environment Variables
You MUST provide a GitHub Personal Access Token (`GITHUB_TOKEN`) with `repo` permissions to publish.

**Windows (PowerShell):**
```powershell
$env:GITHUB_TOKEN="ghp_your_personal_access_token"
```

**Mac/Linux:**
```bash
export GITHUB_TOKEN="ghp_your_personal_access_token"
```

### 3. Publishing the Prerelease
Run the automated prerelease command. This validates your environment, builds the application, packages it, and uploads the artifacts as a Draft GitHub Release.

```bash
npm run publish:prerelease
```

*(This command uses `scripts/release-check.js` to ensure variables are set before trying to build).*

### 4. Website Download Linking
Once the GitHub Release is published (moving it from "Draft" if applicable), the website should be configured to point to these standard URLs.

For version `vX.Y.Z`, the website Operations Layer env vars or links should use:
- **Windows URL:** `https://github.com/Organization/RepoName/releases/download/vX.Y.Z/ForgeLLM-Desktop-X.Y.Z-Setup.exe`
- **macOS URL:** `https://github.com/Organization/RepoName/releases/download/vX.Y.Z/forgellm_desktop-darwin-x64-X.Y.Z.zip` *(Note: requires signing)*

## Local Testing & Artifacts (Make)
To create distributable artifacts locally without publishing:
```bash
npm run make
```

**Artifact Output Locations:**
- **Windows (Squirrel):** `out/make/squirrel.windows/x64/`
  - Output: `ForgeLLM-Desktop-[version]-Setup.exe`
- **macOS (Zip):** `out/make/zip/darwin/`
  - Output: `forgellm_desktop-[platform]-[arch]-[version].zip`

*(Note: Full macOS distribution requires an active Apple Developer Program account with Developer ID Application certificates for correct code signing and notarization. Until this is configured, macOS builds will trigger security warnings on user machines).*
