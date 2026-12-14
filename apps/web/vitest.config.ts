import { fileURLToPath, URL } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The Svelte plugin compiles components for tests that mount them under jsdom.
  plugins: [svelte()],
  resolve: {
    alias: {
      $lib: fileURLToPath(new URL('./src/lib', import.meta.url))
    },
    // Resolve Svelte's client runtime so `mount` works in component tests.
    conditions: ['browser']
  },
  test: {
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts']
  }
});
