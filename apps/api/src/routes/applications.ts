import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  AddEvidenceAnswerInputSchema,
  ApplicationSourceInputSchema,
  ApplicationTrackingInputSchema,
  CreateApplicationInputSchema,
  RestoredTrackingSchema
} from '@vitfolio/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type { ApplicationService } from '../services/application-service.js';
import type { ForUser } from '../services/for-user.js';
import { userOf } from './access-guard.js';

export function registerApplicationRoutes(
  app: FastifyInstance,
  applicationsOf: ForUser<ApplicationService>
): void {
  const service = (request: FastifyRequest) => applicationsOf(userOf(request).id);

  app.get('/api/applications', async (request) => {
    return service(request).list();
  });

  app.get('/api/applications/analytics', async (request) => {
    return service(request).analytics();
  });

  app.patch<{ Params: { id: string } }>('/api/applications/:id/tracking', async (request) => {
    const input = parseBodyOrThrow(
      ApplicationTrackingInputSchema,
      request.body,
      'Situação inválida'
    );
    return service(request).updateTracking(request.params.id, input);
  });

  // "Desfazer": the page sends back what the application had before its last change.
  app.put<{ Params: { id: string } }>('/api/applications/:id/tracking', async (request) => {
    const tracking = parseBodyOrThrow(RestoredTrackingSchema, request.body, 'Situação inválida');
    return service(request).saveTracking(request.params.id, tracking);
  });

  app.patch<{ Params: { id: string } }>('/api/applications/:id/source', async (request) => {
    const { source } = parseBodyOrThrow(
      ApplicationSourceInputSchema,
      request.body,
      'Origem inválida'
    );
    return service(request).updateSource(request.params.id, source);
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id', async (request) => {
    return service(request).getById(request.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/applications/:id', async (request) => {
    await service(request).deleteById(request.params.id);
    return { ok: true };
  });

  app.post('/api/applications', async (request, reply) => {
    const input = parseBodyOrThrow(CreateApplicationInputSchema, request.body, (error) => {
      // The skill limit has its own message; other errors keep the generic one.
      const instructionSkillLimit = error.issues.find(
        (issue) => issue.path[0] === 'instructionSkillIds' && issue.code === 'too_big'
      );
      return instructionSkillLimit?.message ?? 'Dados inválidos';
    });
    const created = await service(request).createAndAnalyze(input);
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
      return service(request).addEvidenceAnswer(
        request.params.id,
        request.params.questionId,
        input
      );
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/applications/:id/download/docx',
    async (request, reply) => {
      const { fileName, buffer } = await service(request).getDocxDownload(request.params.id);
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
      const { fileName, buffer } = await service(request).getPdfDownload(request.params.id);
      const disposition = request.query.inline === '1' ? 'inline' : 'attachment';

      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `${disposition}; filename="${fileName}"`)
        .header('Cache-Control', 'no-store')
        .send(buffer);
    }
  );
}
