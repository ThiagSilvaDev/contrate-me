import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import {
  ImportInstructionSkillInputSchema,
  UpdateInstructionSkillInputSchema
} from '@contrate-me/shared';
import { HttpError } from '../lib/http-error.js';
import type { ForUser } from '../services/for-user.js';
import type { InstructionSkillService } from '../services/instruction-skill-service.js';
import { userOf } from './access-guard.js';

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
  skillsOf: ForUser<InstructionSkillService>
): void {
  const service = (request: FastifyRequest) => skillsOf(userOf(request).id);

  app.get('/api/instruction-skills', async (request) => {
    return service(request).list();
  });

  app.post('/api/instruction-skills', async (request, reply) => {
    const input = parseInstructionSkillBody(
      ImportInstructionSkillInputSchema,
      request.body,
      'Envie um arquivo .md ou cole o conteúdo da skill.'
    );
    return reply.code(201).send(await service(request).import(input));
  });

  app.patch<{ Params: { id: string } }>('/api/instruction-skills/:id', async (request) => {
    const input = parseInstructionSkillBody(
      UpdateInstructionSkillInputSchema,
      request.body,
      'Dados da skill inválidos.'
    );
    return service(request).update(request.params.id, input);
  });

  app.delete<{ Params: { id: string } }>('/api/instruction-skills/:id', async (request) => {
    await service(request).remove(request.params.id);
    return { ok: true };
  });
}
