# Normalizer Regression Smokes

These smokes protect the current narrow normalizer/runtime contract with three fast checks:

1. Supported browser prompt
   `find a good beginner video on training ai models`
   Pass means an accepted normalized task is mapped into the deterministic browser operator path and produces a browser action card.

2. Unsupported local prompt
   `open my downloads folder`
   Pass means the Run flow returns a stable unsupported/not-available-yet result, does not invoke the browser normalizer, and does not fake a retrieval or action success.

3. Dead relay fallback
   Pass means the Electron normalizer client returns `error / backend-unavailable` for a browser-worthy prompt when the relay URL points at a dead port.

## Command

```powershell
npm run smoke:normalizer
```

The harness starts a temporary Vite dev server and uses an installed Chromium-based browser (`msedge` first, then `chrome`) through `playwright-core`.

## What a pass means

- The current store/runtime seam still accepts a supported normalized browser task.
- Explicit unsupported local prompts still stop honestly before retrieval or fake execution.
- Dead relay handling still returns the stable fallback error code the desktop relies on.

## What these smokes do not cover

- Real OpenAI relay calls
- Full Electron window behavior
- Browser operator execution against the extension or local bridge
- UI rendering details beyond the load-bearing action/outcome contract
- Unsupported prompt categories beyond the explicit local/file/shell case covered here
