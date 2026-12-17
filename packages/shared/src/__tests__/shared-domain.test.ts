import { describe, expect, it } from 'vitest';
import {
  AiModelSchema,
  applicationPhase,
  applicationStage,
  BulletInputSchema,
  canBeSubmitted,
  DEFAULT_RESUME_SECTION_ORDER,
  ExperienceBulletInputSchema,
  CreateApplicationInputSchema,
  formatPeriod,
  ImportInstructionSkillInputSchema,
  InstructionSkillSchema,
  matchTier,
  MAX_INSTRUCTION_SKILL_CONTENT_LENGTH,
  MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH,
  MAX_INSTRUCTION_SKILL_NAME_LENGTH,
  MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
  MAX_JOB_TEXT_LENGTH,
  MAX_SAVED_INSTRUCTION_SKILLS,
  parseInstructionSkillMarkdown,
  UpdateInstructionSkillInputSchema,
  planMatchScore,
  MIN_JOB_TEXT_LENGTH,
  normalizeLookupKey,
  normalizeSearchText,
  normalizeSectionOrder,
  planContentSize,
  planProfileDrift,
  resumeWordBudget,
  type FullProfile,
  type TailoringPlan,
  prettyUrlLabel,
  ProjectBulletInputSchema,
  resolveProposalText,
  RESUME_SECTION_LABELS,
  RESUME_SECTION_PRESETS,
  type ResumeSectionKey
} from '../index.js';

/** An approved plan text whose proposed and final wording equal the original. */
const planText = (value: string, included = true) => ({
  included,
  original: value,
  proposed: value,
  finalText: value,
  decision: 'approved' as const,
  reason: ''
});

describe('application stage', () => {
  const none = {
    submittedAt: null,
    respondedAt: null,
    interviewAt: null,
    offerAt: null,
    outcome: null,
    outcomeAt: null
  };
  const at = '2026-01-01T00:00:00.000Z';

  it('reads generation status before sending and tracking milestones after', () => {
    expect(applicationStage({ status: 'reviewing', tracking: none })).toBe('reviewing');
    expect(applicationStage({ status: 'failed', tracking: none })).toBe('failed');
    expect(applicationStage({ status: 'generated', tracking: none })).toBe('ready');
    const sent = { ...none, submittedAt: at };
    expect(applicationStage({ status: 'generated', tracking: sent })).toBe('submitted');
    const interview = { ...sent, respondedAt: at, interviewAt: at };
    expect(applicationStage({ status: 'generated', tracking: interview })).toBe('interview');
    expect(applicationStage({ status: 'generated', tracking: { ...interview, offerAt: at } })).toBe(
      'offer'
    );
  });

  it('lets an outcome win over milestones and closes the application', () => {
    const tracking = { ...none, submittedAt: at, interviewAt: at, outcome: 'rejected' as const };
    expect(applicationStage({ status: 'generated', tracking })).toBe('rejected');
    expect(applicationPhase({ status: 'generated', tracking })).toBe('closed');
    expect(applicationPhase({ status: 'generated', tracking: { ...none, submittedAt: at } })).toBe(
      'tracking'
    );
    expect(applicationPhase({ status: 'draft', tracking: none })).toBe('preparation');
  });

  it('allows sending only when a résumé exists', () => {
    expect(canBeSubmitted({ status: 'generated', hasPdf: false })).toBe(true);
    expect(canBeSubmitted({ status: 'reviewing', hasPdf: false })).toBe(false);
    expect(canBeSubmitted({ status: 'failed', hasPdf: false, hasDocx: true })).toBe(true);
  });
});

