import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { DeepSeekModelSchema, type DeepSeekModel } from '@contrate-me/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(repoRoot, '.env') });

export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  artifactsDir: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekDefaultModel: DeepSeekModel;
}

export function loadConfig(): AppConfig {
  const parsedModel = DeepSeekModelSchema.safeParse(process.env.DEEPSEEK_DEFAULT_MODEL);

  const dbPathRaw = process.env.DATABASE_PATH || './data/contrate-me.db';
  const artifactsRaw = process.env.ARTIFACTS_DIR || './data/artifacts';

  return {
    port: Number(process.env.PORT || 3001),
    host: process.env.HOST || '127.0.0.1',
    databasePath:
      dbPathRaw === ':memory:'
        ? ':memory:'
        : path.isAbsolute(dbPathRaw)
          ? dbPathRaw
          : path.resolve(repoRoot, dbPathRaw),
    artifactsDir: path.isAbsolute(artifactsRaw)
      ? artifactsRaw
      : path.resolve(repoRoot, artifactsRaw),
    deepseekApiKey: (process.env.DEEPSEEK_API_KEY || '').trim(),
    deepseekBaseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(
      /\/+$/,
      ''
    ),
    deepseekDefaultModel: parsedModel.success ? parsedModel.data : 'deepseek-chat'
  };
}
