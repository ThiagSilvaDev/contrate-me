import { asc, count, eq, sql } from 'drizzle-orm';
import {
  InstructionSkillWarningSchema,
  type InstructionSkill,
  type ParsedInstructionSkillMarkdown,
  type UpdateInstructionSkillInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { instructionSkills } from '../db/schema.js';

type InstructionSkillRow = typeof instructionSkills.$inferSelect;

const WarningsSchema = InstructionSkillWarningSchema.array();

function toInstructionSkill(row: InstructionSkillRow): InstructionSkill {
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

function getInstructionSkillRow(db: AppDatabase, id: string): InstructionSkillRow | undefined {
  return db.select().from(instructionSkills).where(eq(instructionSkills.id, id)).get();
}

export function listInstructionSkills(db: AppDatabase): InstructionSkill[] {
  return db
    .select()
    .from(instructionSkills)
    .orderBy(asc(instructionSkills.createdAt), asc(sql`rowid`))
    .all()
    .map(toInstructionSkill);
}

export function countInstructionSkills(db: AppDatabase): number {
  return db.select({ total: count() }).from(instructionSkills).get()?.total ?? 0;
}

export function createInstructionSkill(
  db: AppDatabase,
  skill: ParsedInstructionSkillMarkdown
): InstructionSkill {
  const now = new Date().toISOString();
  const row: InstructionSkillRow = {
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
  return toInstructionSkill(row);
}

export function updateInstructionSkill(
  db: AppDatabase,
  id: string,
  input: UpdateInstructionSkillInput
): InstructionSkill | null {
  if (!getInstructionSkillRow(db, id)) return null;
  db.update(instructionSkills)
    .set({
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      updatedAt: new Date().toISOString()
    })
    .where(eq(instructionSkills.id, id))
    .run();
  return toInstructionSkill(getInstructionSkillRow(db, id)!);
}

export function deleteInstructionSkill(db: AppDatabase, id: string): boolean {
  return db.delete(instructionSkills).where(eq(instructionSkills.id, id)).run().changes > 0;
}
