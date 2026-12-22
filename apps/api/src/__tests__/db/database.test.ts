import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../db/client.js';
import { withTransaction } from '../../db/transaction.js';
import {
  findByIdForUpdate,
  insert as insertApplication,
  updateById
} from '../../repositories/application-repository.js';
import { insertMessage } from '../../repositories/chat-repository.js';
import {
  appendRecordBullet,
  appendSkill,
  createExperience,
  createLanguage,
  createSkillCategory,
  getFullProfile,
  getProfileId
} from '../../repositories/profile-repository.js';
import { createTestDatabase, provisionTestDatabaseUrl } from '../test-helpers.js';

describe('createDatabase', () => {
  it('connects to a Postgres database and creates a blank profile on first use', async () => {
    const handle = await createTestDatabase();
    try {
      expect((await getFullProfile(handle.db, handle.userId)).basics.id).toBe(
        await getProfileId(handle.db, handle.userId)
      );
      await handle.db.aiCall.create({
        data: {
          id: 'call-1',
          userId: handle.userId,
          createdAt: '2026-12-19T12:00:00.000Z',
          applicationId: 'missing-app-id',
          step: 'analyzeJob',
          provider: 'deepseek',
          model: 'deepseek-flash',
          reasoning: 'off',
          attempt: 1,
          outcome: 'accepted',
          durationMs: 120
        }
      });
      const rows = await handle.db.aiCall.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.applicationId).toBe('missing-app-id');
    } finally {
      await handle.close();
    }
  });

  it('opens an existing Postgres database again without losing its data', async () => {
    const provisioned = await provisionTestDatabaseUrl();
    try {
      const first = await createDatabase(provisioned.url);
      try {
        await first.db.user.create({
          data: { id: 'reopened', email: 'ana@exemplo.com', name: '' }
        });
        await createLanguage(first.db, 'reopened', {
          name: 'Inglês',
          proficiency: 'Fluente',
          sortOrder: 0
        });
      } finally {
        await first.close();
      }

      const second = await createDatabase(provisioned.url);
      try {
        expect((await getFullProfile(second.db, 'reopened')).languages).toMatchObject([
          { name: 'Inglês' }
        ]);
      } finally {
        await second.close();
      }
    } finally {
      await provisioned.drop();
    }
  });
});

