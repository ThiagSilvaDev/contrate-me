import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  MAX_SAVED_INSTRUCTION_SKILLS,
  type InstructionSkill
} from '@contrate-me/shared';
import { DB_MIGRATIONS, getSchemaVersion, hasColumn, runMigrations } from '../../db/migrations.js';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

const INSTRUCTION_SKILL_WITH_TOOLS = [
  '---',
  'name: resume-writer',
  'description: Tom direto e focado em métricas',
  'allowed-tools: Bash, Read',
  '---',
  '',
  '# Escrita de currículo',
  '',
  'Use verbos de ação. Veja [o guia](./guide.md).'
].join('\n');

describe('Instruction skill routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const importInstructionSkill = (payload: unknown) =>
    ctx.app.inject({ method: 'POST', url: '/api/instruction-skills', payload: payload as object });
  const listNames = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/api/instruction-skills' }))
      .json<InstructionSkill[]>()
      .map((skill) => skill.name);

  it('imports a SKILL.md, returns it with warnings, and lists it', async () => {
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/instruction-skills' })).json()
    ).toEqual([]);

    const res = await importInstructionSkill({
      fileName: 'SKILL.md',
      content: INSTRUCTION_SKILL_WITH_TOOLS
    });
    expect(res.statusCode).toBe(201);
    const skill = res.json<InstructionSkill>();
    expect(skill).toMatchObject({
      name: 'resume-writer',
      description: 'Tom direto e focado em métricas',
      body: '# Escrita de currículo\n\nUse verbos de ação. Veja [o guia](./guide.md).',
      enabled: true
    });
    expect(skill.id).toBeTruthy();
    expect(skill.warnings.map((w) => w.code)).toEqual(['tools', 'relative-links']);

    const list = (await ctx.app.inject({ method: 'GET', url: '/api/instruction-skills' })).json();
    expect(list).toEqual([skill]);
  });

  it('rejects malformed, empty, oversized and missing content with pt-BR messages', async () => {
    const cases: Array<[unknown, string | RegExp]> = [
      [{ content: '---\nname: x\nsem fechar' }, /não tem a linha "---" que o fecha/],
      [{ content: '---\nname: x\n---\n   ' }, /A skill está vazia/],
      [{ content: '' }, 'Envie um arquivo .md ou cole o conteúdo da skill.'],
      [{}, 'Envie um arquivo .md ou cole o conteúdo da skill.'],
      [
        { content: 'x'.repeat(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH + 1) },
        'A skill passa do limite de 10.000 caracteres.'
      ],
      [{ content: 'Só texto, sem título' }, /Informe um nome para a skill/]
    ];
    for (const [payload, message] of cases) {
      const res = await importInstructionSkill(payload);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatch(message);
    }
    expect(await listNames()).toEqual([]);
  });

  it('refuses the skill after the saved limit', async () => {
    for (let index = 1; index <= MAX_SAVED_INSTRUCTION_SKILLS; index += 1) {
      const res = await importInstructionSkill({
        fileName: `skill-${index}.md`,
        content: 'Instrução'
      });
      expect(res.statusCode).toBe(201);
    }
    const res = await importInstructionSkill({ fileName: 'extra.md', content: 'Instrução' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe(
      'Você já tem 30 skills salvas. Exclua uma antes de importar outra.'
    );
    expect(await listNames()).toHaveLength(MAX_SAVED_INSTRUCTION_SKILLS);
  });

  it('lists skills in creation order', async () => {
    for (const name of ['Primeira', 'Segunda', 'Terceira']) {
      await importInstructionSkill({ fileName: `${name}.md`, content: 'Instrução' });
    }
    expect(await listNames()).toEqual(['Primeira', 'Segunda', 'Terceira']);
  });

  it('toggles enabled and renames via PATCH', async () => {
    const skill = (
      await importInstructionSkill({ content: INSTRUCTION_SKILL_WITH_TOOLS })
    ).json<InstructionSkill>();
    const patch = (payload: object, id = skill.id) =>
      ctx.app.inject({ method: 'PATCH', url: `/api/instruction-skills/${id}`, payload });

    const disabled = await patch({ enabled: false });
    expect(disabled.statusCode).toBe(200);
    expect(disabled.json()).toMatchObject({ enabled: false, name: 'resume-writer' });

    const renamed = await patch({ name: '  Tom formal  ' });
    expect(renamed.json()).toMatchObject({ enabled: false, name: 'Tom formal' });
    expect(renamed.json().body).toBe(skill.body);
    expect(renamed.json().warnings).toEqual(skill.warnings);

    const empty = await patch({});
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error).toBe('Nada para atualizar.');
    const blankName = await patch({ name: '   ' });
    expect(blankName.statusCode).toBe(400);
    expect(blankName.json().error).toBe('Informe um nome para a skill.');
    const badType = await patch({ enabled: 'sim' });
    expect(badType.statusCode).toBe(400);
    expect(badType.json().error).toBe('Dados da skill inválidos.');

    const missing = await patch({ enabled: true }, 'nao-existe');
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error).toBe('Skill não encontrada');

    const [stored] = (
      await ctx.app.inject({ method: 'GET', url: '/api/instruction-skills' })
    ).json();
    expect(stored).toMatchObject({ enabled: false, name: 'Tom formal' });
  });

  it('deletes a skill and returns 404 for unknown ids', async () => {
    const keep = (
      await importInstructionSkill({ fileName: 'Fica.md', content: 'A' })
    ).json<InstructionSkill>();
    const gone = (
      await importInstructionSkill({ fileName: 'Sai.md', content: 'B' })
    ).json<InstructionSkill>();

    const res = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/instruction-skills/${gone.id}`
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(await listNames()).toEqual([keep.name]);

    const again = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/instruction-skills/${gone.id}`
    });
    expect(again.statusCode).toBe(404);
    expect(again.json().error).toBe('Skill não encontrada');
  });
});

describe('migration 13 (instruction skills)', () => {
  it('creates the table and snapshot column, and is safe to re-run from version 12', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      expect(getSchemaVersion(sqlite)).toBe(DB_MIGRATIONS.at(-1)?.version);
      expect(hasColumn(sqlite, 'instruction_skills', 'warnings_json')).toBe(true);
      expect(hasColumn(sqlite, 'applications', 'instruction_skills_json')).toBe(true);

      sqlite
        .prepare(
          "INSERT INTO instruction_skills (id, name, body, created_at, updated_at) VALUES ('s1', 'Tom', 'Texto', '2026-12-09', '2026-12-09')"
        )
        .run();

      // Re-running migration 13 over an existing table keeps data and defaults.
      sqlite.pragma('user_version = 12');
      runMigrations(sqlite);
      expect(getSchemaVersion(sqlite)).toBe(DB_MIGRATIONS.at(-1)?.version);
      expect(sqlite.prepare("SELECT * FROM instruction_skills WHERE id = 's1'").get()).toEqual({
        id: 's1',
        name: 'Tom',
        description: '',
        body: 'Texto',
        enabled: 1,
        warnings_json: '[]',
        created_at: '2026-12-09',
        updated_at: '2026-12-09'
      });

      // Upgrading a version 12 database without the new objects adds them.
      sqlite.exec('DROP TABLE instruction_skills');
      sqlite.exec('ALTER TABLE applications DROP COLUMN instruction_skills_json');
      sqlite.pragma('user_version = 12');
      runMigrations(sqlite);
      expect(hasColumn(sqlite, 'instruction_skills', 'id')).toBe(true);
      expect(hasColumn(sqlite, 'applications', 'instruction_skills_json')).toBe(true);
    } finally {
      sqlite.close();
    }
  });
});
