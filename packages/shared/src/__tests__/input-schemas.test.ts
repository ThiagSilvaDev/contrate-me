import { describe, expect, it } from 'vitest';
import type { ZodTypeAny } from 'zod';
import {
  AddEvidenceAnswerInputSchema,
  ChatManualEditInputSchema,
  CreateInviteInputSchema,
  EmailSchema,
  ExperienceInputSchema,
  InstructionSkillIdsSchema,
  LanguageInputSchema,
  MAX_BULLET_CONTENT_LENGTH,
  MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
  MAX_PROFILE_SUMMARY_LENGTH,
  MAX_SKILL_LENGTH,
  ProfileBackupSchema,
  ProfileInputSchema,
  SkillCategoryInputSchema,
  SkillCategorySchema,
  UpdateAdminSettingsInputSchema,
  UpdateInviteInputSchema,
  UpdateSettingsInputSchema,
  UsageQuerySchema,
  UserLimitSchema
} from '../index.js';

/** The messages a person would read, or an empty list when the input is valid. */
const messages = (schema: ZodTypeAny, input: unknown): string[] =>
  schema.safeParse(input).error?.issues.map(({ message }) => message) ?? [];
const accepts = (schema: ZodTypeAny, input: unknown) => schema.safeParse(input).success;

describe('invites and limits', () => {
  it('stores an email in one spelling, so that nobody is invited twice', () => {
    expect(EmailSchema.parse('  Ana@Exemplo.COM ')).toBe('ana@exemplo.com');
    expect(messages(EmailSchema, 'ana@')).toEqual(['Informe um e-mail válido.']);
    expect(messages(EmailSchema, `${'a'.repeat(250)}@exemplo.com`)).toContain(
      'Informe um e-mail válido.'
    );
  });

  it('invites a member unless told otherwise', () => {
    expect(CreateInviteInputSchema.parse({ email: 'ana@exemplo.com' })).toEqual({
      email: 'ana@exemplo.com',
      role: 'member'
    });
    expect(accepts(CreateInviteInputSchema, { email: 'ana@exemplo.com', role: 'owner' })).toBe(
      false
    );
  });

  it('takes an own limit only as a positive amount within reach', () => {
    expect(accepts(UserLimitSchema, { kind: 'custom', usd: 0.5 })).toBe(true);
    for (const usd of [0, -1, 10_001, undefined]) {
      expect(accepts(UserLimitSchema, { kind: 'custom', usd }), String(usd)).toBe(false);
    }
    expect(accepts(UserLimitSchema, { kind: 'none' })).toBe(true);
    expect(accepts(UserLimitSchema, { kind: 'free' })).toBe(false);
  });

  it('refuses a change that changes nothing', () => {
    expect(messages(UpdateInviteInputSchema, {})).toEqual(['Nada para alterar.']);
    expect(accepts(UpdateInviteInputSchema, { role: 'admin' })).toBe(true);
    expect(accepts(UpdateInviteInputSchema, { limit: { kind: 'default' } })).toBe(true);
  });

  it('takes null as "no budget", and never zero', () => {
    expect(accepts(UpdateAdminSettingsInputSchema, { monthlyBudgetUsd: null })).toBe(true);
    expect(accepts(UpdateAdminSettingsInputSchema, { monthlyBudgetUsd: 0 })).toBe(false);
    expect(accepts(UpdateAdminSettingsInputSchema, { defaultUserLimitUsd: 0 })).toBe(false);
  });
});

