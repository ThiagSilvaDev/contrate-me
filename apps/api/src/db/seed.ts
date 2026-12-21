import type { AppDatabase } from './client.js';

export const DEFAULT_PROFILE_ID = 'default-profile';

export async function ensureDefaultRecords(db: AppDatabase): Promise<void> {
  const now = new Date().toISOString();

  await db.profile.createMany({
    data: [
      {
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
      }
    ],
    skipDuplicates: true
  });
}