describe('@contrate-me/shared domain utilities', () => {
  it('exposes consistent domain constants', () => {
    expect(MIN_JOB_TEXT_LENGTH).toBe(40);
  });

  it('normalizes search text (accent-insensitive) and lookup keys (accent-preserving NFC)', () => {
    expect(normalizeSearchText('  Formação   Acadêmica\t\nSão Paulo  ')).toBe(
      'formacao academica sao paulo'
    );
    expect(normalizeSearchText('Experiência Profissional')).toBe('experiencia profissional');

    const decomposed = 'Sa\u0303o   Paulo'.normalize('NFD');
    expect(normalizeLookupKey(`  ${decomposed}  `)).toBe('são paulo');
    expect(normalizeLookupKey('Node.js   &   TypeScript')).toBe('node.js & typescript');
  });

  it('formats URL labels and date periods with default and custom options', () => {
    expect(prettyUrlLabel('  https://www.linkedin.com/in/marina/  ')).toBe(
      'linkedin.com/in/marina'
    );
    expect(prettyUrlLabel('HTTP://github.com/user/repo///')).toBe('github.com/user/repo');
    expect(prettyUrlLabel('marina.dev')).toBe('marina.dev');

    expect(formatPeriod('Jan 2022', 'Dez 2024')).toBe('Jan 2022 – Dez 2024');
    expect(formatPeriod('Jan 2022', 'Dez 2024', { isCurrent: true })).toBe('Jan 2022 – Atual');
    expect(formatPeriod('2024', '', { isCurrent: true, separator: ' -- ' })).toBe('2024 -- Atual');
    expect(
      formatPeriod('2023', '', { isCurrent: true, currentLabel: 'Presente', separator: ' - ' })
    ).toBe('2023 - Presente');
    expect(formatPeriod('2024', '')).toBe('2024');
    expect(formatPeriod('', '2025')).toBe('2025');
    expect(formatPeriod('', '')).toBe('');
  });

  it('provides resume section labels, presets, and normalization', () => {
    expect(Object.keys(RESUME_SECTION_LABELS)).toEqual(DEFAULT_RESUME_SECTION_ORDER);
    expect(RESUME_SECTION_PRESETS.professional).toEqual(DEFAULT_RESUME_SECTION_ORDER);
    expect(RESUME_SECTION_PRESETS.student[1]).toBe('educations');

    expect(normalizeSectionOrder()).toEqual(DEFAULT_RESUME_SECTION_ORDER);
    expect(normalizeSectionOrder([])).toEqual(DEFAULT_RESUME_SECTION_ORDER);
    expect(
      normalizeSectionOrder(['projects', 'educations', 'projects', 'unknown' as ResumeSectionKey])
    ).toEqual(['projects', 'educations', 'summary', 'experiences', 'skills', 'certifications']);
  });

  it('resolves proposal text according to decision and fallbacks', () => {
    expect(
      resolveProposalText({
        original: ' Texto original ',
        proposed: 'Texto proposto',
        finalText: 'Texto editado',
        decision: 'original'
      })
    ).toBe('Texto original');

    expect(
      resolveProposalText({
        original: 'Original',
        proposed: 'Proposto',
        finalText: ' Editado ',
        decision: 'edited'
      })
    ).toBe('Editado');

    expect(
      resolveProposalText({
        original: 'Original',
        proposed: ' Proposto ',
        finalText: '   ',
        decision: 'approved'
      })
    ).toBe('Proposto');

    expect(
      resolveProposalText({
        original: 'Original',
        proposed: '',
        finalText: '',
        decision: 'approved'
      })
    ).toBe('Original');
  });

  it('reuses shared BulletInputSchema for experiences and projects', () => {
    expect(ExperienceBulletInputSchema).toBe(BulletInputSchema);
    expect(ProjectBulletInputSchema).toBe(BulletInputSchema);
    expect(BulletInputSchema.parse({ content: '  Reduziu latência em 40%.  ' })).toEqual({
      content: 'Reduziu latência em 40%.',
      sortOrder: 0
    });
  });
});

