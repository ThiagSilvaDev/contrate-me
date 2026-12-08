# @contrate-me/extension

Manifest V3 browser extension for capturing job descriptions directly from the active browser tab (including authenticated portals such as LinkedIn, Gupy, Workday, Indeed, Greenhouse, Lever, and Ashby) and sending them to the local Contrate-me API.

## Build

From the repository root:

```bash
npm run build:extension
```

The unpacked bundle is written to `apps/extension/dist/`.

## Local installation

### Chrome, Edge, Brave, Arc

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/dist`.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `apps/extension/dist/manifest.json`.

With Contrate-me running (`mise run dev`), open any job posting and click the extension icon — or highlight the job text and use the **"Enviar seleção para o Contrate-me"** context menu item.
