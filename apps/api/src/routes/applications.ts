import type { FastifyInstance } from 'fastify';
import {
  AddEvidenceAnswerInputSchema,
  ApplicationTrackingInputSchema,
  AssessFitInputSchema,
  CreateApplicationInputSchema,
  GenerateApplicationInputSchema,
  GenerateEvidenceQuestionsInputSchema,
  PolishEvidenceAnswerInputSchema,
  ProposeTailoringInputSchema,
  RefineTailoringInputSchema,
  SaveEvidenceAnswerInputSchema,
  SaveFitFocusInputSchema,
  TailoringPlanSchema,
  type GenerateProgressEvent
} from '@contrate-me/shared';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import { openSseStream, type SseStream } from '../lib/sse.js';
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

  app.post<{ Params: { id: string } }>('/api/applications/:id/assess', async (request) => {
    const input = parseBodyOrThrow(
      AssessFitInputSchema,
      request.body ?? {},
      'Parâmetros inválidos'
    );
    return service.assessFit(request.params.id, input);
  });

  app.patch<{ Params: { id: string } }>('/api/applications/:id/fit', async (request) => {
    const { focus } = parseBodyOrThrow(
      SaveFitFocusInputSchema,
      request.body,
      'Foco dos requisitos inválido'
    );
    return service.saveFitFocus(request.params.id, focus);
  });

  app.post<{ Params: { id: string } }>(
    '/api/applications/:id/evidence-questions',
    async (request) => {
      const input = parseBodyOrThrow(
        GenerateEvidenceQuestionsInputSchema,
        request.body ?? {},
        'Parâmetros inválidos'
      );
      return service.generateEvidenceQuestions(request.params.id, input);
    }
  );

  app.patch<{ Params: { id: string; questionId: string } }>(
    '/api/applications/:id/evidence-questions/:questionId',
    async (request) => {
      const { answer } = parseBodyOrThrow(
        SaveEvidenceAnswerInputSchema,
        request.body,
        'Resposta inválida'
      );
      return service.saveEvidenceAnswer(request.params.id, request.params.questionId, answer);
    }
  );

  // Saves the answer and returns the AI's bullet or skill suggestion; nothing is added yet.
  app.post<{ Params: { id: string; questionId: string } }>(
    '/api/applications/:id/evidence-questions/:questionId/polish',
    async (request) => {
      const input = parseBodyOrThrow(
        PolishEvidenceAnswerInputSchema,
        request.body,
        'Resposta inválida'
      );
      return service.polishEvidenceAnswer(request.params.id, request.params.questionId, input);
    }
  );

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

  app.post<{ Params: { id: string } }>('/api/applications/:id/propose', async (request) => {
    const input = parseBodyOrThrow(
      ProposeTailoringInputSchema,
      request.body ?? {},
      'Parâmetros inválidos'
    );
    return service.proposeTailoring(request.params.id, input);
  });

  app.patch<{ Params: { id: string } }>('/api/applications/:id/plan', async (request) => {
    const plan = parseBodyOrThrow(TailoringPlanSchema, request.body, 'Plano de revisão inválido');
    return service.saveTailoringPlan(request.params.id, plan);
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/refine', async (request) => {
    const input = parseBodyOrThrow(RefineTailoringInputSchema, request.body, 'Instrução inválida');
    return service.refineTailoring(request.params.id, input);
  });

  app.post<{ Params: { id: string } }>('/api/applications/:id/generate', async (request, reply) => {
    const input = parseBodyOrThrow(
      GenerateApplicationInputSchema,
      request.body ?? {},
      'Parâmetros inválidos'
    );
    const wantsSse = (request.headers.accept || '').includes('text/event-stream');

    if (!wantsSse) {
      const result = await service.generate(request.params.id, input);
      return {
        application: result.application
      };
    }

    const state: { stream: SseStream<GenerateProgressEvent> | null } = {
      stream: null
    };

    try {
      const result = await service.generate(request.params.id, input, (event) => {
        if (!state.stream) {
          state.stream = openSseStream<GenerateProgressEvent>(reply);
        }
        state.stream.send(event);
      });

      if (!state.stream) {
        state.stream = openSseStream<GenerateProgressEvent>(reply);
      }
      state.stream.send(result.finalEvent);
      state.stream.close();
      return;
    } catch (err) {
      if (!state.stream) {
        throw err;
      }
      const message = err instanceof Error ? err.message : 'Erro inesperado ao gerar currículo.';
      state.stream.send({
        stage: 'error',
        message
      });
      state.stream.close();
      return;
    }
  });

  app.get<{ Params: { id: string } }>('/api/applications/:id/docx-text', async (request, reply) => {
    return reply
      .header('Cache-Control', 'no-store')
      .send(await service.getDocxText(request.params.id));
  });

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
