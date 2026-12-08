import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import {
  applicationPhase,
  applicationStage,
  BulletInputSchema,
  canBeSubmitted,
  DEFAULT_RESUME_SECTION_ORDER,
  ExperienceBulletInputSchema,
  CreateApplicationInputSchema,
  formatPeriod,
  matchTier,
  MAX_JOB_TEXT_LENGTH,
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
    profile: { summary: ' Resumo ' },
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
          { requirement: 'Node.js', priority: 'required', status: 'partial', evidenceIds: ['a'] }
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
