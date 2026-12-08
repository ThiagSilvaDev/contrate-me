import { eq } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { profiles } from './schema.js';

export const DEFAULT_PROFILE_ID = 'default-profile';

export function ensureDefaultRecords(db: AppDatabase): void {
  const now = new Date().toISOString();

  const existingProfile = db
    .select()
    .from(profiles)
    .where(eq(profiles.id, DEFAULT_PROFILE_ID))
    .get();

  if (!existingProfile) {
    db.insert(profiles)
      .values({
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
      })
      .run();
  }
}
