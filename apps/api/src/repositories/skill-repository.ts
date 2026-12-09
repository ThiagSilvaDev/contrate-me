import { asc, count, eq, sql } from 'drizzle-orm';
import {
  SkillWarningSchema,
  type InstructionSkill,
  type ParsedSkillMarkdown,
  type UpdateSkillInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { instructionSkills } from '../db/schema.js';

type SkillRow = typeof instructionSkills.$inferSelect;

const WarningsSchema = SkillWarningSchema.array();

function toSkill(row: SkillRow): InstructionSkill {
  let warnings: InstructionSkill['warnings'] = [];
  try {
    const parsed = WarningsSchema.safeParse(JSON.parse(row.warningsJson));
    if (parsed.success) warnings = parsed.data;
  } catch {
    // Unreadable warnings are informational only; show none.
  }
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    body: row.body,
    enabled: row.enabled,
    warnings,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function getSkillRow(db: AppDatabase, id: string): SkillRow | undefined {
  return db.select().from(instructionSkills).where(eq(instructionSkills.id, id)).get();
}

export function listSkills(db: AppDatabase): InstructionSkill[] {
  return db
    .select()
    .from(instructionSkills)
    .orderBy(asc(instructionSkills.createdAt), asc(sql`rowid`))
    .all()
    .map(toSkill);
}

export function countSkills(db: AppDatabase): number {
  return db.select({ total: count() }).from(instructionSkills).get()?.total ?? 0;
}

export function createSkill(db: AppDatabase, skill: ParsedSkillMarkdown): InstructionSkill {
  const now = new Date().toISOString();
  const row: SkillRow = {
    id: crypto.randomUUID(),
    name: skill.name,
    description: skill.description,
    body: skill.body,
    enabled: true,
    warningsJson: JSON.stringify(skill.warnings),
    createdAt: now,
    updatedAt: now
  };
  db.insert(instructionSkills).values(row).run();
  return toSkill(row);
}

export function updateSkill(
  db: AppDatabase,
  id: string,
  input: UpdateSkillInput
): InstructionSkill | null {
  if (!getSkillRow(db, id)) return null;
  db.update(instructionSkills)
    .set({
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      updatedAt: new Date().toISOString()
    })
    .where(eq(instructionSkills.id, id))
    .run();
  return toSkill(getSkillRow(db, id)!);
}

export function deleteSkill(db: AppDatabase, id: string): boolean {
  return db.delete(instructionSkills).where(eq(instructionSkills.id, id)).run().changes > 0;
}
