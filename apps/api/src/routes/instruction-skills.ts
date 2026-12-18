import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import {
  ImportInstructionSkillInputSchema,
  UpdateInstructionSkillInputSchema
} from '@contrate-me/shared';
import { HttpError } from '../lib/http-error.js';
import type { InstructionSkillService } from '../services/instruction-skill-service.js';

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

export function registerInstructionSkillRoutes(
  app: FastifyInstance,
  service: InstructionSkillService
): void {
  app.get('/api/instruction-skills', async () => {
    return service.list();
  });

  app.post('/api/instruction-skills', async (request, reply) => {
    const input = parseInstructionSkillBody(
      ImportInstructionSkillInputSchema,
      request.body,
      'Envie um arquivo .md ou cole o conteúdo da skill.'
    );
    return reply.code(201).send(await service.import(input));
  });

  app.patch<{ Params: { id: string } }>('/api/instruction-skills/:id', async (request) => {
    const input = parseInstructionSkillBody(
      UpdateInstructionSkillInputSchema,
      request.body,
      'Dados da skill inválidos.'
    );
    return service.update(request.params.id, input);
  });

  app.delete<{ Params: { id: string } }>('/api/instruction-skills/:id', async (request) => {
    await service.remove(request.params.id);
    return { ok: true };
  });
}
