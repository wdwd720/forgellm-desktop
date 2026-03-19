# App Assets Directory

This directory is intended to hold branding assets for building and publishing the desktop application.

## Icons Wiring
The packaging script (`forge.config.js`) is scaffolded to use standard icons for cross-platform distribution.

To enable proper branded execution and installer icons:
1. Provide an `icon.ico` file in this directory (for Windows).
2. Provide an `icon.icns` file in this directory (for macOS).
3. Open `forge.config.js` and uncomment the `icon` and `setupIcon` configuration lines.

*Since we are establishing the release foundation, these refer to default Electron icons until custom brand assets are provided.*