describe('resume size estimate', () => {
  it('grows the word budget per page and for the compact density', () => {
    expect(resumeWordBudget(1)).toBe(240);
    expect(resumeWordBudget(2)).toBe(660);
    expect(resumeWordBudget(1, 'compact')).toBe(276);
  });

  it('counts only the summary and bullets the plan prints, in their final wording', () => {
    const plan = {
      summary: planText('um dois três'),
      experiences: [
        {
          id: 'exp-1',
          included: true,
          bullets: [
            { id: 'b-1', ...planText('quatro cinco'), finalText: 'quatro cinco seis' },
            { id: 'b-2', ...planText('fora', false) }
          ]
        },
        { id: 'exp-2', included: false, bullets: [{ id: 'b-3', ...planText('oculto também') }] }
      ],
      projects: [{ id: 'proj-1', included: true, bullets: [{ id: 'pb-1', ...planText('sete') }] }]
    } as unknown as TailoringPlan;
    expect(planContentSize(plan)).toEqual({ words: 7, bullets: 2 });
  });
});

describe('plan profile drift', () => {
  const plan = {
    summary: planText('Resumo'),
    experiences: [
      {
        id: 'exp-1',
        included: true,
        bullets: [
          { id: 'b-1', ...planText('Criou APIs.') },
          { id: 'b-2', ...planText('Bullet apagado.') }
        ]
      },
      { id: 'exp-gone', included: true, bullets: [] }
    ],
    projects: [],
    skillCategories: [{ id: 'sk-1', originalSkills: ['Node.js', 'Docker'] }]
  } as unknown as TailoringPlan;
  const bullet = (id: string, content: string) => ({
    id,
    experienceId: 'exp-1',
    content,
    sortOrder: 0
  });
  const profile = {
    basics: { summary: ' Resumo ' },
    experiences: [
      { id: 'exp-1', bullets: [bullet('b-1', 'Criou APIs REST.'), bullet('b-3', 'Novo bullet.')] },
      { id: 'exp-new', bullets: [] }
    ],
    projects: [],
    skillCategories: [
      { id: 'sk-1', skills: ['docker', 'Node.js'] },
      { id: 'sk-empty', skills: [] }
    ]
  } as unknown as FullProfile;

  it('counts changed texts, added items and removed items since the proposal', () => {
    expect(planProfileDrift(plan, profile)).toEqual({ changed: 1, added: 2, removed: 2 });
  });

  it('reports no drift for the profile the plan was built from', () => {
    expect(
      planProfileDrift(plan, {
        ...profile,
        experiences: [
          {
            id: 'exp-1',
            bullets: [bullet('b-1', 'Criou APIs.'), bullet('b-2', 'Bullet apagado.')]
          },
          { id: 'exp-gone', bullets: [] }
        ]
      } as unknown as FullProfile)
    ).toEqual({ changed: 0, added: 0, removed: 0 });
  });
});

describe('match score helpers', () => {
  it('maps scores to tiers at the 80 / 60 boundaries', () => {
    expect([100, 80, 79, 60, 59, 0].map(matchTier)).toEqual([
      'high',
      'high',
      'good',
      'good',
      'partial',
      'partial'
    ]);
  });

  it('hides the score only when the job had no assessable requirements', () => {
    expect(planMatchScore({ matchScore: 70, requirementAssessments: [] })).toBeNull();
    expect(planMatchScore(null)).toBeNull();
    expect(planMatchScore({ matchScore: 70 })).toBe(70);
    expect(
      planMatchScore({
        matchScore: 55,
        requirementAssessments: [
          { text: 'Node.js', priority: 'required', status: 'partial', evidenceIds: ['a'] }
        ]
      })
    ).toBe(55);
  });

  it('rejects pasted job text above the shared limit', () => {
    const tooLong = 'x'.repeat(MAX_JOB_TEXT_LENGTH + 1);
    expect(CreateApplicationInputSchema.safeParse({ rawJobText: tooLong }).success).toBe(false);
    expect(
      CreateApplicationInputSchema.safeParse({ rawJobText: 'x'.repeat(MAX_JOB_TEXT_LENGTH) })
        .success
    ).toBe(true);
  });
});

