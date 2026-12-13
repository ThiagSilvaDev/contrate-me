import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import {
  ImportInstructionSkillInputSchema,
  MAX_SAVED_INSTRUCTION_SKILLS,
  parseInstructionSkillMarkdown,
  UpdateInstructionSkillInputSchema
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import {
  countInstructionSkills,
  createInstructionSkill,
  deleteInstructionSkill,
  listInstructionSkills,
  updateInstructionSkill
} from '../repositories/instruction-skill-repository.js';

const NOT_FOUND_MESSAGE = 'Skill não encontrada';

/**
 * Like `parseBodyOrThrow`, but surfaces the schema's own pt-BR message (size, empty content,
 * name) as the error; Zod's English type errors fall back to `fallbackMessage`.
 */
function parseInstructionSkillBody<S extends z.ZodTypeAny>(
  schema: S,
  body: unknown,
  fallbackMessage: string
): z.output<S> {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const ownMessage =
    issue && issue.code !== 'invalid_type' && issue.path[0] !== 'fileName' ? issue.message : null;
  throw new HttpError(400, ownMessage ?? fallbackMessage, { details: parsed.error.flatten() });
}

export function registerInstructionSkillRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get('/api/instruction-skills', async () => {
    return listInstructionSkills(db);
  });

  app.post('/api/instruction-skills', async (request, reply) => {
    const input = parseInstructionSkillBody(
      ImportInstructionSkillInputSchema,
      request.body,
      'Envie um arquivo .md ou cole o conteúdo da skill.'
    );
    if (countInstructionSkills(db) >= MAX_SAVED_INSTRUCTION_SKILLS) {
      throw new HttpError(
        400,
        `Você já tem ${MAX_SAVED_INSTRUCTION_SKILLS} skills salvas. Exclua uma antes de importar outra.`
      );
    }
    const parsed = parseInstructionSkillMarkdown(input.content, input.fileName);
    if (!parsed.ok) {
      throw new HttpError(400, parsed.error);
    }
    return reply.code(201).send(createInstructionSkill(db, parsed.skill));
  });

  app.patch<{ Params: { id: string } }>('/api/instruction-skills/:id', async (request) => {
    const input = parseInstructionSkillBody(
      UpdateInstructionSkillInputSchema,
      request.body,
      'Dados da skill inválidos.'
    );
    const skill = updateInstructionSkill(db, request.params.id, input);
    if (!skill) {
      throw new HttpError(404, NOT_FOUND_MESSAGE);
    }
    return skill;
  });

  app.delete<{ Params: { id: string } }>('/api/instruction-skills/:id', async (request) => {
    if (!deleteInstructionSkill(db, request.params.id)) {
      throw new HttpError(404, NOT_FOUND_MESSAGE);
    }
    return { ok: true };
  });
}
