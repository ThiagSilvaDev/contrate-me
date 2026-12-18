import path from 'node:path';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../../db/client.js';
import { getFullProfile } from '../../repositories/profile-repository.js';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

describe('Profile routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it('reorders all skill categories atomically and rejects invalid permutations', async () => {
    for (const [index, name] of ['Backend', 'Frontend', 'Dados'].entries()) {
      const response = await ctx.app.inject({
        method: 'POST',
        url: '/api/profile/skills',
        payload: { name, skills: [name], sortOrder: index }
      });
      expect(response.statusCode).toBe(201);
    }

    const initial = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    const ids = initial.skillCategories.map((category: { id: string }) => category.id);
    const reversed = [...ids].reverse();
    const reorder = await ctx.app.inject({
      method: 'PUT',
      url: '/api/profile/skills/reorder',
      payload: { categoryIds: reversed }
    });
    expect(reorder.statusCode).toBe(200);
    expect(reorder.json().skillCategories.map((category: { id: string }) => category.id)).toEqual(
      reversed
    );
    expect(
      reorder.json().skillCategories.map((category: { sortOrder: number }) => category.sortOrder)
    ).toEqual([0, 1, 2]);

    for (const invalid of [
      [ids[0], ids[0], ids[2]],
      [ids[0], ids[1], 'unknown'],
      ids.slice(0, 2)
    ]) {
      const response = await ctx.app.inject({
        method: 'PUT',
        url: '/api/profile/skills/reorder',
        payload: { categoryIds: invalid }
      });
      expect(response.statusCode).toBe(400);
      const persisted = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
      expect(persisted.skillCategories).toEqual(reorder.json().skillCategories);
    }
  });

  it('creates and updates projects with isCurrent flag and clears endDate when current', async () => {
    const createRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/projects',
      payload: {
        name: 'Contrate-me',
        roleOrContext: 'Autor',
        url: 'https://contrate.me',
        repoUrl: 'https://github.com/user/contrate-me',
        techStack: ['TypeScript', 'Svelte'],
        startDate: 'Jan 2025',
        endDate: 'Dez 2025',
        isCurrent: true,
        bullets: [{ content: 'Construiu gerador de currículos ATS.' }]
      }
    });
    expect(createRes.statusCode).toBe(201);
    const createdProj = createRes.json().projects[0];
    expect(createdProj.name).toBe('Contrate-me');
    expect(createdProj.isCurrent).toBe(true);
    expect(createdProj.endDate).toBe('');

    const updateRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/profile/projects/${createdProj.id}`,
      payload: {
        name: 'Contrate-me',
        roleOrContext: 'Autor',
        url: 'https://contrate.me',
        repoUrl: 'https://github.com/user/contrate-me',
        techStack: ['TypeScript', 'Svelte'],
        startDate: 'Jan 2025',
        endDate: 'Out 2025',
        isCurrent: false,
        bullets: [{ content: 'Construiu gerador de currículos ATS.' }]
      }
    });
    expect(updateRes.statusCode).toBe(200);
    const updatedProj = updateRes.json().projects[0];
    expect(updatedProj.isCurrent).toBe(false);
    expect(updatedProj.endDate).toBe('Out 2025');

    const defaultFlagRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/projects',
      payload: {
        name: 'Legacy Tool',
        startDate: '2023',
        endDate: '2024',
        bullets: []
      }
    });
    expect(defaultFlagRes.statusCode).toBe(201);
    const legacyProj = defaultFlagRes
      .json()
      .projects.find((p: { name: string }) => p.name === 'Legacy Tool');
    expect(legacyProj.isCurrent).toBe(false);
  });

  it('updates saved educations, skill categories, certifications, and languages via PUT', async () => {
    // 1. Education: create -> update
    const createEduRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/educations',
      payload: {
        institution: 'USP',
        degree: 'Bacharelado em Ciência da Computação',
        fieldOfStudy: 'Sistemas',
        startDate: '2018',
        endDate: '2022'
      }
    });
    expect(createEduRes.statusCode).toBe(201);
    const createdEdu = createEduRes.json().educations[0];

    const updateEduRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/profile/educations/${createdEdu.id}`,
      payload: {
        institution: 'Universidade de São Paulo (USP)',
        degree: 'Bacharelado em Engenharia da Computação',
        fieldOfStudy: 'Inteligência Artificial',
        startDate: '2019',
        endDate: '2023',
        sortOrder: 0
      }
    });
    expect(updateEduRes.statusCode).toBe(200);
    const updatedEdu = updateEduRes.json().educations[0];
    expect(updatedEdu.institution).toBe('Universidade de São Paulo (USP)');
    expect(updatedEdu.degree).toBe('Bacharelado em Engenharia da Computação');
    expect(updatedEdu.fieldOfStudy).toBe('Inteligência Artificial');
    expect(updatedEdu.startDate).toBe('2019');
    expect(updatedEdu.endDate).toBe('2023');
    expect('gpaOrHonors' in updatedEdu).toBe(false);
    expect('location' in updatedEdu).toBe(false);

    // Legacy location field is ignored on update
    const legacyLocationRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/profile/educations/${createdEdu.id}`,
      payload: {
        institution: 'Universidade de São Paulo (USP)',
        degree: 'Bacharelado em Engenharia da Computação',
        fieldOfStudy: 'Inteligência Artificial',
        location: 'São Paulo, SP',
        startDate: '2019',
        endDate: '2023',
        sortOrder: 0
      }
    });
    expect(legacyLocationRes.statusCode).toBe(200);
    expect('location' in legacyLocationRes.json().educations[0]).toBe(false);

    // 2. Skill Category: create -> update
    const createSkillRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/skills',
      payload: {
        name: 'Backend',
        skills: ['Node.js', 'Fastify']
      }
    });
    expect(createSkillRes.statusCode).toBe(201);
    const createdSkill = createSkillRes.json().skillCategories[0];

    const updateSkillRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/profile/skills/${createdSkill.id}`,
      payload: {
        name: 'Backend & APIs',
        skills: ['Node.js', 'Fastify', 'PostgreSQL', 'Drizzle ORM'],
        sortOrder: 0
      }
    });
    expect(updateSkillRes.statusCode).toBe(200);
    const updatedSkill = updateSkillRes.json().skillCategories[0];
    expect(updatedSkill.name).toBe('Backend & APIs');
    expect(updatedSkill.skills).toEqual(['Node.js', 'Fastify', 'PostgreSQL', 'Drizzle ORM']);

    // 3. Certification: create -> update
    const createCertRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/certifications',
      payload: {
        name: 'AWS Cloud Practitioner',
        issuer: 'AWS',
        issueDate: '2023',
        url: ''
      }
    });
    expect(createCertRes.statusCode).toBe(201);
    const createdCert = createCertRes.json().certifications[0];

    const updateCertRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/profile/certifications/${createdCert.id}`,
      payload: {
        name: 'AWS Solutions Architect Associate',
        issuer: 'Amazon Web Services',
        issueDate: '2024',
        url: 'https://aws.amazon.com/verification/123',
        sortOrder: 0
      }
    });
    expect(updateCertRes.statusCode).toBe(200);
    const updatedCert = updateCertRes.json().certifications[0];
    expect(updatedCert.name).toBe('AWS Solutions Architect Associate');
    expect(updatedCert.issuer).toBe('Amazon Web Services');
    expect(updatedCert.issueDate).toBe('2024');
    expect(updatedCert.url).toBe('https://aws.amazon.com/verification/123');

    // 4. Language: create -> update
    const createLangRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/languages',
      payload: {
        name: 'Inglês',
        proficiency: 'Intermediário B2'
      }
    });
    expect(createLangRes.statusCode).toBe(201);
    const createdLang = createLangRes.json().languages[0];

    const updateLangRes = await ctx.app.inject({
      method: 'PUT',
      url: `/api/profile/languages/${createdLang.id}`,
      payload: {
        name: 'Inglês',
        proficiency: 'Fluente C2',
        sortOrder: 0
      }
    });
    expect(updateLangRes.statusCode).toBe(200);
    const updatedLang = updateLangRes.json().languages[0];
    expect(updatedLang.name).toBe('Inglês');
    expect(updatedLang.proficiency).toBe('Fluente C2');

    // 5. Missing IDs return 404
    const notFoundEdu = await ctx.app.inject({
      method: 'PUT',
      url: '/api/profile/educations/non-existent',
      payload: { institution: 'X', degree: 'Y' }
    });
    expect(notFoundEdu.statusCode).toBe(404);

    const notFoundSkill = await ctx.app.inject({
      method: 'PUT',
      url: '/api/profile/skills/non-existent',
      payload: { name: 'X', skills: ['Y'] }
    });
    expect(notFoundSkill.statusCode).toBe(404);

    const notFoundCert = await ctx.app.inject({
      method: 'PUT',
      url: '/api/profile/certifications/non-existent',
      payload: { name: 'X' }
    });
    expect(notFoundCert.statusCode).toBe(404);

    const notFoundLang = await ctx.app.inject({
      method: 'PUT',
      url: '/api/profile/languages/non-existent',
      payload: { name: 'X', proficiency: 'Y' }
    });
    expect(notFoundLang.statusCode).toBe(404);

    // Deleting a missing record is a 404 too, for every collection.
    for (const collection of [
      'experiences',
      'projects',
      'educations',
      'skills',
      'certifications',
      'languages'
    ]) {
      const missing = await ctx.app.inject({
        method: 'DELETE',
        url: `/api/profile/${collection}/non-existent`
      });
      expect(missing.statusCode, collection).toBe(404);
      expect(missing.json().error, collection).toMatch(/não encontrad[ao]/);
    }
  });

  it('keeps a failed write out of the profile and hides the internal error', async () => {
    ctx.db.run(
      sql`CREATE TRIGGER fail_languages BEFORE INSERT ON languages
          BEGIN SELECT RAISE(ABORT, 'internal detail'); END`
    );
    const failed = await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/languages',
      payload: { name: 'Inglês', proficiency: 'Fluente' }
    });
    expect(failed.statusCode).toBe(500);
    expect(failed.json()).toEqual({ error: expect.any(String) });
    expect(failed.json().error).not.toContain('internal detail');
    expect((await getFullProfile(ctx.db)).languages).toEqual([]);
  });

  it('migrates legacy SQLite projects table without is_current column idempotently', async () => {
    const legacyDbPath = path.join(ctx.tempArtifactsDir, 'legacy.sqlite');
    const rawSqlite = new Database(legacyDbPath);
    rawSqlite.exec(`
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        headline TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        linkedin_url TEXT NOT NULL DEFAULT '',
        github_url TEXT NOT NULL DEFAULT '',
        portfolio_url TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        role_or_context TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        repo_url TEXT NOT NULL DEFAULT '',
        tech_stack_json TEXT NOT NULL DEFAULT '[]',
        start_date TEXT NOT NULL DEFAULT '',
        end_date TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO profiles (id, full_name, updated_at) VALUES ('default-profile', 'Teste', '2025-01-01T00:00:00.000Z');
      INSERT INTO projects (id, profile_id, name, start_date, end_date) VALUES ('p-legacy', 'default-profile', 'Projeto Antigo', '2023', '2024');
    `);
    rawSqlite.close();

    const firstOpen = await createDatabase(legacyDbPath);
    try {
      const profile = await getFullProfile(firstOpen.db);
      expect(profile.projects).toHaveLength(1);
      expect(profile.projects[0].id).toBe('p-legacy');
      expect(profile.projects[0].isCurrent).toBe(false);
      firstOpen.sqlite.exec('ALTER TABLE applications DROP COLUMN condensation_changes_json');
      firstOpen.sqlite.pragma('user_version = 0');
    } finally {
      firstOpen.close();
    }

    // Re-opening also migrates databases created before condensation reports.
    const secondOpen = await createDatabase(legacyDbPath);
    try {
      const profile = await getFullProfile(secondOpen.db);
      expect(
        secondOpen.sqlite.prepare('SELECT condensation_changes_json FROM applications').all()
      ).toEqual([]);
      expect(profile.projects[0].isCurrent).toBe(false);
    } finally {
      secondOpen.close();
    }
  });
});
