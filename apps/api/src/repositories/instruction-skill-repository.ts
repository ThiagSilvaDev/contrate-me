import {
  InstructionSkillWarningSchema,
  type InstructionSkill,
  type ParsedInstructionSkillMarkdown,
  type UpdateInstructionSkillInput
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import {
  Prisma,
  type InstructionSkill as InstructionSkillRow
} from '../generated/prisma/client.js';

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

export async function listInstructionSkills(
  db: AppDatabase,
  userId: string
): Promise<InstructionSkill[]> {
  const rows = await db.instructionSkill.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'asc' }, { seq: 'asc' }]
  });
  return rows.map(toInstructionSkill);
}

export async function countInstructionSkills(db: AppDatabase, userId: string): Promise<number> {
  return await db.instructionSkill.count({ where: { userId } });
}

export async function createInstructionSkill(
  db: AppDatabase,
  userId: string,
  skill: ParsedInstructionSkillMarkdown
): Promise<InstructionSkill> {
  const now = new Date().toISOString();
  const stored = await db.instructionSkill.create({
    data: {
      id: crypto.randomUUID(),
      userId,
      name: skill.name,
      description: skill.description,
      body: skill.body,
      enabled: true,
      warningsJson: JSON.stringify(skill.warnings),
      createdAt: now,
      updatedAt: now
    }
  });
  return toInstructionSkill(stored);
}

export async function updateInstructionSkill(
  db: AppDatabase,
  userId: string,
  id: string,
  input: UpdateInstructionSkillInput
): Promise<InstructionSkill | null> {
  const existing = await db.instructionSkill.findFirst({ where: { id, userId } });
  if (!existing) return null;
  try {
    const updated = await db.instructionSkill.update({
      where: { id, userId },
      data: {
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        updatedAt: new Date().toISOString()
      }
    });
    return toInstructionSkill(updated);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return null;
    }
    throw error;
  }
}

export async function deleteInstructionSkill(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<boolean> {
  const { count } = await db.instructionSkill.deleteMany({ where: { id, userId } });
  return count > 0;
}
