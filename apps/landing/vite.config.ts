import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { staticPage } from './plugins/static-page.js';

export default defineConfig({
  // Where the production server keeps the page's files (deploy/Caddyfile).
  base: '/landing/',
  plugins: [svelte(), tailwindcss(), staticPage()],
  build: {
    // The production server refuses fonts and scripts embedded in the page.
    assetsInlineLimit: 0
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3001',
        changeOrigin: true,
        // In production the page and the API share one address. Here the API expects the web app's.
        headers: { origin: process.env.APP_ORIGIN ?? 'http://localhost:5173' }
      }
    }
  }
});
