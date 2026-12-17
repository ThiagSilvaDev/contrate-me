import type { AiProvider } from '@contrate-me/shared';

/** The environment variable each provider's key can also come from. */
export const API_KEY_ENV: Readonly<Record<AiProvider, string>> = {
  deepseek: 'DEEPSEEK_API_KEY',
  openai: 'OPENAI_API_KEY'
};
