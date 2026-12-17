import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DB_MIGRATIONS,
  KEPT_MIGRATION_BACKUPS,
  getSchemaVersion,
  hasColumn,
  runMigrations
} from '../../db/migrations.js';

// Each test gets its own empty in-memory database.
let sqlite: Database.Database;
beforeEach(() => {
  sqlite = new Database(':memory:');
});
afterEach(() => {
  sqlite.close();
});

/** Stores the profile `p` that the applications in these tests belong to. */
const insertProfile = () =>
  sqlite
    .prepare("INSERT INTO profiles (id, full_name, updated_at) VALUES ('p', 'Ana', 'now')")
    .run();

describe('SQLite versioned migrations', () => {
  const latestVersion = DB_MIGRATIONS[DB_MIGRATIONS.length - 1]!.version;

  it('runs all migrations on a fresh database, stamps user_version, and is idempotent', () => {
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
  });

  it('migrates a legacy user_version=0 database missing projects.is_current and applications.condensation_changes_json', () => {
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
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'latex_templates'")
        .get()
    ).toBeUndefined();
  });

  it('stamps user_version cleanly when upgrading a pre-versioning database that already has all columns', () => {
    runMigrations(sqlite);
    // Simulate a pre-existing DB created before PRAGMA user_version tracking was introduced
    sqlite.pragma('user_version = 0');
    expect(getSchemaVersion(sqlite)).toBe(0);

    runMigrations(sqlite);
    expect(getSchemaVersion(sqlite)).toBe(latestVersion);
  });

  it('applies only pending migrations when starting from an intermediate version', () => {
    runMigrations(sqlite);
    sqlite.exec('ALTER TABLE applications DROP COLUMN condensation_changes_json');
    sqlite.pragma('user_version = 2');

    expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(false);

    runMigrations(sqlite);

    expect(getSchemaVersion(sqlite)).toBe(latestVersion);
    expect(hasColumn(sqlite, 'applications', 'condensation_changes_json')).toBe(true);
  });
});

describe('applications.match_score migration', () => {
  it('backfills the score from stored plans and leaves unscorable rows empty', () => {
    runMigrations(sqlite);
    sqlite.pragma('user_version = 4');
    insertProfile();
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
  });
});

describe('migrate_deepseek_models migration', () => {
  it('maps discontinued model IDs to Flash with a thinking level and is idempotent', () => {
    runMigrations(sqlite);
    sqlite.exec('ALTER TABLE applications DROP COLUMN reasoning_used');
    sqlite.pragma('user_version = 14');
    insertProfile();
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
  });
});

describe('add_chat_message_request migration', () => {
  it('keeps the messages stored before it', () => {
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
  });
});

describe('rename_stored_json_fields migration', () => {
  it('renames stored profile/requirement keys, keeps export hashes valid, and is idempotent', () => {
    runMigrations(sqlite);
    sqlite.pragma('user_version = 13');
    insertProfile();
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
  });
});

describe('add_lookup_indexes migration', () => {
  it('indexes the application list order and the profile child tables', () => {
    runMigrations(sqlite);
    const indexes = sqlite
      .prepare("SELECT tbl_name AS tableName, name FROM sqlite_master WHERE type = 'index'")
      .all() as Array<{ tableName: string; name: string }>;
    const names = new Set(indexes.map(({ name }) => name));
    for (const name of [
      'applications_updated_at',
      'experiences_profile_id',
      'experience_bullets_experience_id',
      'projects_profile_id',
      'project_bullets_project_id',
      'educations_profile_id',
      'skill_categories_profile_id',
      'certifications_profile_id',
      'languages_profile_id'
    ]) {
      expect(names.has(name), name).toBe(true);
    }
    const plan = sqlite
      .prepare('EXPLAIN QUERY PLAN SELECT * FROM project_bullets WHERE project_id = ?')
      .all('x') as Array<{ detail: string }>;
    expect(plan.map(({ detail }) => detail).join(' ')).toContain('project_bullets_project_id');
  });
});

