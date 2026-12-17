import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { planMatchScore, type TailoringPlan } from '@contrate-me/shared';

export interface DbMigration {
  version: number;
  name: string;
  up: (sqlite: Database.Database) => void;
}

const INITIAL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS profiles (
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

CREATE TABLE IF NOT EXISTS experiences (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  role TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL DEFAULT '',
  is_current INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS experience_bullets (
  id TEXT PRIMARY KEY,
  experience_id TEXT NOT NULL REFERENCES experiences(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS educations (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  institution TEXT NOT NULL,
  degree TEXT NOT NULL,
  field_of_study TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  gpa_or_honors TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role_or_context TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  repo_url TEXT NOT NULL DEFAULT '',
  tech_stack_json TEXT NOT NULL DEFAULT '[]',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  is_current INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS project_bullets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS skill_categories (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  skills_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS certifications (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  issuer TEXT NOT NULL DEFAULT '',
  issue_date TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS languages (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  proficiency TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS latex_templates (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS applications (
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
  condensation_changes_json TEXT,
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
`;

export function hasColumn(sqlite: Database.Database, table: string, column: string): boolean {
  const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return columns.some((col) => col.name === column);
}

export function getSchemaVersion(sqlite: Database.Database): number {
  return Number(sqlite.pragma('user_version', { simple: true }) ?? 0);
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Renames `from` to `to` unless `to` is already there, so a re-run is a no-op. */
function renameKey(value: unknown, from: string, to: string): void {
  if (isRecord(value) && from in value && !(to in value)) {
    value[to] = value[from];
    delete value[from];
  }
}

function renameEach(items: unknown, from: string, to: string): void {
  if (Array.isArray(items)) for (const item of items) renameKey(item, from, to);
}

/** Rewrites a stored JSON column with `rewrite`; unreadable legacy JSON is left as is. */
function rewriteJson(json: string, rewrite: (value: JsonRecord) => void): string {
  try {
    const value: unknown = JSON.parse(json);
    if (!isRecord(value)) return json;
    rewrite(value);
    return JSON.stringify(value);
  } catch {
    return json;
  }
}

// Frozen copy of the artifact hash: a migration must not change if the app's hash does.
function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export const DB_MIGRATIONS: readonly DbMigration[] = [
  {
    version: 1,
    name: 'initial_schema',
    up: (sqlite) => {
      sqlite.exec(INITIAL_SCHEMA_SQL);
    }
  },
  {
    version: 2,
    name: 'add_projects_is_current',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'projects', 'is_current')) {
        sqlite.exec('ALTER TABLE projects ADD COLUMN is_current INTEGER NOT NULL DEFAULT 0');
      }
    }
  },
  {
    version: 3,
    name: 'add_applications_condensation_changes',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'applications', 'condensation_changes_json')) {
        sqlite.exec('ALTER TABLE applications ADD COLUMN condensation_changes_json TEXT');
      }
    }
  },
  {
    version: 4,
    name: 'normalize_overflow_application_status',
    up: (sqlite) => {
      sqlite.exec(
        "UPDATE applications SET status = 'generated' WHERE status = 'overflow_requires_manual_trim'"
      );
    }
  },
  {
    version: 5,
    name: 'add_applications_match_score',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'applications', 'match_score')) {
        sqlite.exec('ALTER TABLE applications ADD COLUMN match_score INTEGER');
      }
      const rows = sqlite
        .prepare(
          'SELECT id, tailoring_plan_json FROM applications WHERE tailoring_plan_json IS NOT NULL'
        )
        .all() as Array<{ id: string; tailoring_plan_json: string }>;
      const update = sqlite.prepare('UPDATE applications SET match_score = ? WHERE id = ?');
      for (const row of rows) {
        try {
          update.run(planMatchScore(JSON.parse(row.tailoring_plan_json) as TailoringPlan), row.id);
        } catch {
          // Unreadable legacy plan: leave the score empty.
        }
      }
    }
  },
  {
    version: 6,
    name: 'add_application_artifact_provenance',
    up: (sqlite) => {
      for (const column of ['rendered_plan_hash', 'pdf_plan_hash', 'pdf_tex_hash']) {
        if (!hasColumn(sqlite, 'applications', column)) {
          sqlite.exec(`ALTER TABLE applications ADD COLUMN ${column} TEXT`);
        }
      }
    }
  },
  {
    version: 7,
    name: 'track_application_outcomes',
    up: (sqlite) => {
      for (const column of ['submitted_at', 'responded_at', 'interview_at']) {
        if (!hasColumn(sqlite, 'applications', column)) {
          sqlite.exec(`ALTER TABLE applications ADD COLUMN ${column} TEXT`);
        }
      }
    }
  },
  {
    version: 8,
    name: 'add_word_export',
    up: (sqlite) => {
      for (const column of ['docx_path', 'docx_plan_hash', 'pdf_export_error']) {
        if (!hasColumn(sqlite, 'applications', column)) {
          sqlite.exec(`ALTER TABLE applications ADD COLUMN ${column} TEXT`);
        }
      }
    }
  },
  {
    version: 9,
    name: 'add_experience_subtitle',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'experiences', 'subtitle')) {
        sqlite.exec("ALTER TABLE experiences ADD COLUMN subtitle TEXT NOT NULL DEFAULT ''");
      }
    }
  },
  {
    version: 10,
    name: 'remove_legacy_latex',
    up: (sqlite) => {
      const legacyColumns = [
        'template_id',
        'rendered_tex',
        'rendered_plan_hash',
        'pdf_tex_hash',
        'last_compile_log'
      ];
      if (legacyColumns.some((col) => hasColumn(sqlite, 'applications', col))) {
        sqlite.exec(`
          CREATE TABLE applications_new (
            id TEXT PRIMARY KEY,
            profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
            job_url TEXT,
            job_title TEXT NOT NULL DEFAULT 'Nova Vaga',
            company_name TEXT NOT NULL DEFAULT '',
            raw_job_text TEXT NOT NULL,
            job_analysis_json TEXT,
            tailoring_plan_json TEXT,
            match_score INTEGER,
            tailored_data_json TEXT,
            condensation_changes_json TEXT,
            pdf_plan_hash TEXT,
            pdf_path TEXT,
            docx_path TEXT,
            docx_plan_hash TEXT,
            pdf_export_error TEXT,
            page_count INTEGER,
            page_fit_iterations INTEGER,
            density_preset TEXT NOT NULL DEFAULT 'normal',
            model_used TEXT NOT NULL DEFAULT 'deepseek-chat',
            status TEXT NOT NULL DEFAULT 'draft',
            submitted_at TEXT,
            responded_at TEXT,
            interview_at TEXT,
            last_overflow_text TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          INSERT INTO applications_new (
            id, profile_id, job_url, job_title, company_name, raw_job_text,
            job_analysis_json, tailoring_plan_json, match_score, tailored_data_json,
            condensation_changes_json, pdf_plan_hash, pdf_path, docx_path, docx_plan_hash,
            pdf_export_error, page_count, page_fit_iterations, density_preset, model_used,
            status, submitted_at, responded_at, interview_at, last_overflow_text,
            created_at, updated_at
          )
          SELECT
            id, profile_id, job_url, job_title, company_name, raw_job_text,
            job_analysis_json, tailoring_plan_json, match_score, tailored_data_json,
            condensation_changes_json, pdf_plan_hash, pdf_path, docx_path, docx_plan_hash,
            pdf_export_error, page_count, page_fit_iterations, density_preset, model_used,
            status, submitted_at, responded_at, interview_at, last_overflow_text,
            created_at, updated_at
          FROM applications;

          DROP TABLE applications;
          ALTER TABLE applications_new RENAME TO applications;
        `);
      }

      sqlite.exec('DROP TABLE IF EXISTS latex_templates');
    }
  },
  {
    version: 11,
    name: 'add_application_fit_assessment',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'applications', 'fit_assessment_json')) {
        sqlite.exec('ALTER TABLE applications ADD COLUMN fit_assessment_json TEXT');
      }
    }
  },
  {
    version: 12,
    name: 'add_application_offer_and_outcome',
    up: (sqlite) => {
      for (const column of ['offer_at', 'outcome', 'outcome_at']) {
        if (!hasColumn(sqlite, 'applications', column)) {
          sqlite.exec(`ALTER TABLE applications ADD COLUMN ${column} TEXT`);
        }
      }
    }
  },
  {
    version: 13,
    name: 'add_instruction_skills',
    up: (sqlite) => {
      sqlite.exec(`
        CREATE TABLE IF NOT EXISTS instruction_skills (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          body TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          warnings_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      // Snapshot of the skills chosen when the application was created (filled by SK-03).
      if (!hasColumn(sqlite, 'applications', 'instruction_skills_json')) {
        sqlite.exec('ALTER TABLE applications ADD COLUMN instruction_skills_json TEXT');
      }
    }
  },
  {
    version: 14,
    name: 'rename_stored_json_fields',
    // Stored JSON follows the renamed contracts: profile -> basics, requirement -> text.
    up: (sqlite) => {
      const rows = sqlite
        .prepare(
          'SELECT id, fit_assessment_json, tailoring_plan_json, tailored_data_json, pdf_plan_hash, docx_plan_hash FROM applications'
        )
        .all() as Array<{
        id: string;
        fit_assessment_json: string | null;
        tailoring_plan_json: string | null;
        tailored_data_json: string | null;
        pdf_plan_hash: string | null;
        docx_plan_hash: string | null;
      }>;
      const update = sqlite.prepare(
        'UPDATE applications SET fit_assessment_json = ?, tailoring_plan_json = ?, tailored_data_json = ?, pdf_plan_hash = ?, docx_plan_hash = ? WHERE id = ?'
      );
      for (const row of rows) {
        const fit =
          row.fit_assessment_json &&
          rewriteJson(row.fit_assessment_json, (value) =>
            renameEach(value.requirements, 'requirement', 'text')
          );
        const plan =
          row.tailoring_plan_json &&
          rewriteJson(row.tailoring_plan_json, (value) => {
            renameEach(value.requirementAssessments, 'requirement', 'text');
            renameKey(value.resumeEdits, 'profile', 'basics');
          });
        const data =
          row.tailored_data_json &&
          rewriteJson(row.tailored_data_json, (value) => renameKey(value, 'profile', 'basics'));
        // Exports built from the old plan JSON still match the same plan after the rename.
        const oldHash = row.tailoring_plan_json && sha256(row.tailoring_plan_json);
        const newHash = plan && sha256(plan);
        const carry = (hash: string | null) => (hash && hash === oldHash ? newHash : hash);
        update.run(fit, plan, data, carry(row.pdf_plan_hash), carry(row.docx_plan_hash), row.id);
      }
    }
  },
  {
    version: 15,
    name: 'migrate_deepseek_models',
    // DeepSeek discontinued deepseek-chat and deepseek-reasoner: both map to Flash,
    // with thinking off or high, and the thinking level gets its own column.
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'applications', 'reasoning_used')) {
        sqlite.exec(
          "ALTER TABLE applications ADD COLUMN reasoning_used TEXT NOT NULL DEFAULT 'off'"
        );
      }
      sqlite.exec(`
        UPDATE applications SET reasoning_used = 'high' WHERE model_used = 'deepseek-reasoner';
        UPDATE applications SET model_used = 'deepseek-flash'
          WHERE model_used IN ('deepseek-chat', 'deepseek-reasoner');
        INSERT OR IGNORE INTO app_settings (key, value, updated_at)
          SELECT 'defaultReasoning', CASE value WHEN 'deepseek-reasoner' THEN 'high' ELSE 'off' END, updated_at
          FROM app_settings
          WHERE key = 'defaultModel' AND value IN ('deepseek-chat', 'deepseek-reasoner');
        UPDATE app_settings SET value = 'deepseek-flash'
          WHERE key = 'defaultModel' AND value IN ('deepseek-chat', 'deepseek-reasoner');
      `);
    }
  },
  {
    version: 16,
    name: 'add_application_evidence_questions',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'applications', 'evidence_questions_json')) {
        sqlite.exec('ALTER TABLE applications ADD COLUMN evidence_questions_json TEXT');
      }
    }
  },
  {
    version: 17,
    name: 'drop_deepseek_v4_pro',
    // Every AI step now runs on Flash: rows and settings that named Pro keep
    // their thinking level and switch to Flash.
    up: (sqlite) => {
      sqlite.exec(`
        UPDATE applications SET model_used = 'deepseek-flash' WHERE model_used = 'deepseek-v4-pro';
        UPDATE app_settings SET value = 'deepseek-flash'
          WHERE key = 'defaultModel' AND value = 'deepseek-v4-pro';
      `);
    }
  },
  {
    version: 18,
    name: 'add_application_chat',
    // One conversation per application plus a stored plan per checkpoint.
    up: (sqlite) => {
      sqlite.exec(`
        CREATE TABLE IF NOT EXISTS application_messages (
          id TEXT PRIMARY KEY,
          application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
          seq INTEGER NOT NULL,
          role TEXT NOT NULL,
          text TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'ok',
          cards_json TEXT NOT NULL DEFAULT '[]',
          references_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS application_messages_application_seq
          ON application_messages (application_id, seq);
        CREATE TABLE IF NOT EXISTS application_checkpoints (
          id TEXT PRIMARY KEY,
          application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
          message_id TEXT,
          seq INTEGER NOT NULL,
          origin TEXT NOT NULL,
          label TEXT NOT NULL DEFAULT '',
          change_count INTEGER NOT NULL DEFAULT 0,
          plan_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS application_checkpoints_application_seq
          ON application_checkpoints (application_id, seq);
      `);
    }
  },
  {
    version: 19,
    name: 'default_to_auto_model',
    // `auto` picks the model per step and becomes the default for new applications;
    // existing applications keep the model they were created with.
    up: (sqlite) => {
      sqlite.exec(`
        UPDATE app_settings SET value = 'auto' WHERE key = 'defaultModel';
        UPDATE app_settings SET value = 'off' WHERE key = 'defaultReasoning';
      `);
    }
  },
  {
    version: 20,
    name: 'add_chat_message_request',
    up: (sqlite) => {
      if (!hasColumn(sqlite, 'application_messages', 'request_json')) {
        sqlite.exec('ALTER TABLE application_messages ADD COLUMN request_json TEXT;');
      }
    }
  },
  {
    version: 21,
    name: 'add_lookup_indexes',
    // The application list sorts by update time, and every profile read filters its
    // child tables by their parent id; SQLite does not index foreign keys on its own.
    up: (sqlite) => {
      sqlite.exec(`
        CREATE INDEX IF NOT EXISTS applications_updated_at ON applications (updated_at);
        CREATE INDEX IF NOT EXISTS experiences_profile_id ON experiences (profile_id, sort_order);
        CREATE INDEX IF NOT EXISTS experience_bullets_experience_id
          ON experience_bullets (experience_id, sort_order);
        CREATE INDEX IF NOT EXISTS projects_profile_id ON projects (profile_id, sort_order);
        CREATE INDEX IF NOT EXISTS project_bullets_project_id
          ON project_bullets (project_id, sort_order);
        CREATE INDEX IF NOT EXISTS educations_profile_id ON educations (profile_id, sort_order);
        CREATE INDEX IF NOT EXISTS skill_categories_profile_id
          ON skill_categories (profile_id, sort_order);
        CREATE INDEX IF NOT EXISTS certifications_profile_id
          ON certifications (profile_id, sort_order);
        CREATE INDEX IF NOT EXISTS languages_profile_id ON languages (profile_id, sort_order);
      `);
    }
  }
];

/** Whether the database holds any table, so a brand-new file needs no backup. */
function hasTables(sqlite: Database.Database): boolean {
  const row = sqlite
    .prepare("SELECT count(*) AS total FROM sqlite_master WHERE type = 'table'")
    .get() as { total: number };
  return row.total > 0;
}

/** How many `<db>.bak-v*` copies are kept; older ones are deleted after a new backup. */
export const KEPT_MIGRATION_BACKUPS = 3;

/**
 * Deletes all but the `keep` most recent `<db>.bak-v*` files next to the database.
 * Failures are ignored: a leftover backup costs only disk space.
 */
function pruneMigrationBackups(dbPath: string, keep: number): void {
  const dir = path.dirname(dbPath);
  const prefix = `${path.basename(dbPath)}.bak-v`;
  let backups: { filePath: string; mtimeMs: number }[];
  try {
    backups = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .map((name) => {
        const filePath = path.join(dir, name);
        return { filePath, mtimeMs: fs.statSync(filePath).mtimeMs };
      });
  } catch {
    return;
  }
  // Newest first; names carry an ISO timestamp, which breaks mtime ties.
  backups.sort((a, b) => b.mtimeMs - a.mtimeMs || b.filePath.localeCompare(a.filePath));
  for (const { filePath } of backups.slice(keep)) {
    fs.rmSync(filePath, { force: true, recursive: true });
  }
}

/**
 * Copies a file database before migrating it, so a failed or unwanted upgrade can be
 * undone by hand, and keeps only the `KEPT_MIGRATION_BACKUPS` most recent copies.
 * Returns the backup path, or null when there was nothing to copy.
 */
export function backupBeforeMigrations(
  sqlite: Database.Database,
  fromVersion: number
): string | null {
  if (sqlite.memory || !sqlite.name || !hasTables(sqlite)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${sqlite.name}.bak-v${fromVersion}-${stamp}`;
  sqlite.prepare('VACUUM INTO ?').run(backupPath);
  pruneMigrationBackups(sqlite.name, KEPT_MIGRATION_BACKUPS);
  return backupPath;
}

export interface RunMigrationsOptions {
  /** Reports a problem that does not stop the migration, such as a failed backup. */
  warn?: (message: string, error: unknown) => void;
}

const defaultWarn = (message: string, error: unknown) => console.warn(message, error);

export function runMigrations(
  sqlite: Database.Database,
  migrations: readonly DbMigration[] = DB_MIGRATIONS,
  { warn = defaultWarn }: RunMigrationsOptions = {}
): void {
  const currentVersion = getSchemaVersion(sqlite);
  const latestVersion = migrations.at(-1)?.version ?? 0;

  // A newer app already migrated this file; running older code on it could corrupt it.
  if (currentVersion > latestVersion) {
    throw new Error(
      `Database schema version ${currentVersion} is newer than the latest version this app ` +
        `knows (${latestVersion}). Update the app, or restore a backup of the database.`
    );
  }

  const pending = migrations.filter((migration) => migration.version > currentVersion);
  if (pending.length === 0) return;
  // A backup is a safety net, not a precondition: a full disk or a read-only folder
  // must not keep the app from starting.
  try {
    backupBeforeMigrations(sqlite, currentVersion);
  } catch (error) {
    warn('Could not back up the database before migrating it; migrating anyway.', error);
  }

  for (const migration of pending) {
    const applyMigration = sqlite.transaction(() => {
      migration.up(sqlite);
      sqlite.pragma(`user_version = ${migration.version}`);
    });

    applyMigration();
  }
}
