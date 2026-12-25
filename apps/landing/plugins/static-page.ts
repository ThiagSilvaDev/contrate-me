import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';

const PLACEHOLDER = '<!--page-->';
const RENDERER = '/src/render.ts';

async function renderPage(server: ViteDevServer): Promise<string> {
  const { renderPage } = (await server.ssrLoadModule(RENDERER)) as { renderPage: () => string };
  return renderPage();
}

/** The build has no server to compile the components with, so it borrows one. */
async function renderOnce(root: string): Promise<string> {
  const server = await createServer({
    root,
    configFile: false,
    plugins: [svelte()],
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }
  });
  try {
    return await renderPage(server);
  } finally {
    await server.close();
  }
}

/**
 * Writes the Svelte page into `index.html`. Visitors and search engines get the whole text
 * without running JavaScript, and Svelte itself never reaches the browser.
 */
export function staticPage(): Plugin {
  let root = '';
  return {
    name: 'static-page',
    configResolved(config) {
      root = config.root;
    },
    // No module of the browser imports the components, so Vite would not reload for them.
    configureServer({ watcher, ws }) {
      watcher.on('change', (file) => {
        if (file.startsWith(`${root}/src/`)) ws.send({ type: 'full-reload' });
      });
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html, { server }) {
        const page = await (server ? renderPage(server) : renderOnce(root));
        return html.replace(PLACEHOLDER, () => page);
      }
    }
  };
}
