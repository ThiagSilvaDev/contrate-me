import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Compiles the components as the build does, also for tests that run with a DOM.
    testTransformMode: { ssr: ['**/*.test.ts'] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,svelte}'],
      exclude: ['src/**/__tests__/**'],
      reporter: ['text-summary', 'json-summary', 'html']
    }
  }
});