describe('withTransaction', () => {
  it('rolls back every write made through db when the work throws', async () => {
    const handle = await createTestDatabase();
    try {
      await expect(
        withTransaction(handle.db, async () => {
          await createLanguage(handle.db, handle.userId, {
            name: 'Inglês',
            proficiency: 'Fluente',
            sortOrder: 0
          });
          throw new Error('stop');
        })
      ).rejects.toThrow('stop');
      expect((await getFullProfile(handle.db, handle.userId)).languages).toEqual([]);
    } finally {
      await handle.close();
    }
  });

  it('joins an active transaction when nested, committing or rolling back together', async () => {
    const handle = await createTestDatabase();
    try {
      await expect(
        withTransaction(handle.db, async () => {
          await withTransaction(handle.db, async () => {
            await createLanguage(handle.db, handle.userId, {
              name: 'Espanhol',
              proficiency: 'Intermediário',
              sortOrder: 0
            });
          });
          throw new Error('outer-abort');
        })
      ).rejects.toThrow('outer-abort');
      expect((await getFullProfile(handle.db, handle.userId)).languages).toEqual([]);

      await withTransaction(handle.db, async () => {
        await createLanguage(handle.db, handle.userId, {
          name: 'Inglês',
          proficiency: 'Fluente',
          sortOrder: 0
        });
        await withTransaction(handle.db, async () => {
          await createLanguage(handle.db, handle.userId, {
            name: 'Francês',
            proficiency: 'Básico',
            sortOrder: 1
          });
        });
      });
      expect(
        (await getFullProfile(handle.db, handle.userId)).languages.map(({ name }) => name)
      ).toEqual(['Inglês', 'Francês']);
    } finally {
      await handle.close();
    }
  });

  it('serializes concurrent FOR UPDATE operations without lost updates or sequence conflicts', async () => {
    const handle = await createTestDatabase();
    try {
      const categoryId = await createSkillCategory(handle.db, handle.userId, {
        name: 'Backend',
        skills: ['TypeScript'],
        sortOrder: 0
      });
      await Promise.all([
        appendSkill(handle.db, handle.userId, categoryId, 'Docker'),
        appendSkill(handle.db, handle.userId, categoryId, 'PostgreSQL'),
        appendSkill(handle.db, handle.userId, categoryId, 'Prisma')
      ]);
      const skills =
        (await getFullProfile(handle.db, handle.userId)).skillCategories[0]?.skills ?? [];
      expect(skills).toHaveLength(4);
      expect(new Set(skills)).toEqual(new Set(['TypeScript', 'Docker', 'PostgreSQL', 'Prisma']));

      const experienceId = await createExperience(handle.db, handle.userId, {
        company: 'Acme',
        role: 'Engineer',
        location: 'Remoto',
        startDate: '2024',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [{ content: 'Bullet inicial', sortOrder: 0 }]
      });
      await Promise.all([
        appendRecordBullet(handle.db, handle.userId, experienceId, 'Bullet concorrente A'),
        appendRecordBullet(handle.db, handle.userId, experienceId, 'Bullet concorrente B')
      ]);
      const bullets =
        (await getFullProfile(handle.db, handle.userId)).experiences[0]?.bullets ?? [];
      expect(bullets).toHaveLength(3);
      expect(bullets.map(({ sortOrder }) => sortOrder)).toEqual([0, 1, 2]);
      expect(new Set(bullets.map(({ content }) => content))).toEqual(
        new Set(['Bullet inicial', 'Bullet concorrente A', 'Bullet concorrente B'])
      );

      const appId = 'app-concurrent-lock';
      await insertApplication(handle.db, {
        id: appId,
        profileId: await getProfileId(handle.db, handle.userId),
        jobTitle: 'Initial Title',
        rawJobText: 'Vaga teste',
        createdAt: '2026-12-19T12:00:00.000Z',
        updatedAt: '2026-12-19T12:00:00.000Z'
      });

      const inserted = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          insertMessage(handle.db, appId, { role: 'note', text: `Nota ${i + 1}` })
        )
      );
      expect(inserted).toHaveLength(5);
      const rows = await handle.db.applicationMessage.findMany({
        where: { applicationId: appId },
        orderBy: { seq: 'asc' }
      });
      expect(rows.map(({ seq }) => seq)).toEqual([1, 2, 3, 4, 5]);

      // Verify findByIdForUpdate blocks a second transaction until the first commits its update.
      let notifyFirstLocked!: () => void;
      const firstLocked = new Promise<void>((resolve) => {
        notifyFirstLocked = resolve;
      });
      let releaseFirst!: () => void;
      const allowFirstCommit = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      const events: string[] = [];

      const tx1 = withTransaction(handle.db, async () => {
        const locked = await findByIdForUpdate(handle.db, handle.userId, appId);
        expect(locked?.jobTitle).toBe('Initial Title');
        events.push('tx1:locked');
        notifyFirstLocked();
        await allowFirstCommit;
        await updateById(handle.db, handle.userId, appId, { jobTitle: 'Updated Under Lock' });
        events.push('tx1:committing');
      });

      await firstLocked;
      const tx2 = withTransaction(handle.db, async () => {
        const locked = await findByIdForUpdate(handle.db, handle.userId, appId);
        events.push(`tx2:locked:${locked?.jobTitle}`);
      });

      // Give tx2 a moment to reach Postgres and block on the row lock held by tx1.
      await new Promise((resolve) => setTimeout(resolve, 75));
      expect(events).toEqual(['tx1:locked']);

      releaseFirst();
      await Promise.all([tx1, tx2]);
      expect(events).toEqual(['tx1:locked', 'tx1:committing', 'tx2:locked:Updated Under Lock']);
    } finally {
      await handle.close();
    }
  });
});
