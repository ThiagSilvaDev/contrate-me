// TEMPORARY scaffolding for the SQLite -> Postgres migration: covers the Master Profile
// backup endpoints. Delete together with them.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

const withoutTimestamp = (backup: Record<string, unknown>) => {
  const { exportedAt: _exportedAt, ...rest } = backup;
  return rest;
};

describe('Profile backup routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  async function seedProfile() {
    const writes: Array<[string, string, Record<string, unknown>]> = [
      ['PUT', '/api/profile', { fullName: 'Maria Silva', headline: 'Dev', summary: 'Resumo.' }],
      [
        'POST',
        '/api/profile/experiences',
        {
          company: 'Acme',
          role: 'Engenheira',
          startDate: 'Jan 2020',
          isCurrent: true,
          bullets: [
            { content: 'Criou APIs.', sortOrder: 0 },
            { content: 'Liderou time.', sortOrder: 1 }
          ]
        }
      ],
      [
        'POST',
        '/api/profile/projects',
        {
          name: 'Contrate-me',
          techStack: ['TypeScript'],
          bullets: [{ content: 'Gerador de currículos.' }]
        }
      ],
      ['POST', '/api/profile/educations', { institution: 'USP', degree: 'Bacharelado' }],
      ['POST', '/api/profile/skills', { name: 'Backend', skills: ['Node.js', 'SQL'] }],
      ['POST', '/api/profile/certifications', { name: 'AWS', issuer: 'Amazon' }],
      ['POST', '/api/profile/languages', { name: 'Inglês', proficiency: 'Fluente' }]
    ];
    for (const [method, url, payload] of writes) {
      const response = await ctx.app.inject({ method: method as 'PUT' | 'POST', url, payload });
      expect(response.statusCode).toBeLessThan(300);
    }
  }

  it('exports a versioned attachment and restores it to the same content', async () => {
    await seedProfile();

    const exported = await ctx.app.inject({ method: 'GET', url: '/api/profile/backup' });
    expect(exported.statusCode).toBe(200);
    expect(exported.headers['content-disposition']).toMatch(
      /^attachment; filename="perfil-mestre-\d{4}-\d{2}-\d{2}\.json"$/
    );
    const backup = exported.json();
    expect(backup.formatVersion).toBe(1);
    expect(backup.experiences[0].bullets).toEqual([
      { content: 'Criou APIs.', sortOrder: 0 },
      { content: 'Liderou time.', sortOrder: 1 }
    ]);
    expect(JSON.stringify(backup)).not.toContain('default-profile');

    // Change the profile, then restore the backup over it.
    const extra = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/languages',
      payload: { name: 'Espanhol', proficiency: 'Básico' }
    });
    expect(extra.statusCode).toBe(201);

    const restored = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/backup',
      payload: backup
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().languages).toHaveLength(1);

    const again = await ctx.app.inject({ method: 'GET', url: '/api/profile/backup' });
    expect(withoutTimestamp(again.json())).toEqual(withoutTimestamp(backup));
  });

  it('rejects an invalid backup and keeps the current profile', async () => {
    await seedProfile();
    const before = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    const backup = (await ctx.app.inject({ method: 'GET', url: '/api/profile/backup' })).json();

    for (const payload of [
      { ...backup, formatVersion: 2 },
      { ...backup, basics: { ...backup.basics, fullName: '' } },
      { ...backup, experiences: [{ company: 'Sem cargo' }] },
      { formatVersion: 1 }
    ]) {
      const response = await ctx.app.inject({
        method: 'POST',
        url: '/api/profile/backup',
        payload
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe('Arquivo de backup do perfil inválido');
    }

    const after = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    expect(after).toEqual(before);
  });
});
