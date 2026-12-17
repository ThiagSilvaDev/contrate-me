# @contrate-me/extension

Manifest V3 browser extension for capturing job descriptions directly from the active browser tab (including authenticated portals such as LinkedIn, Gupy, Workday, Indeed, Greenhouse, Lever, and Ashby) and sending them to the local Contrate-me API.

## Build

From the repository root:

```bash
npm run build:extension
```

The build writes one unpacked extension per browser and prints the size of each bundle:

| Directory                      | Browser                  | Background                  |
| :----------------------------- | :----------------------- | :-------------------------- |
| `apps/extension/dist/chrome/`  | Chrome, Edge, Brave, Arc | `background.service_worker` |
| `apps/extension/dist/firefox/` | Firefox 121+             | `background.scripts`        |

Production builds are minified. For readable bundles with inline source maps, run `mise exec -- node apps/extension/scripts/build.mjs --dev`.

`public/manifest.json` is the shared base manifest: the build adds the `background` key for each browser and drops the Gecko-only settings from the Chrome manifest. The icons in `public/icons/` are static files.

## Local installation

### Chrome, Edge, Brave, Arc

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/dist/chrome`.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `apps/extension/dist/firefox/manifest.json`.

With Contrate-me running (`mise run dev`), open any job posting and click the extension icon — or highlight the job text and use the **"Enviar seleção para o Contrate-me"** context menu item.

### Custom API URL

The extension may call the default local API (`http://127.0.0.1:3001` or `http://localhost:3001`) out of the box. When you save another API URL under **Configurações de conexão**, the popup asks the browser for access to that host (declared in `optional_host_permissions`). If you decline, the URL is saved but requests to it may fail.

## Architecture

| Module                         | Role                                                                                          |
| :----------------------------- | :-------------------------------------------------------------------------------------------- |
| `src/background.ts`            | Service worker entry: context menu and message listener (checks the sender and the shape).    |
| `src/background/handlers.ts`   | Request handlers, submission (one in flight per job), badges and notifications.               |
| `src/background/api-client.ts` | API calls with timeouts, response validation with the shared schemas, application list cache. |
| `src/messages.ts`              | Typed popup ↔ worker requests and responses, the `send()` helper and request validation.     |
| `src/popup/popup.ts`           | Popup UI.                                                                                     |
| `src/extract-page.ts`          | Script injected into the tab; returns the extracted job.                                      |
| `src/extractors/`              | Extractor registry and the site-specific extractors.                                          |

### Extractors

`src/extractors/index.ts` registers an ordered list of extractors (`EXTRACTORS`). Each implements `Extractor` from `types.ts`: a `source`, a pt-BR `label`, `matches(url)` and `extract(doc, page)`. A text selection of at least 40 characters wins over every extractor; otherwise the first extractor that matches the URL and returns a result is used. The source union and the popup labels are derived from the registry.

To support a new job portal, add a `portalExtractor({...})` entry with its selectors to `PORTAL_EXTRACTORS` in `portals.ts`, plus an HTML fixture and a case in `src/__tests__/fixtures.test.ts`. Sites that need more logic (like LinkedIn in `linkedin.ts`, with its text helpers in `linkedin-text.ts` and URL helpers in `linkedin-url.ts`) implement `Extractor` directly.

Every result records the `strategy` that produced it (for example `sdui-expandable-text`, `selector:#job-details`, `about-heading`, or `text-boundaries` for LinkedIn). The popup shows it as a tooltip on the source badge and logs it to the console, which helps diagnose poor extractions.

Extractors read text with `innerText` in the browser and fall back to a cloned DOM walk where there is no layout (jsdom in tests, detached or hidden nodes).

## Tests

```bash
mise exec -- npm run test --workspace=@contrate-me/extension
```

`src/__tests__/fixtures/` holds HTML snapshots of each supported portal (several LinkedIn layouts). Background and config tests run against the minimal `chrome` mock in `src/__tests__/chrome-mock.ts`.
