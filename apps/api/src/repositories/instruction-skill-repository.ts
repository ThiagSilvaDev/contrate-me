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

export async function listInstructionSkills(db: AppDatabase): Promise<InstructionSkill[]> {
  const rows = await db.instructionSkill.findMany({
    orderBy: [{ createdAt: 'asc' }, { seq: 'asc' }]
  });
  return rows.map(toInstructionSkill);
}

export async function countInstructionSkills(db: AppDatabase): Promise<number> {
  return await db.instructionSkill.count();
}

export async function createInstructionSkill(
  db: AppDatabase,
  skill: ParsedInstructionSkillMarkdown
): Promise<InstructionSkill> {
  const now = new Date().toISOString();
  const stored = await db.instructionSkill.create({
    data: {
      id: crypto.randomUUID(),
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
  id: string,
  input: UpdateInstructionSkillInput
): Promise<InstructionSkill | null> {
  const existing = await db.instructionSkill.findUnique({ where: { id } });
  if (!existing) return null;
  try {
    const updated = await db.instructionSkill.update({
      where: { id },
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

export async function deleteInstructionSkill(db: AppDatabase, id: string): Promise<boolean> {
  const { count } = await db.instructionSkill.deleteMany({ where: { id } });
  return count > 0;
}
