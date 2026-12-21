import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    globalSetup: ['./src/__tests__/global-setup.ts'],
    hookTimeout: 30_000,
    testTimeout: 30_000,
    teardownTimeout: 30_000,
    include: ['src/__tests__/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**', 'src/**/*.test.ts', 'src/**/*.d.ts', 'src/generated/**'],
      reporter: ['text-summary', 'json-summary', 'html']
    }
  }
});
