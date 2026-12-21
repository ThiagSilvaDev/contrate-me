import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatTurnEvent } from '@contrate-me/shared';
import {
  aiContext,
  getAiContext,
  withAiContext,
  type AiContext
} from '../../services/ai/ai-context.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

const JOB_TEXT =
  'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js e Docker com foco em APIs confiáveis e escaláveis.';

describe('aiContext', () => {
  it('returns an empty object outside a context', () => {
    expect(aiContext.getStore()).toBeUndefined();
    expect(getAiContext()).toEqual({});
  });

  it('merges nested patches without dropping outer fields or overwriting with undefined', () => {
    const inner = withAiContext({ applicationId: 'app-1' }, () =>
      withAiContext({ chatMessageId: 'msg-1' }, () =>
        withAiContext({ applicationId: undefined }, () => getAiContext())
      )
    );
    expect(inner).toEqual({ applicationId: 'app-1', chatMessageId: 'msg-1' });
    expect(getAiContext()).toEqual({});
  });

  it('allows an inner patch to override an outer field without mutating the outer context', () => {
    withAiContext({ applicationId: 'app-1', chatMessageId: 'msg-1' }, () => {
      const inner = withAiContext({ applicationId: 'app-2' }, () => getAiContext());
      expect(inner).toEqual({ applicationId: 'app-2', chatMessageId: 'msg-1' });
      expect(getAiContext()).toEqual({ applicationId: 'app-1', chatMessageId: 'msg-1' });
    });
  });

  it('isolates concurrent async operations', async () => {
    const [first, second] = await Promise.all([
      withAiContext({ applicationId: 'app-1', chatMessageId: 'msg-1' }, async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return getAiContext();
      }),
      withAiContext({ applicationId: 'app-2', chatMessageId: 'msg-2' }, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return getAiContext();
      })
    ]);
    expect(first).toEqual({ applicationId: 'app-1', chatMessageId: 'msg-1' });
    expect(second).toEqual({ applicationId: 'app-2', chatMessageId: 'msg-2' });
  });
});

describe('AI context propagation in ApplicationService and ChatService', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
    await populateTestProfile(ctx.app);
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  function captureContexts() {
    const seen: Record<string, AiContext[]> = {};
    for (const key of [
      'analyzeJob',
      'assessFit',
      'askEvidenceQuestions',
      'polishEvidenceAnswer',
      'proposeTailoring',
      'chatEdit',
      'chatQuestion'
    ] as const) {
      const original = vi.mocked(ctx.ai[key]).getMockImplementation()!;
      vi.mocked(ctx.ai[key]).mockImplementation((async (...args: unknown[]) => {
        (seen[key] ??= []).push({ ...getAiContext() });
        return await (original as (...a: unknown[]) => Promise<unknown>)(...args);
      }) as never);
    }
    return seen;
  }

  it('sets applicationId for every ApplicationService AI workflow, including createAndAnalyze', async () => {
    const seen = captureContexts();
    const created = await ctx.applications.createAndAnalyze({ jobUrl: '', rawJobText: JOB_TEXT });
    expect(seen.analyzeJob).toEqual([{ applicationId: created.id }]);

    await ctx.applications.assessFit(created.id, {});
    expect(seen.assessFit).toEqual([{ applicationId: created.id }]);

    const withQuestions = await ctx.applications.generateEvidenceQuestions(created.id, {});
    expect(seen.askEvidenceQuestions).toEqual([{ applicationId: created.id }]);

    const questionId = withQuestions.evidenceQuestions!.questions[0]!.id;
    await ctx.applications.polishEvidenceAnswer(created.id, questionId, {
      answer: 'Usei Docker em produção.'
    });
    expect(seen.polishEvidenceAnswer).toEqual([{ applicationId: created.id }]);

    await ctx.applications.draftProposal(created.id, {});
    expect(seen.proposeTailoring).toEqual([{ applicationId: created.id }]);

    await ctx.applications.reanalyzeJob(created.id, `${JOB_TEXT} Requisitos atualizados.`, {});
    expect(seen.analyzeJob).toEqual([{ applicationId: created.id }, { applicationId: created.id }]);
    expect(seen.assessFit).toEqual([{ applicationId: created.id }, { applicationId: created.id }]);
  });

  it('sets both applicationId and chatMessageId during startApplication and chat turns', async () => {
    const seen = captureContexts();
    const startRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications/chat',
      payload: { text: JOB_TEXT, turnId: '3f2a1c9e-8d4b-4e6f-a1b2-c3d4e5f6a7b8' }
    });
    expect(startRes.statusCode).toBe(200);
    const events = startRes.body
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice('data: '.length)) as ChatTurnEvent);
    const userMessage = events.find(
      (event): event is Extract<ChatTurnEvent, { type: 'message' }> =>
        event.type === 'message' && event.message.role === 'user'
    )?.message;
    expect(userMessage).toBeDefined();
    const appId = userMessage!.applicationId;
    const expectedStart = { applicationId: appId, chatMessageId: userMessage!.id };

    expect(seen.analyzeJob).toEqual([expect.objectContaining(expectedStart)]);
    expect(seen.assessFit).toEqual([expect.objectContaining(expectedStart)]);
    expect(seen.askEvidenceQuestions).toEqual([expect.objectContaining(expectedStart)]);

    await propose(ctx.applications, appId);
    const editRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/chat`,
      payload: {
        text: 'encurte o resumo',
        intent: 'edit',
        turnId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
      }
    });
    const editEvents = editRes.body
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice('data: '.length)) as ChatTurnEvent);
    const editUserMessage = editEvents.find(
      (event): event is Extract<ChatTurnEvent, { type: 'message' }> =>
        event.type === 'message' && event.message.role === 'user'
    )?.message;
    expect(editUserMessage).toBeDefined();
    expect(seen.chatEdit).toEqual([
      expect.objectContaining({ applicationId: appId, chatMessageId: editUserMessage!.id })
    ]);
  });
});