describe('Master Profile inputs', () => {
  it('trims texts and says which required field is missing', () => {
    expect(ProfileInputSchema.parse({ fullName: ' Ana ' })).toMatchObject({
      fullName: 'Ana',
      headline: '',
      summary: ''
    });
    expect(messages(ProfileInputSchema, { fullName: '   ' })).toEqual([
      'Nome completo é obrigatório'
    ]);
    expect(messages(ExperienceInputSchema, { company: '', role: '', startDate: '' })).toEqual([
      'Empresa é obrigatória',
      'Cargo é obrigatório',
      'Data de início é obrigatória'
    ]);
    expect(messages(LanguageInputSchema, { name: '', proficiency: '' })).toEqual([
      'Idioma é obrigatório',
      'Nível é obrigatório'
    ]);
  });

  it('limits the length of the long texts', () => {
    const profile = (summary: string) => ({ fullName: 'Ana', summary });
    expect(accepts(ProfileInputSchema, profile('x'.repeat(MAX_PROFILE_SUMMARY_LENGTH)))).toBe(true);
    expect(accepts(ProfileInputSchema, profile('x'.repeat(MAX_PROFILE_SUMMARY_LENGTH + 1)))).toBe(
      false
    );
    const experience = (content: string) => ({
      company: 'Acme',
      role: 'Dev',
      startDate: '2020',
      bullets: [{ content }]
    });
    expect(accepts(ExperienceInputSchema, experience('x'.repeat(MAX_BULLET_CONTENT_LENGTH)))).toBe(
      true
    );
    expect(
      accepts(ExperienceInputSchema, experience('x'.repeat(MAX_BULLET_CONTENT_LENGTH + 1)))
    ).toBe(false);
    expect(accepts(ExperienceInputSchema, experience('  '))).toBe(false);
  });

  it('asks for a skill in a new category, but reads a stored one that lost them all', () => {
    expect(messages(SkillCategoryInputSchema, { name: 'Backend', skills: [] })).toEqual([
      'Adicione ao menos uma habilidade'
    ]);
    expect(
      accepts(SkillCategorySchema, { id: 'sk-1', profileId: 'p', name: 'Backend', skills: [] })
    ).toBe(true);
  });

  it('adds an answer to the profile within the limits of what it becomes', () => {
    const bullet = (text: string) => ({ target: 'bullet', recordId: 'exp-1', text });
    const skill = (text: string) => ({ target: 'skill', categoryId: 'sk-1', text });
    expect(accepts(AddEvidenceAnswerInputSchema, bullet('x'.repeat(MAX_SKILL_LENGTH + 1)))).toBe(
      true
    );
    expect(messages(AddEvidenceAnswerInputSchema, skill('x'.repeat(MAX_SKILL_LENGTH + 1)))).toEqual(
      [`A habilidade deve ter no máximo ${MAX_SKILL_LENGTH} caracteres.`]
    );
    expect(messages(AddEvidenceAnswerInputSchema, skill(' '))).toEqual(['Informe a habilidade']);
    expect(accepts(AddEvidenceAnswerInputSchema, { target: 'education', text: 'x' })).toBe(false);
  });
});

describe('profile backup', () => {
  const backup = {
    formatVersion: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    basics: { fullName: 'Ana' },
    experiences: [
      {
        company: 'Acme',
        role: 'Dev',
        startDate: '2020',
        bullets: [{ id: 'b-1', content: 'Fez.', sortOrder: 0 }]
      }
    ],
    educations: [],
    projects: [],
    skillCategories: [{ name: 'Vazia', skills: [] }],
    certifications: [],
    languages: []
  };

  it('carries no database id, so restoring always creates new records', () => {
    const { experiences } = ProfileBackupSchema.parse(backup);
    expect(experiences[0]!.bullets).toEqual([{ content: 'Fez.', sortOrder: 0 }]);
  });

  it('is refused when it comes from another version or misses a section', () => {
    expect(accepts(ProfileBackupSchema, { ...backup, formatVersion: 2 })).toBe(false);
    expect(accepts(ProfileBackupSchema, { ...backup, languages: undefined })).toBe(false);
  });
});

describe('settings and usage', () => {
  it('aims for one page, two pages or no length at all', () => {
    for (const targetPages of [1, 2, null]) {
      expect(accepts(UpdateSettingsInputSchema, { targetPages })).toBe(true);
    }
    expect(accepts(UpdateSettingsInputSchema, { targetPages: 3 })).toBe(false);
  });

  it('only records the welcome and the first steps as seen, with no date from outside', () => {
    for (const field of ['welcomeSeen', 'firstStepsDismissed']) {
      expect(accepts(UpdateSettingsInputSchema, { [field]: true })).toBe(true);
      expect(accepts(UpdateSettingsInputSchema, { [field]: false })).toBe(false);
      expect(accepts(UpdateSettingsInputSchema, { [field]: '2026-01-01T00:00:00Z' })).toBe(false);
    }
    expect(UpdateSettingsInputSchema.parse({ welcomeSeenAt: null })).toEqual({});
  });

  it('reads a period of one day, and one with times in different zones', () => {
    expect(UsageQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01' }).groupBy).toBe('model');
    expect(
      accepts(UsageQuerySchema, {
        from: '2026-12-01T22:00:00-03:00',
        to: '2026-12-02T02:00:00Z'
      })
    ).toBe(true);
    expect(
      messages(UsageQuerySchema, {
        from: '2026-12-01T23:30:00-03:00',
        to: '2026-12-02T02:00:00Z'
      })
    ).toEqual(['A data inicial deve ser anterior ou igual à data final.']);
  });
});

describe('chat and skills', () => {
  it('limits the skills of one application', () => {
    const ids = Array.from({ length: MAX_INSTRUCTION_SKILLS_PER_APPLICATION }, (_, i) => `s${i}`);
    expect(accepts(InstructionSkillIdsSchema, ids)).toBe(true);
    expect(messages(InstructionSkillIdsSchema, [...ids, 'extra'])).toEqual([
      `Escolha no máximo ${MAX_INSTRUCTION_SKILLS_PER_APPLICATION} skills por candidatura.`
    ]);
  });

  it('limits the text typed over a passage of the résumé', () => {
    expect(accepts(ChatManualEditInputSchema, { itemId: 'b-1', text: 'x'.repeat(3000) })).toBe(
      true
    );
    expect(accepts(ChatManualEditInputSchema, { itemId: 'b-1', text: 'x'.repeat(3001) })).toBe(
      false
    );
  });
});
