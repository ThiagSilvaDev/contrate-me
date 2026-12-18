import { asc, count, eq } from 'drizzle-orm';
import {
  InstructionSkillWarningSchema,
  type InstructionSkill,
  type ParsedInstructionSkillMarkdown,
  type UpdateInstructionSkillInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { firstRow } from '../db/transaction.js';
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

async function getInstructionSkillRow(
  db: AppDatabase,
  id: string
): Promise<InstructionSkillRow | undefined> {
  return firstRow(await db.select().from(instructionSkills).where(eq(instructionSkills.id, id)));
}

export async function listInstructionSkills(db: AppDatabase): Promise<InstructionSkill[]> {
  return (
    await db
      .select()
      .from(instructionSkills)
      .orderBy(asc(instructionSkills.createdAt), asc(instructionSkills.seq))
  ).map(toInstructionSkill);
}

export async function countInstructionSkills(db: AppDatabase): Promise<number> {
  return firstRow(await db.select({ total: count() }).from(instructionSkills))?.total ?? 0;
}

export async function createInstructionSkill(
  db: AppDatabase,
  skill: ParsedInstructionSkillMarkdown
): Promise<InstructionSkill> {
  const now = new Date().toISOString();
  const row: typeof instructionSkills.$inferInsert = {
    id: crypto.randomUUID(),
    name: skill.name,
    description: skill.description,
    body: skill.body,
    enabled: true,
    warningsJson: JSON.stringify(skill.warnings),
    createdAt: now,
    updatedAt: now
  };
  const [stored] = await db.insert(instructionSkills).values(row).returning();
  return toInstructionSkill(stored!);
}

export async function updateInstructionSkill(
  db: AppDatabase,
  id: string,
  input: UpdateInstructionSkillInput
): Promise<InstructionSkill | null> {
  if (!(await getInstructionSkillRow(db, id))) return null;
  await db
    .update(instructionSkills)
    .set({
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      updatedAt: new Date().toISOString()
    })
    .where(eq(instructionSkills.id, id));
  return toInstructionSkill((await getInstructionSkillRow(db, id))!);
}

export async function deleteInstructionSkill(db: AppDatabase, id: string): Promise<boolean> {
  return (
    (await db.delete(instructionSkills).where(eq(instructionSkills.id, id)).returning()).length > 0
  );
}
