import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import {
  ImportSkillInputSchema,
  MAX_SAVED_INSTRUCTION_SKILLS,
  parseSkillMarkdown,
  UpdateSkillInputSchema
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import {
  countSkills,
  createSkill,
  deleteSkill,
  listSkills,
  updateSkill
} from '../repositories/skill-repository.js';

const NOT_FOUND_MESSAGE = 'Skill não encontrada';

/**
 * Like `parseBodyOrThrow`, but surfaces the schema's own pt-BR message (size, empty content,
 * name) as the error; Zod's English type errors fall back to `fallbackMessage`.
 */
function parseSkillBody<S extends z.ZodTypeAny>(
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

export function registerSkillRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get('/api/skills', async () => {
    return listSkills(db);
  });

  app.post('/api/skills', async (request, reply) => {
    const input = parseSkillBody(
      ImportSkillInputSchema,
      request.body,
      'Envie um arquivo .md ou cole o conteúdo da skill.'
    );
    if (countSkills(db) >= MAX_SAVED_INSTRUCTION_SKILLS) {
      throw new HttpError(
        400,
        `Você já tem ${MAX_SAVED_INSTRUCTION_SKILLS} skills salvas. Exclua uma antes de importar outra.`
      );
    }
    const parsed = parseSkillMarkdown(input.content, input.fileName);
    if (!parsed.ok) {
      throw new HttpError(400, parsed.error);
    }
    return reply.code(201).send(createSkill(db, parsed.skill));
  });

  app.patch<{ Params: { id: string } }>('/api/skills/:id', async (request) => {
    const input = parseSkillBody(UpdateSkillInputSchema, request.body, 'Dados da skill inválidos.');
    const skill = updateSkill(db, request.params.id, input);
    if (!skill) {
      throw new HttpError(404, NOT_FOUND_MESSAGE);
    }
    return skill;
  });

  app.delete<{ Params: { id: string } }>('/api/skills/:id', async (request) => {
    if (!deleteSkill(db, request.params.id)) {
      throw new HttpError(404, NOT_FOUND_MESSAGE);
    }
    return { ok: true };
  });
}
