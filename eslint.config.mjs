import { defineConfig, globalIgnores } from 'eslint/config';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import svelteConfig from './apps/web/svelte.config.js';

export default defineConfig(
  globalIgnores([
    '**/dist/**',
    '**/build/**',
    '**/node_modules/**',
    '**/coverage/**',
    '**/.svelte-kit/**',
    'apps/api/jobspy/.venv/**',
    'apps/api/src/generated/**',
    'data/**'
  ]),

  js.configs.recommended,
  tseslint.configs.recommended,
  svelte.configs.recommended,

  // Node.js and backend
  {
    files: [
      'packages/**/*.ts',
      'apps/api/**/*.ts',
      'apps/extension/scripts/**/*.{js,mjs}',
      'eslint.config.mjs'
    ],
    languageOptions: {
      globals: globals.node
    }
  },

  // Browser
  {
    files: ['apps/web/**/*.{js,ts,svelte}', 'apps/extension/src/**/*.ts'],
    languageOptions: {
      globals: globals.browser
    }
  },

  // Svelte + TypeScript
  {
    files: ['apps/web/**/*.svelte', 'apps/web/**/*.svelte.ts', 'apps/web/**/*.svelte.js'],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: ['.svelte'],
        parser: tseslint.parser,
        svelteConfig
      }
    }
  },

  // Project rules
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ]
    }
  },

  // API: database calls are async, so a promise left without `await` is a silent bug.
  {
    files: ['apps/api/src/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error'
    }
  },

  // Disable formatting-related ESLint rules last
  prettier,
  svelte.configs.prettier
);