describe('discontinued model IDs', () => {
  it('coerces discontinued model IDs in request bodies', () => {
    expect(
      CreateApplicationInputSchema.parse({ rawJobText: 'Vaga', model: 'deepseek-reasoner' })
    ).toMatchObject({
      model: 'deepseek-flash',
      reasoning: 'high'
    });
    expect(
      CreateApplicationInputSchema.parse({
        rawJobText: 'Vaga',
        model: 'deepseek-chat',
        reasoning: 'low'
      })
    ).toMatchObject({
      model: 'deepseek-flash',
      reasoning: 'low'
    });
    expect(AiModelSchema.parse('deepseek-chat')).toBe('deepseek-flash');
    expect(AiModelSchema.safeParse('gpt-4').success).toBe(false);
  });
});

describe('SKILL.md parser', () => {
  const parsed = (content: string, fileName?: string) => {
    const result = parseInstructionSkillMarkdown(content, fileName);
    if (!result.ok) throw new Error(`expected success, got: ${result.error}`);
    return result.skill;
  };
  const failure = (content: string, fileName?: string) => {
    const result = parseInstructionSkillMarkdown(content, fileName);
    if (result.ok) throw new Error('expected an error');
    return result.error;
  };
  const warningCodes = (content: string) => parsed(content, 'x.md').warnings.map((w) => w.code);

  it('exposes the skill limits from the plan', () => {
    expect(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH).toBe(10_000);
    expect(MAX_INSTRUCTION_SKILL_NAME_LENGTH).toBe(80);
    expect(MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH).toBe(300);
    expect(MAX_SAVED_INSTRUCTION_SKILLS).toBe(30);
    expect(MAX_INSTRUCTION_SKILLS_PER_APPLICATION).toBe(3);
  });

  it('reads name and description from valid frontmatter and keeps the body as is', () => {
    const body = '# Escrita\n\nUse verbos de ação.\n\n- Seja direto.';
    const skill = parsed(
      `---\nname: resume-writer\ndescription: "Tom direto: foco em métricas"\n---\n\n${body}\n`,
      'SKILL.md'
    );
    expect(skill).toEqual({
      name: 'resume-writer',
      description: 'Tom direto: foco em métricas',
      body,
      warnings: []
    });
  });

  it('handles CRLF, BOM, single quotes and folded multi-line descriptions', () => {
    const skill = parsed(
      "\uFEFF---\r\nname: 'it''s mine'\r\ndescription: >-\r\n  Linha um\r\n  linha dois\r\n---\r\nCorpo\r\n"
    );
    expect(skill.name).toBe("it's mine");
    expect(skill.description).toBe('Linha um linha dois');
    expect(skill.body).toBe('Corpo');
  });

  it('derives the name from the file name, then the first heading, without frontmatter', () => {
    expect(parsed('# Título\nTexto', 'pasta/Tom Formal.md').name).toBe('Tom Formal');
    expect(parsed('```bash\n# comentário\n```\n# Título real\nTexto', 'SKILL.md').name).toBe(
      'Título real'
    );
    expect(parsed('---\ndescription: só descrição\n---\n# Do título\nTexto').name).toBe(
      'Do título'
    );
    expect(failure('Só texto, sem título')).toMatch(/Informe um nome/);
  });

  it('rejects unclosed frontmatter, empty body and content above the limit', () => {
    expect(failure('---\nname: x\nTexto sem fechar')).toMatch(/não tem a linha "---"/);
    expect(failure('---\nname: x\n---\n   \n')).toMatch(/está vazia/);
    expect(failure('')).toMatch(/está vazia/);
    const atLimit = `# T\n${'x'.repeat(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH - 4)}`;
    expect(parseInstructionSkillMarkdown(atLimit).ok).toBe(true);
    expect(failure(`${atLimit}x`)).toBe('A skill tem 10.001 caracteres. O limite é 10.000.');
  });

  it('truncates long names and descriptions with a warning instead of rejecting the file', () => {
    const skill = parsed(
      `---\nname: ${'n'.repeat(90)}\ndescription: ${'d'.repeat(400)}\n---\nTexto`
    );
    expect(skill.name).toHaveLength(MAX_INSTRUCTION_SKILL_NAME_LENGTH);
    expect(skill.description).toHaveLength(MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH);
    expect(skill.warnings.map((w) => w.code)).toEqual(['name-truncated', 'description-truncated']);
  });

  it('warns about tools, relative links, bundled folders and executable code blocks', () => {
    expect(warningCodes('---\nname: a\nallowed-tools: Bash, Read\n---\nTexto')).toEqual(['tools']);
    expect(warningCodes('---\nname: a\ntools:\n  - Bash\n---\nTexto')).toEqual(['tools']);
    expect(warningCodes('Veja [o guia](./guide.md).')).toEqual(['relative-links']);
    expect(warningCodes('Rode o arquivo em scripts/fill.py.')).toEqual(['bundled-files']);
    expect(warningCodes('Leia references/estilo e assets/logo.')).toEqual(['bundled-files']);
    expect(warningCodes('```bash\nls\n```')).toEqual(['code-blocks']);
    expect(warningCodes('~~~python\nprint(1)\n~~~')).toEqual(['code-blocks']);
    expect(warningCodes('```sh\nls\n```')).toEqual(['code-blocks']);
    expect(
      warningCodes(
        'Veja [docs](https://x.com/assets/a) e [seção](#topo).\n```js\nx()\n```\n```shell-session\n```'
      )
    ).toEqual([]);
    const warning = parsed('---\nname: a\ntools: Bash\n---\n[a](scripts/run.sh)').warnings;
    expect(warning.map((w) => w.code)).toEqual(['tools', 'relative-links', 'bundled-files']);
    expect(warning[0]!.message).toMatch(/não executa ferramentas/);
  });
});