describe('migration runner safety', () => {
  it('refuses a database migrated by a newer version of the app', () => {
    const latest = DB_MIGRATIONS.at(-1)!.version;
    sqlite.pragma(`user_version = ${latest + 1}`);
    expect(() => runMigrations(sqlite)).toThrow(/newer than the latest version/);
    expect(getSchemaVersion(sqlite)).toBe(latest + 1);
  });

  it('backs up a file database before applying pending migrations', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrate-me-migrate-'));
    const file = path.join(dir, 'app.db');
    try {
      const older = DB_MIGRATIONS.slice(0, -1);
      const fileDb = new Database(file);
      runMigrations(fileDb, older);
      fileDb
        .prepare("INSERT INTO profiles (id, full_name, updated_at) VALUES ('p', 'Ana', 'now')")
        .run();
      // Nothing pending: no backup.
      runMigrations(fileDb, older);
      expect(fs.readdirSync(dir).filter((name) => name.includes('.bak-'))).toEqual([]);

      runMigrations(fileDb);
      fileDb.close();
      const backups = fs.readdirSync(dir).filter((name) => name.includes('.bak-'));
      const fromVersion = older.at(-1)!.version;
      expect(backups).toEqual([
        expect.stringMatching(new RegExp(`^app\\.db\\.bak-v${fromVersion}-`))
      ]);

      const backup = new Database(path.join(dir, backups[0]!), { readonly: true });
      expect(getSchemaVersion(backup)).toBe(fromVersion);
      expect(backup.prepare('SELECT full_name FROM profiles').get()).toEqual({ full_name: 'Ana' });
      backup.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('migrates anyway and warns when the backup fails', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrate-me-migrate-'));
    const file = path.join(dir, 'app.db');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const older = DB_MIGRATIONS.slice(0, -1);
      const fileDb = new Database(file);
      runMigrations(fileDb, older);
      const now = new Date('2026-01-02T03:04:05.678Z');
      vi.setSystemTime(now);
      // A folder where the backup goes makes VACUUM INTO fail.
      const stamp = now.toISOString().replace(/[:.]/g, '-');
      fs.mkdirSync(`${file}.bak-v${older.at(-1)!.version}-${stamp}`);

      const warn = vi.fn();
      runMigrations(fileDb, DB_MIGRATIONS, { warn });
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/back up/), expect.any(Error));
      expect(getSchemaVersion(fileDb)).toBe(DB_MIGRATIONS.at(-1)!.version);
      fileDb.close();
    } finally {
      vi.useRealTimers();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it(`keeps only the ${KEPT_MIGRATION_BACKUPS} most recent backups`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrate-me-migrate-'));
    const file = path.join(dir, 'app.db');
    try {
      const older = DB_MIGRATIONS.slice(0, -1);
      const fileDb = new Database(file);
      runMigrations(fileDb, older);
      const stale = ['app.db.bak-v1-a', 'app.db.bak-v2-b', 'app.db.bak-v3-c', 'app.db.bak-v4-d'];
      stale.forEach((name, index) => {
        const filePath = path.join(dir, name);
        fs.writeFileSync(filePath, 'old');
        const time = new Date(Date.UTC(2020, 0, index + 1));
        fs.utimesSync(filePath, time, time);
      });
      fs.writeFileSync(path.join(dir, 'other.db.bak-v1-x'), 'unrelated');

      runMigrations(fileDb);
      fileDb.close();
      const backups = fs
        .readdirSync(dir)
        .filter((name) => name.includes('.bak-'))
        .sort();
      expect(backups).toHaveLength(KEPT_MIGRATION_BACKUPS + 1);
      expect(backups).toContain('other.db.bak-v1-x');
      expect(backups).toContain('app.db.bak-v3-c');
      expect(backups).toContain('app.db.bak-v4-d');
      expect(backups).toContainEqual(
        expect.stringMatching(new RegExp(`^app\\.db\\.bak-v${older.at(-1)!.version}-\\d`))
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not back up a brand-new file database', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contrate-me-migrate-'));
    try {
      const fileDb = new Database(path.join(dir, 'new.db'));
      runMigrations(fileDb);
      fileDb.close();
      expect(fs.readdirSync(dir).filter((name) => name.includes('.bak-'))).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
