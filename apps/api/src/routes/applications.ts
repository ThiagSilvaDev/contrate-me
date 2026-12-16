import type { FastifyInstance } from 'fastify';
import {
  AddEvidenceAnswerInputSchema,
  ApplicationTrackingInputSchema,
  CreateApplicationInputSchema
} from '@contrate-me/shared';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import type { ApplicationService } from '../services/application-service.js';

export function registerApplicationRoutes(app: FastifyInstance, service: ApplicationService): void {
  app.get('/api/applications', async () => {
    return service.list();
  });

  app.get('/api/applications/analytics', async () => {
    return service.analytics();
  });

  app.patch<{ Params: { id: string } }>('/api/applications/:id/tracking', async (request) => {
    const { status } = parseBodyOrThrow(
      ApplicationTrackingInputSchema,
      request.body,
      'Situação inválida'
    );
    return service.updateTracking(request.params.id, status);
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id', async (request) => {
    return service.getById(request.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/applications/:id', async (request) => {
    await service.deleteById(request.params.id);
    return { ok: true };
  });

  app.post('/api/applications', async (request, reply) => {
    const parsed = CreateApplicationInputSchema.safeParse(request.body);
    if (!parsed.success) {
      // The skill limit has its own message; other errors keep the generic one.
      const instructionSkillLimit = parsed.error.issues.find(
        (issue) => issue.path[0] === 'instructionSkillIds' && issue.code === 'too_big'
      );
      throw new HttpError(400, instructionSkillLimit?.message ?? 'Dados inválidos', {
        details: parsed.error.flatten()
      });
    }
    const created = await service.createAndAnalyze(parsed.data);
    return reply.code(201).send(created);
  });

  // The answer reaches the Master Profile only through this explicit user action.
  app.post<{ Params: { id: string; questionId: string } }>(
    '/api/applications/:id/evidence-questions/:questionId/add-to-profile',
    async (request) => {
      const input = parseBodyOrThrow(
        AddEvidenceAnswerInputSchema,
        request.body,
        'Texto inválido para o perfil'
      );
      return service.addEvidenceAnswer(request.params.id, request.params.questionId, input);
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/applications/:id/download/docx',
    async (request, reply) => {
      const { fileName, buffer } = await service.getDocxDownload(request.params.id);
      return reply
        .header(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
        .header('Content-Disposition', `attachment; filename="${fileName}"`)
        .header('Cache-Control', 'no-store')
        .send(buffer);
    }
  );

  app.get<{ Params: { id: string }; Querystring: { inline?: string } }>(
    '/api/applications/:id/download/pdf',
    async (request, reply) => {
      const { fileName, buffer } = await service.getPdfDownload(request.params.id);
      const disposition = request.query.inline === '1' ? 'inline' : 'attachment';

      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `${disposition}; filename="${fileName}"`)
        .header('Cache-Control', 'no-store')
        .send(buffer);
    }
  );
}
