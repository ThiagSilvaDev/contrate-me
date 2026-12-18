import { defineConfig } from 'drizzle-kit';

/** `drizzle-kit generate` writes a migration to ./drizzle from changes to the schema. */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle'
});