describe('instruction skill schemas', () => {
  it('validates import and update inputs with pt-BR errors', () => {
    expect(ImportInstructionSkillInputSchema.safeParse({ content: '# A\nB' }).success).toBe(true);
    expect(
      ImportInstructionSkillInputSchema.safeParse({ fileName: ' SKILL.md ', content: '# A\nB' })
        .data?.fileName
    ).toBe('SKILL.md');
    const tooLong = ImportInstructionSkillInputSchema.safeParse({
      content: 'x'.repeat(MAX_INSTRUCTION_SKILL_CONTENT_LENGTH + 1)
    });
    expect(tooLong.error?.issues[0]?.message).toBe('A skill passa do limite de 10.000 caracteres.');
    expect(
      ImportInstructionSkillInputSchema.safeParse({ content: '' }).error?.issues[0]?.message
    ).toMatch(/Envie um arquivo/);

    expect(UpdateInstructionSkillInputSchema.safeParse({ enabled: false }).success).toBe(true);
    expect(UpdateInstructionSkillInputSchema.safeParse({ name: '  Novo  ' }).data).toEqual({
      name: 'Novo'
    });
    expect(UpdateInstructionSkillInputSchema.safeParse({}).error?.issues[0]?.message).toBe(
      'Nada para atualizar.'
    );
    expect(
      UpdateInstructionSkillInputSchema.safeParse({ name: '  ' }).error?.issues[0]?.message
    ).toBe('Informe um nome para a skill.');
  });

  it('accepts a stored skill with warnings', () => {
    const skill = {
      id: 'skill-1',
      name: 'resume-writer',
      description: '',
      body: 'Texto',
      enabled: true,
      warnings: [{ code: 'tools', message: 'aviso' }],
      createdAt: '2026-12-09T00:00:00.000Z',
      updatedAt: '2026-12-09T00:00:00.000Z'
    };
    expect(InstructionSkillSchema.parse(skill)).toEqual(skill);
    expect(
      InstructionSkillSchema.safeParse({ ...skill, warnings: [{ code: 'x', message: '' }] }).success
    ).toBe(false);
  });
});
