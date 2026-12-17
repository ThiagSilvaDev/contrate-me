import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  parseInstructionSkillMarkdown,
  type InstructionSkill
} from '@contrate-me/shared';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

/** Synthetic SKILL.md acceptance fixtures; real user skills never live in the repository. */
const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/instruction-skills/${name}`, import.meta.url), 'utf8');

describe('SKILL.md acceptance fixtures', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const importFixture = (fileName: string) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/instruction-skills',
      payload: { fileName, content: fixture(fileName) }
    });

  it('imports a valid skill with its frontmatter and no warnings', async () => {
    const res = await importFixture('valid.md');
    expect(res.statusCode).toBe(201);
    const skill = res.json<InstructionSkill>();
    expect(skill).toMatchObject({
      name: 'Tom direto',
      description: 'Frases curtas, verbos de ação e foco em resultados já descritos no perfil.',
      enabled: true,
      warnings: []
    });
    expect(skill.body.startsWith('# Tom direto')).toBe(true);
    expect(skill.body).not.toContain('---');
  });

  it('rejects a skill whose frontmatter never closes', async () => {
    const res = await importFixture('malformed.md');
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toContain('não tem a linha "---" que o fecha');
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/instruction-skills' })).json()
    ).toEqual([]);
  });

  it('rejects a skill over the content limit', async () => {
    const content = fixture('too-large.md');
    expect(content.length).toBeGreaterThan(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH);
    expect(parseInstructionSkillMarkdown(content, 'too-large.md')).toMatchObject({ ok: false });

    const res = await importFixture('too-large.md');
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toBe(
      'A skill passa do limite de 10.000 caracteres.'
    );
  });

  it('imports a chatbot skill with tools and scripts as text only, with warnings', async () => {
    const res = await importFixture('with-scripts.md');
    expect(res.statusCode).toBe(201);
    const skill = res.json<InstructionSkill>();
    expect(skill.name).toBe('resume-helper');
    expect(skill.warnings.map((warning) => warning.code).sort()).toEqual([
      'bundled-files',
      'code-blocks',
      'relative-links',
      'tools'
    ]);
    // The body is stored intact: nothing is stripped, nothing is executed.
    expect(skill.body).toContain('python scripts/check_resume.py --strict');
    expect(skill.body).toContain('[guia de estilo](./references/style-guide.md)');
  });
});
