import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';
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
} from '@contrate-me/shared';
import { DB_MIGRATIONS, getSchemaVersion, hasColumn, runMigrations } from '../db/migrations.js';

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
    const text = (original: string, extra: Partial<TailoringPlan['summary']> = {}) => ({
      original,
      proposed: original,
      finalText: original,
      included: true,
      decision: 'approved' as const,
      reason: '',
      ...extra
    });
    const plan = {
      summary: text('um dois três'),
      experiences: [
        {
          id: 'exp-1',
          included: true,
          bullets: [
            { id: 'b-1', ...text('quatro cinco', { finalText: 'quatro cinco seis' }) },
            { id: 'b-2', ...text('fora', { included: false }) }
          ]
        },
        { id: 'exp-2', included: false, bullets: [{ id: 'b-3', ...text('oculto também') }] }
      ],
      projects: [{ id: 'proj-1', included: true, bullets: [{ id: 'pb-1', ...text('sete') }] }]
    } as unknown as TailoringPlan;
    expect(planContentSize(plan)).toEqual({ words: 7, bullets: 2 });
  });
});

describe('plan profile drift', () => {
  const text = (original: string) => ({
    original,
    proposed: original,
    finalText: original,
    included: true,
    decision: 'approved' as const,
    reason: ''
  });
  const plan = {
    summary: text('Resumo'),
    experiences: [
      {
        id: 'exp-1',
        included: true,
        bullets: [
          { id: 'b-1', ...text('Criou APIs.') },
          { id: 'b-2', ...text('Bullet apagado.') }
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

describe('SQLite versioned migrations', () => {
  const latestVersion = DB_MIGRATIONS[DB_MIGRATIONS.length - 1]!.version;

  it('runs all migrations on a fresh database, stamps user_version, and is idempotent', () => {
    const sqlite = new Database(':memory:');
    try {
      expect(getSchemaVersion(sqlite)).toBe(0);

      runMigrations(sqlite);
      expect(getSchemaVersion(sqlite)).toBe(latestVersion);
      expect(hasColumn(sqlite, 'projects', 'is_current')).toBe(true);
      expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(true);

      sqlite
        .prepare(
          "INSERT INTO profiles (id, full_name, updated_at) VALUES ('p1', 'Ana', '2026-01-01')"
        )
        .run();

      // Re-running migrations should be a no-op and keep existing data intact
      runMigrations(sqlite);
      expect(getSchemaVersion(sqlite)).toBe(latestVersion);
      const row = sqlite.prepare("SELECT full_name FROM profiles WHERE id = 'p1'").get() as {
        full_name: string;
      };
      expect(row.full_name).toBe('Ana');
    } finally {
      sqlite.close();
    }
  });

  it('migrates a legacy user_version=0 database missing projects.is_current and applications.condensation_changes_json', () => {
    const sqlite = new Database(':memory:');
    try {
      sqlite.exec(`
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
        CREATE TABLE latex_templates (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          content TEXT NOT NULL,
          is_default INTEGER NOT NULL DEFAULT 0,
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
        CREATE TABLE applications (
          id TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          template_id TEXT NOT NULL REFERENCES latex_templates(id),
          job_url TEXT,
          job_title TEXT NOT NULL DEFAULT 'Nova Vaga',
          company_name TEXT NOT NULL DEFAULT '',
          raw_job_text TEXT NOT NULL,
          job_analysis_json TEXT,
          tailoring_plan_json TEXT,
          tailored_data_json TEXT,
          rendered_tex TEXT,
          pdf_path TEXT,
          page_count INTEGER,
          page_fit_iterations INTEGER,
          density_preset TEXT NOT NULL DEFAULT 'normal',
          model_used TEXT NOT NULL DEFAULT 'deepseek-chat',
          status TEXT NOT NULL DEFAULT 'draft',
          last_compile_log TEXT,
          last_overflow_text TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO profiles (id, full_name, updated_at) VALUES ('p1', 'Marina', '2025-01-01');
        INSERT INTO latex_templates (id, slug, name, content, updated_at)
          VALUES ('t1', 'default', 'Default', 'tex', '2025-01-01');
        INSERT INTO projects (id, profile_id, name, start_date, end_date)
          VALUES ('proj-1', 'p1', 'Legado', '2023', '2024');
        INSERT INTO applications (id, profile_id, template_id, raw_job_text, created_at, updated_at)
          VALUES ('app-1', 'p1', 't1', 'Descrição da vaga', '2025-01-01', '2025-01-01');
      `);

      expect(getSchemaVersion(sqlite)).toBe(0);
      expect(hasColumn(sqlite, 'projects', 'is_current')).toBe(false);
      expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(false);

      runMigrations(sqlite);

      expect(getSchemaVersion(sqlite)).toBe(latestVersion);
      expect(hasColumn(sqlite, 'projects', 'is_current')).toBe(true);
      expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(true);

      const proj = sqlite
        .prepare("SELECT name, is_current FROM projects WHERE id = 'proj-1'")
        .get() as { name: string; is_current: number };
      expect(proj).toEqual({ name: 'Legado', is_current: 0 });

      const app = sqlite
        .prepare("SELECT id, condensation_changes_json FROM applications WHERE id = 'app-1'")
        .get() as { id: string; condensation_changes_json: string | null };
      expect(app).toEqual({ id: 'app-1', condensation_changes_json: null });
      expect(hasColumn(sqlite, 'applications', 'template_id')).toBe(false);
      expect(hasColumn(sqlite, 'applications', 'rendered_tex')).toBe(false);
      expect(
        sqlite
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'latex_templates'"
          )
          .get()
      ).toBeUndefined();
    } finally {
      sqlite.close();
    }
  });

  it('stamps user_version cleanly when upgrading a pre-versioning database that already has all columns', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      // Simulate a pre-existing DB created before PRAGMA user_version tracking was introduced
      sqlite.pragma('user_version = 0');
      expect(getSchemaVersion(sqlite)).toBe(0);

      runMigrations(sqlite);
      expect(getSchemaVersion(sqlite)).toBe(latestVersion);
    } finally {
      sqlite.close();
    }
  });

  it('applies only pending migrations when starting from an intermediate version', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      sqlite.exec('ALTER TABLE applications DROP COLUMN condensation_changes_json');
      sqlite.pragma('user_version = 2');

      expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(false);

      runMigrations(sqlite);

      expect(getSchemaVersion(sqlite)).toBe(latestVersion);
      expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(true);
    } finally {
      sqlite.close();
    }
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

describe('applications.match_score migration', () => {
  it('backfills the score from stored plans and leaves unscorable rows empty', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      sqlite.pragma('user_version = 4');
      sqlite
        .prepare("INSERT INTO profiles (id, full_name, updated_at) VALUES ('p', 'Ana', 'now')")
        .run();
      const insert = sqlite.prepare(
        `INSERT INTO applications (id, profile_id, raw_job_text, tailoring_plan_json, created_at, updated_at)
         VALUES (?, 'p', 'job', ?, 'now', 'now')`
      );
      insert.run('scored', JSON.stringify({ matchScore: 72 }));
      insert.run('no-requirements', JSON.stringify({ matchScore: 0, requirementAssessments: [] }));
      insert.run('broken', '{not json');
      insert.run('no-plan', null);

      runMigrations(sqlite);

      const scores = Object.fromEntries(
        (
          sqlite.prepare('SELECT id, match_score FROM applications').all() as Array<{
            id: string;
            match_score: number | null;
          }>
        ).map((row) => [row.id, row.match_score])
      );
      expect(scores).toEqual({
        scored: 72,
        'no-requirements': null,
        broken: null,
        'no-plan': null
      });
    } finally {
      sqlite.close();
    }
  });
});

describe('migrate_deepseek_models migration', () => {
  it('maps discontinued model IDs to Flash with a thinking level and is idempotent', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      sqlite.exec('ALTER TABLE applications DROP COLUMN reasoning_used');
      sqlite.pragma('user_version = 14');
      sqlite
        .prepare("INSERT INTO profiles (id, full_name, updated_at) VALUES ('p', 'Ana', 'now')")
        .run();
      const insert = sqlite.prepare(
        `INSERT INTO applications (id, profile_id, raw_job_text, model_used, created_at, updated_at)
         VALUES (?, 'p', 'job', ?, 'now', 'now')`
      );
      insert.run('chat', 'deepseek-chat');
      insert.run('reasoner', 'deepseek-reasoner');
      sqlite
        .prepare(
          "INSERT INTO app_settings (key, value, updated_at) VALUES ('defaultModel', 'deepseek-reasoner', 'now')"
        )
        .run();

      runMigrations(sqlite);
      const read = () => ({
        applications: sqlite
          .prepare('SELECT id, model_used, reasoning_used FROM applications ORDER BY id')
          .all(),
        settings: sqlite.prepare('SELECT key, value FROM app_settings ORDER BY key').all()
      });
      const migrated = read();
      expect(migrated.applications).toEqual([
        { id: 'chat', model_used: 'deepseek-flash', reasoning_used: 'off' },
        { id: 'reasoner', model_used: 'deepseek-flash', reasoning_used: 'high' }
      ]);
      // Migration 19 then moves the saved default, but not the applications, to `auto`.
      expect(migrated.settings).toEqual([
        { key: 'defaultModel', value: 'auto' },
        { key: 'defaultReasoning', value: 'off' }
      ]);

      sqlite.pragma('user_version = 14');
      runMigrations(sqlite);
      expect(read()).toEqual(migrated);
    } finally {
      sqlite.close();
    }
  });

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

describe('add_chat_message_request migration', () => {
  it('keeps the messages stored before it', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      sqlite.exec(`
        ALTER TABLE application_messages DROP COLUMN request_json;
        INSERT INTO profiles (id, full_name, updated_at) VALUES ('p', 'Ana', 'now');
        INSERT INTO applications (id, profile_id, raw_job_text, created_at, updated_at)
          VALUES ('a', 'p', 'job', 'now', 'now');
        INSERT INTO application_messages (id, application_id, seq, role, text, created_at)
          VALUES ('m', 'a', 1, 'user', 'oi', 'now');
      `);
      sqlite.pragma('user_version = 19');
      runMigrations(sqlite);
      expect(sqlite.prepare('SELECT text, request_json FROM application_messages').all()).toEqual([
        { text: 'oi', request_json: null }
      ]);
    } finally {
      sqlite.close();
    }
  });
});

describe('rename_stored_json_fields migration', () => {
  it('renames stored profile/requirement keys, keeps export hashes valid, and is idempotent', () => {
    const sqlite = new Database(':memory:');
    try {
      runMigrations(sqlite);
      sqlite.pragma('user_version = 13');
      sqlite
        .prepare("INSERT INTO profiles (id, full_name, updated_at) VALUES ('p', 'Ana', 'now')")
        .run();
      const oldPlan = JSON.stringify({
        matchScore: 50,
        requirementAssessments: [
          { requirement: 'Docker', priority: 'required', status: 'missing', evidenceIds: [] }
        ],
        resumeEdits: { profile: { headline: 'Dev' } }
      });
      const hash = (value: string) => createHash('sha256').update(value).digest('hex');
      const insert = sqlite.prepare(
        `INSERT INTO applications (id, profile_id, raw_job_text, fit_assessment_json, tailoring_plan_json,
           tailored_data_json, pdf_plan_hash, docx_plan_hash, created_at, updated_at)
         VALUES (?, 'p', 'job', ?, ?, ?, ?, ?, 'now', 'now')`
      );
      insert.run(
        'legacy',
        JSON.stringify({ requirements: [{ id: 'requirement-1', requirement: 'Docker' }] }),
        oldPlan,
        JSON.stringify({ profile: { fullName: 'Ana' } }),
        hash(oldPlan),
        'stale-hash'
      );
      insert.run('broken', '{not json', null, null, null, null);

      runMigrations(sqlite);
      const read = () =>
        sqlite.prepare('SELECT * FROM applications ORDER BY id').all() as Array<
          Record<string, string | null>
        >;
      const [broken, legacy] = read();
      expect(broken.fit_assessment_json).toBe('{not json');
      expect(JSON.parse(legacy.fit_assessment_json!).requirements).toEqual([
        { id: 'requirement-1', text: 'Docker' }
      ]);
      const plan = JSON.parse(legacy.tailoring_plan_json!);
      expect(plan.requirementAssessments[0]).toMatchObject({ text: 'Docker' });
      expect(plan.requirementAssessments[0]).not.toHaveProperty('requirement');
      expect(plan.resumeEdits).toEqual({ basics: { headline: 'Dev' } });
      expect(JSON.parse(legacy.tailored_data_json!)).toEqual({ basics: { fullName: 'Ana' } });
      expect(legacy.pdf_plan_hash).toBe(hash(legacy.tailoring_plan_json!));
      expect(legacy.docx_plan_hash).toBe('stale-hash');

      const migrated = read();
      sqlite.pragma('user_version = 13');
      runMigrations(sqlite);
      expect(read()).toEqual(migrated);
    } finally {
      sqlite.close();
    }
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
