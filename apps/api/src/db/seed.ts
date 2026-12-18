import { eq } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { profiles } from './schema.js';
import { firstRow } from './transaction.js';

export const DEFAULT_PROFILE_ID = 'default-profile';

export async function ensureDefaultRecords(db: AppDatabase): Promise<void> {
  const now = new Date().toISOString();

  const existingProfile = firstRow(
    await db.select().from(profiles).where(eq(profiles.id, DEFAULT_PROFILE_ID))
  );

  if (!existingProfile) {
    await db.insert(profiles).values({
      id: DEFAULT_PROFILE_ID,
      fullName: 'Seu Nome Completo',
      headline: 'Engenheiro(a) de Software',
      email: '',
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      summary: '',
      updatedAt: now
    });
  }
}
