import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import { sql } from 'drizzle-orm';
import { withPlanHeadline } from '@contrate-me/shared';
import type {
  ChatCard,
  ChatMessage,
  ChatThread,
  ChatTurnEvent,
  TailoringPlan
} from '@contrate-me/shared';
import { ApplicationService } from '../services/application-service.js';
import { DeepSeekService } from '../services/ai/deepseek-client.js';
import type { DeepSeekClientInterface } from '../services/ai/index.js';
import { HttpError } from '../lib/http-error.js';
import { ChatService } from '../services/chat-service.js';
import { updateById } from '../repositories/application-repository.js';
import { insertMessage } from '../repositories/chat-repository.js';
import { createTestApp, populateTestProfile, type TestAppContext } from './test-helpers.js';

const JOB_TEXT =
  'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js e Docker com foco em APIs confiáveis e escaláveis.';

function parseEvents(body: string): ChatTurnEvent[] {
  return body
    .split('\n\n')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice('data: '.length)) as ChatTurnEvent);
}

function messagesOf(events: ChatTurnEvent[]): ChatMessage[] {
  return events.flatMap((event) => (event.type === 'message' ? [event.message] : []));
}

function cardsOf<K extends ChatCard['kind']>(messages: ChatMessage[], kind: K) {
  return messages.flatMap(({ cards }) =>
    cards.filter((card): card is Extract<ChatCard, { kind: K }> => card.kind === kind)
  );
}

describe('Chat routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
    await populateTestProfile(ctx.app);
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  async function send(url: string, payload: object) {
    const res = await ctx.app.inject({ method: 'POST', url, payload });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    return parseEvents(res.body);
  }

  async function startApplication() {
    const events = await send('/api/applications/chat', { text: JOB_TEXT });
    const id = messagesOf(events)[0]!.applicationId;
    return { id, events };
  }

  async function thread(id: string): Promise<ChatThread> {
    const res = await ctx.app.inject({ method: 'GET', url: `/api/applications/${id}/chat` });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  it('runs a new application from the job text to the evidence questions', async () => {
    const { id, events } = await startApplication();
    const messages = messagesOf(events);

    expect(messages.map(({ role }) => role)).toEqual([
      'user',
      'assistant',
      'assistant',
      'assistant'
    ]);
    expect(messages[0]!.text).toBe(JOB_TEXT);
    expect(cardsOf(messages, 'job')).toHaveLength(1);
    expect(cardsOf(messages, 'fit')[0]!.fit.matchScore).toBe(83);
    expect(cardsOf(messages, 'questions')[0]!.questions.map(({ id: qid }) => qid)).toEqual([
      'question-1',
      'question-2'
    ]);
    const done = events.at(-1)!;
    expect(done.type).toBe('done');
    // No draft yet: the chat waits for answers or "pode seguir".
    expect(done.type === 'done' && done.application.tailoringPlan).toBeNull();
    expect(ctx.deepseek.proposeTailoring).not.toHaveBeenCalled();

    const stored = await thread(id);
    expect(stored.messages).toHaveLength(4);
    expect(stored.checkpoints).toEqual([]);
  });

  it('reports a failed start without storing anything', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications/chat',
      payload: { text: 'curta' }
    });
    const events = parseEvents(res.body);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ type: 'error' });
    const list = await ctx.app.inject({ method: 'GET', url: '/api/applications' });
    expect(list.json()).toEqual([]);
  });

  it('runs every step of a turn on the chosen model and keeps it for the next ones', async () => {
    const sol = { model: 'gpt-6.2-sol', reasoning: 'medium' };
    const events = await send('/api/applications/chat', { text: JOB_TEXT, ...sol });
    const id = messagesOf(events)[0]!.applicationId;
    expect(vi.mocked(ctx.deepseek.analyzeJob).mock.calls.at(-1)![1]).toEqual(sol);
    expect(vi.mocked(ctx.deepseek.assessFit).mock.calls.at(-1)![2]).toEqual(sol);
    expect(vi.mocked(ctx.deepseek.askEvidenceQuestions).mock.calls.at(-1)![3]).toEqual(sol);

    await send(`/api/applications/${id}/chat`, { command: 'proceed' });
    expect(vi.mocked(ctx.deepseek.proposeTailoring).mock.calls.at(-1)![2]).toEqual(sol);

    // Switching only the model adjusts a level the new one does not offer.
    await send(`/api/applications/${id}/chat`, {
      text: 'encurte o resumo',
      intent: 'edit',
      model: 'deepseek-flash'
    });
    expect(vi.mocked(ctx.deepseek.chatEdit).mock.calls.at(-1)![1]).toEqual({
      model: 'deepseek-flash',
      reasoning: 'high'
    });
  });

  it('turns answers into profile suggestions, drafts, edits, restores and exports', async () => {
    const { id } = await startApplication();

    // The answers are saved on the application, polished into cards and used by the draft.
    const profileBefore = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    const drafted = messagesOf(
      await send(`/api/applications/${id}/chat`, {
        command: 'proceed',
        answers: [{ questionId: 'question-1', answer: 'Usei Docker no deploy da API.' }]
      })
    );
    expect(drafted[0]!.text).toMatch(/\?\nUsei Docker no deploy da API\.$/);
    expect(cardsOf(drafted, 'profile_suggestion')[0]!.questionId).toBe('question-1');
    expect(ctx.deepseek.polishEvidenceAnswer).toHaveBeenCalledTimes(1);
    const draft = cardsOf(drafted, 'changes')[0]!;
    expect(draft.draft).toBe(true);
    expect(draft.changes.length).toBeGreaterThan(0);
    const proposeArgs = vi.mocked(ctx.deepseek.proposeTailoring).mock.calls[0]!;
    expect(proposeArgs[6]).toEqual([
      expect.objectContaining({ id: 'question-1', answer: 'Usei Docker no deploy da API.' })
    ]);
    // Nothing reached the Master Profile without the explicit action.
    const profileAfter = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    expect(profileAfter).toEqual(profileBefore);

    // An edit applies at once and checkpoints the new plan.
    const editEvents = await send(`/api/applications/${id}/chat`, {
      text: 'encurte o resumo',
      intent: 'edit',
      reasoning: 'high'
    });
    const edit = cardsOf(messagesOf(editEvents), 'changes')[0]!;
    expect(edit.beforeCheckpointId).toBe(draft.checkpointId);
    expect(edit.changes).toEqual([
      expect.objectContaining({ itemId: 'summary', after: 'Resumo encurtado.' })
    ]);
    const chatCall = vi.mocked(ctx.deepseek.chatEdit).mock.calls.at(-1)!;
    expect(chatCall[1]).toEqual({ model: 'deepseek-flash', reasoning: 'high' });
    expect(chatCall[0].conversation.at(-1)?.text).not.toBe('encurte o resumo');

    // "Desfazer" restores the draft as a new checkpoint; nothing is deleted.
    const restored = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat/restore`,
      payload: { checkpointId: draft.checkpointId }
    });
    expect(restored.statusCode).toBe(200);
    const restoredBody = restored.json();
    const restoredPlan = restoredBody.application.tailoringPlan as TailoringPlan;
    expect(restoredPlan.summary.finalText).not.toBe('Resumo encurtado.');
    expect(restoredBody.checkpoints.map(({ origin }: { origin: string }) => origin)).toEqual([
      'ai',
      'ai',
      'restore'
    ]);
    expect(restoredBody.messages[0].cards[0]).toMatchObject({
      kind: 'restore',
      restoredCheckpointId: draft.checkpointId
    });

    // A manual text fix is its own checkpoint.
    const manual = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat/manual-edit`,
      payload: { itemId: 'summary', text: 'Resumo escrito por mim.' }
    });
    expect(manual.statusCode).toBe(200);
    expect(manual.json().application.tailoringPlan.summary).toMatchObject({
      decision: 'edited',
      finalText: 'Resumo escrito por mim.'
    });
    expect(manual.json().checkpoints.at(-1)).toMatchObject({ origin: 'manual', changeCount: 1 });

    // Word and PDF only when asked.
    expect(ctx.pdfExporter).not.toHaveBeenCalled();
    const exported = messagesOf(
      await send(`/api/applications/${id}/chat`, { command: 'generate' })
    );
    expect(exported[0]).toMatchObject({ role: 'user', text: 'Gerar Word e PDF.' });
    expect(cardsOf(exported, 'documents')[0]).toMatchObject({ hasDocx: true, hasPdf: true });
  });

  it('answers a question without changing anything, offering the asked edit', async () => {
    const { id } = await startApplication();
    await send(`/api/applications/${id}/chat`, { command: 'proceed' });
    const url = `/api/applications/${id}`;
    const before = (await ctx.app.inject({ method: 'GET', url })).json();
    const references = [{ itemId: 'summary', label: 'Resumo', text: 'Texto' }];
    const asked = messagesOf(
      await send(`${url}/chat`, { text: 'Pode encurtar o resumo?', intent: 'question', references })
    );
    expect(cardsOf(asked, 'edit_suggestion')).toEqual([
      { kind: 'edit_suggestion', instruction: 'Encurte o resumo.', references }
    ]);
    expect((await ctx.app.inject({ method: 'GET', url })).json()).toEqual(before);
    expect(ctx.deepseek.chatEdit).not.toHaveBeenCalled();

    const applied = await send(`${url}/chat`, {
      text: 'Encurte o resumo.',
      intent: 'edit',
      references
    });
    expect(cardsOf(messagesOf(applied), 'changes')).toHaveLength(1);
  });

  it('redoes the diagnosis and asks new questions on command, then edits with the answers', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    await send(url, { command: 'proceed' });
    expect(cardsOf(messagesOf(await send(url, { command: 'reassess' })), 'fit')).toHaveLength(1);
    expect(
      cardsOf(messagesOf(await send(url, { command: 'ask_questions' })), 'questions')
    ).toHaveLength(1);

    const answered = messagesOf(
      await send(url, {
        command: 'proceed',
        answers: [{ questionId: 'question-1', answer: 'Usei Docker no deploy.' }]
      })
    );
    expect(ctx.deepseek.proposeTailoring).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ctx.deepseek.chatEdit).mock.calls[0]![0].message).toContain(
      'Usei Docker no deploy.'
    );
    expect(cardsOf(answered, 'changes')[0]).toMatchObject({ draft: false });
    // The stored answer is what the user wrote, not the request sent to the model.
    const app = (await ctx.app.inject({ method: 'GET', url: `/api/applications/${id}` })).json();
    expect(app.evidenceQuestions.questions[0].answer).toBe('Usei Docker no deploy.');

    // Nothing to answer and a draft in place: the edits are never overwritten.
    await send(url, { command: 'proceed' });
    expect(ctx.deepseek.proposeTailoring).toHaveBeenCalledTimes(1);
  });

  it('rejects text without an intent, mixed requests and edits before the draft', async () => {
    const { id } = await startApplication();
    const before = (await thread(id)).messages.length;
    for (const payload of [
      { text: 'oi' },
      { text: 'oi', intent: 'question', command: 'generate' },
      { command: 'generate', answers: [{ questionId: 'question-1', answer: 'x' }] },
      { text: 'encurte', intent: 'edit' },
      { command: 'generate' }
    ]) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: `/api/applications/${id}/chat`,
        payload
      });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
    }
    expect((await thread(id)).messages).toHaveLength(before);
  });

  it('retries a failed turn with the same request and no new user message', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    vi.mocked(ctx.deepseek.proposeTailoring).mockRejectedValueOnce(
      new Error('DeepSeek fora do ar')
    );
    const failed = messagesOf(
      await send(url, {
        command: 'proceed',
        answers: [{ questionId: 'question-1', answer: 'Usei Docker.' }]
      })
    );
    expect(failed.at(-1)).toMatchObject({ role: 'assistant', status: 'error' });
    // The provider's own message stays in the log.
    expect(cardsOf(failed, 'error')[0]).toMatchObject({
      message: 'Algo deu errado por aqui. Tente de novo.',
      retryable: true
    });

    const retried = messagesOf(await send(url, { retry: true }));
    expect(retried.map(({ role }) => role)).toEqual(['assistant']);
    expect(cardsOf(retried, 'changes')).toHaveLength(1);
    // The answer was already polished and its card already shown.
    expect(ctx.deepseek.polishEvidenceAnswer).toHaveBeenCalledTimes(1);

    vi.mocked(ctx.deepseek.chatEdit).mockRejectedValueOnce(new Error('falhou'));
    await send(url, { text: 'encurte o resumo', intent: 'edit' });
    expect(cardsOf(messagesOf(await send(url, { retry: true })), 'changes')).toHaveLength(1);
    expect(ctx.deepseek.chatQuestion).not.toHaveBeenCalled();
  });

  it('resumes the pipeline when the first turn failed after reading the job', async () => {
    vi.mocked(ctx.deepseek.assessFit).mockRejectedValueOnce(new Error('falhou'));
    const { id } = await startApplication();
    const retried = messagesOf(await send(`/api/applications/${id}/chat`, { retry: true }));
    expect(cardsOf(retried, 'questions')).toHaveLength(1);
  });

  it('retries a failed "continue" instead of an older request', async () => {
    vi.mocked(ctx.deepseek.askEvidenceQuestions).mockRejectedValueOnce(new Error('falhou'));
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    await send(url, { command: 'reassess' });
    vi.mocked(ctx.deepseek.askEvidenceQuestions).mockRejectedValueOnce(new Error('falhou'));
    await send(url, { command: 'continue' });
    const retried = messagesOf(await send(url, { retry: true }));
    expect(cardsOf(retried, 'fit')).toEqual([]);
    expect(cardsOf(retried, 'questions')).toHaveLength(1);
  });

  it('retries a message from before the guided chat as a question', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    await send(url, { command: 'proceed' });
    insertMessage(ctx.db, id, { role: 'user', text: 'encurte o resumo', status: 'interrupted' });
    const retried = messagesOf(await send(url, { retry: true }));
    expect(cardsOf(retried, 'changes')).toEqual([]);
    expect(ctx.deepseek.chatQuestion).toHaveBeenCalledTimes(1);
  });

  it('gives applications drafted before the chat their plan as the first checkpoint', async () => {
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: { rawJobText: JOB_TEXT }
    });
    const id = created.json().id as string;
    await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/propose`, payload: {} });

    const first = await thread(id);
    expect(first.messages).toEqual([]);
    expect(first.checkpoints).toEqual([expect.objectContaining({ origin: 'initial' })]);
    expect((await thread(id)).checkpoints).toHaveLength(1);
  });

  it('edits the headline of a plan saved before the headline item existed', async () => {
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: { rawJobText: JOB_TEXT }
    });
    const id = created.json().id as string;
    const proposed = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/propose`,
      payload: {}
    });
    expect(proposed.json().tailoringPlan.headline).toBeUndefined();

    // The AI returns the plan with its headline filled in: that is not a change.
    vi.mocked(ctx.deepseek.chatEdit).mockImplementationOnce(async ({ plan, profile }) => ({
      action: 'edit',
      reply: 'Encurtei o resumo.',
      plan: withPlanHeadline(
        { ...plan, summary: { ...plan.summary, proposed: 'Curto.', finalText: 'Curto.' } },
        profile.basics
      ),
      rejections: [],
      answers: [],
      focus: {}
    }));
    const shortened = await send(`/api/applications/${id}/chat`, {
      text: 'encurte o resumo',
      intent: 'edit'
    });
    expect(
      cardsOf(messagesOf(shortened), 'changes')[0]!.changes.map(({ itemId }) => itemId)
    ).toEqual(['summary']);

    const edited = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat/manual-edit`,
      payload: { itemId: 'headline', text: 'Engenheira Full-Stack' }
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().application.tailoringPlan.headline).toMatchObject({
      decision: 'edited',
      finalText: 'Engenheira Full-Stack'
    });
  });

  const NEW_JOB_TEXT = `${JOB_TEXT} Agora também pedimos Kubernetes.`;

  async function undo(id: string, payload: object) {
    return ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/chat/undo`, payload });
  }

  async function plan(id: string): Promise<TailoringPlan> {
    const res = await ctx.app.inject({ method: 'GET', url: `/api/applications/${id}` });
    return res.json().tailoringPlan;
  }

  async function manualEdit(id: string, itemId: string, text: string) {
    return ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat/manual-edit`,
      payload: { itemId, text }
    });
  }

  it('marks an error as not retryable when only the user can fix it', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    vi.mocked(ctx.deepseek.assessFit).mockRejectedValueOnce(
      new HttpError(400, 'Chave não configurada.', { code: 'MISSING_API_KEY' })
    );
    const failed = messagesOf(await send(url, { command: 'reassess' }));
    expect(cardsOf(failed, 'error')).toEqual([
      { kind: 'error', message: 'Chave não configurada.', retryable: false }
    ]);
  });

  it('refuses answers to questions that were replaced', async () => {
    const { id } = await startApplication();
    const before = (await thread(id)).messages.length;
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat`,
      payload: { command: 'proceed', answers: [{ questionId: 'question-9', answer: 'Sim.' }] }
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toContain('perguntas foram substituídas');
    expect((await thread(id)).messages).toHaveLength(before);
  });

  it('keeps an answer and says so when its suggestion fails', async () => {
    const { id } = await startApplication();
    vi.mocked(ctx.deepseek.polishEvidenceAnswer).mockRejectedValueOnce(new Error('falhou'));
    const messages = messagesOf(
      await send(`/api/applications/${id}/chat`, {
        command: 'proceed',
        answers: [{ questionId: 'question-1', answer: 'Usei Docker.' }]
      })
    );
    expect(messages.filter(({ role }) => role === 'note').map(({ text }) => text)).toEqual([
      expect.stringContaining('A sua resposta foi guardada')
    ]);
    expect(cardsOf(messages, 'changes')).toHaveLength(1);
    expect(vi.mocked(ctx.deepseek.proposeTailoring).mock.calls[0]![6]).toEqual([
      expect.objectContaining({ answer: 'Usei Docker.' })
    ]);
  });

  it('never replays the job posting as the user’s words and shortens long messages', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    await send(url, { text: 'x'.repeat(5000), intent: 'question' });
    await send(url, { command: 'reanalyze', jobText: NEW_JOB_TEXT });
    await send(url, { text: 'E agora?', intent: 'question' });
    const { conversation } = vi.mocked(ctx.deepseek.chatQuestion).mock.calls.at(-1)![0];
    expect(conversation[0]).toEqual({
      role: 'user',
      text: '[job posting sent by the user, see jobAnalysis]'
    });
    expect(JSON.stringify(conversation)).not.toContain('foco em APIs confiáveis');
    expect(Math.max(...conversation.map(({ text }) => text.length))).toBe(1500);
  });

  it('stores a change completely or not at all', async () => {
    const { id } = await startApplication();
    await send(`/api/applications/${id}/chat`, { command: 'proceed' });
    const before = { plan: await plan(id), thread: await thread(id) };
    ctx.db.run(
      sql`CREATE TRIGGER fail_notes BEFORE INSERT ON application_messages
          WHEN NEW.role = 'note' BEGIN SELECT RAISE(ABORT, 'no notes'); END`
    );
    expect((await manualEdit(id, 'summary', 'Outro resumo.')).statusCode).toBe(500);
    expect({ plan: await plan(id), thread: await thread(id) }).toEqual(before);
  });

  it('undoes one change and leaves alone what changed later', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    await send(url, { command: 'proceed' });
    const original = await plan(id);
    const bulletId = original.experiences[0]!.bullets[0]!.id;

    // One message that changes the summary and a bullet.
    vi.mocked(ctx.deepseek.chatEdit).mockImplementationOnce(async ({ plan: current }) => {
      const next = structuredClone(current);
      next.summary.finalText = 'Resumo da IA.';
      next.experiences[0]!.bullets[0]!.finalText = 'Tópico da IA.';
      return {
        action: 'edit',
        reply: 'Pronto.',
        plan: next,
        rejections: [],
        answers: [],
        focus: {}
      };
    });
    const message = messagesOf(await send(url, { text: 'melhore', intent: 'edit' })).at(-1)!;
    expect(cardsOf([message], 'changes')[0]!.changes.map(({ itemId }) => itemId)).toEqual([
      'summary',
      bulletId
    ]);
    await manualEdit(id, bulletId, 'Tópico meu.');

    const undone = await undo(id, { messageId: message.id });
    expect(undone.statusCode).toBe(200);
    const body = undone.json();
    expect(body.application.tailoringPlan.summary.finalText).toBe(original.summary.finalText);
    expect(body.application.tailoringPlan.experiences[0].bullets[0].finalText).toBe('Tópico meu.');
    expect(body.checkpoints.at(-1)).toMatchObject({ origin: 'undo', label: 'Desfeito: Resumo' });
    expect(body.messages).toEqual([
      expect.objectContaining({
        role: 'note',
        text: 'Você desfez: Resumo. Ficou como está, porque mudou depois: Engenheira Full-Stack · Acme Tech.',
        cards: [
          {
            kind: 'undo',
            messageId: message.id,
            changeIndexes: [0],
            kept: ['Engenheira Full-Stack · Acme Tech']
          }
        ]
      })
    ]);

    const again = await undo(id, { messageId: message.id });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toContain('mudou depois');
    expect((await undo(id, { messageId: 'missing' })).statusCode).toBe(404);
  });

  it('undoes several changes at once', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    const draft = messagesOf(await send(url, { command: 'proceed' })).at(-1)!;
    const body = (await undo(id, { messageId: draft.id, changeIndexes: [0, 1] })).json();
    expect(body.messages[0].text).toBe('Você desfez: 2 alterações.');
    expect(body.checkpoints.at(-1)).toMatchObject({
      label: 'Desfeito: 2 alterações',
      changeCount: 2
    });
  });

  it('undoes single changes of the first draft against the Master Profile', async () => {
    const { id } = await startApplication();
    const draft = messagesOf(await send(`/api/applications/${id}/chat`, { command: 'proceed' })).at(
      -1
    )!;
    const [card] = cardsOf([draft], 'changes');
    expect(card).toMatchObject({ draft: true, beforeCheckpointId: null });
    const index = card!.changes.findIndex(({ scope }) => scope === 'bullet');
    const { itemId, before } = card!.changes[index]!;

    expect((await undo(id, { messageId: draft.id })).statusCode).toBe(400);

    // A headline changed in the profile since then would shift a recomputed diff.
    const profile = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    const { id: _id, updatedAt: _updatedAt, ...basics } = profile.basics;
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/profile',
      payload: { ...basics, headline: 'Arquiteta de Software' }
    });
    const res = await undo(id, { messageId: draft.id, changeIndexes: [index] });
    expect(res.statusCode).toBe(200);
    const next = res.json().application.tailoringPlan as TailoringPlan;
    expect(
      next.experiences.flatMap(({ bullets }) => bullets).find((bullet) => bullet.id === itemId)
        ?.finalText
    ).toBe(before);
    expect(next.summary.finalText).toBe((await plan(id)).summary.finalText);
    expect(cardsOf(res.json().messages, 'undo')[0]!.changeIndexes).toEqual([index]);
  });

  it('keeps a first-draft change whose item left the profile', async () => {
    const { id } = await startApplication();
    const draft = messagesOf(await send(`/api/applications/${id}/chat`, { command: 'proceed' })).at(
      -1
    )!;
    const index = cardsOf([draft], 'changes')[0]!.changes.findIndex(
      ({ scope }) => scope === 'bullet'
    );
    const experienceId = (await plan(id)).experiences[0]!.id;
    const removed = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/profile/experiences/${experienceId}`
    });
    expect(removed.statusCode).toBe(200);
    expect((await undo(id, { messageId: draft.id, changeIndexes: [index] })).statusCode).toBe(409);
  });

  it('compares two versions', async () => {
    const { id } = await startApplication();
    await send(`/api/applications/${id}/chat`, { command: 'proceed' });
    await manualEdit(id, 'summary', 'Resumo meu.');
    const [from, to] = (await thread(id)).checkpoints.map((checkpoint) => checkpoint.id);
    const compare = (query: string) =>
      ctx.app.inject({ method: 'GET', url: `/api/applications/${id}/chat/compare?${query}` });
    expect((await compare(`from=${from}&to=${to}`)).json()).toEqual({
      changes: [expect.objectContaining({ itemId: 'summary', after: 'Resumo meu.' })]
    });
    expect((await compare(`from=${to}&to=${from}`)).json().changes[0].before).toBe('Resumo meu.');
    expect((await compare(`from=${from}&to=missing`)).statusCode).toBe(404);
    expect((await compare(`from=${from}`)).statusCode).toBe(400);
  });

  it('reanalyzes a corrected job text and asks again before the draft', async () => {
    const { id } = await startApplication();
    const events = await send(`/api/applications/${id}/chat`, {
      command: 'reanalyze',
      jobText: NEW_JOB_TEXT
    });
    const messages = messagesOf(events);
    expect(messages[0]).toMatchObject({ role: 'user', text: 'Atualizei o texto da vaga.' });
    expect(messages.flatMap(({ cards }) => cards.map(({ kind }) => kind))).toEqual([
      'job',
      'fit',
      'questions'
    ]);
    expect(events.flatMap((event) => (event.type === 'status' ? [event.stage] : []))).toEqual([
      'analyzing',
      'assessing',
      'questions'
    ]);
    const done = events.at(-1)!;
    expect(done.type === 'done' && done.application.rawJobText).toBe(NEW_JOB_TEXT);
  });

  it('reanalyzes without touching the résumé, and changes nothing when it fails', async () => {
    const { id } = await startApplication();
    const url = `/api/applications/${id}`;
    await send(`${url}/chat`, { command: 'proceed' });
    const detail = async () => (await ctx.app.inject({ method: 'GET', url })).json();
    const before = await detail();

    const short = await ctx.app.inject({
      method: 'POST',
      url: `${url}/chat`,
      payload: { command: 'reanalyze', jobText: 'curto' }
    });
    expect(short.statusCode).toBe(400);
    expect(short.json().error).toContain('muito curto');

    const analysis = await vi.mocked(ctx.deepseek.analyzeJob).getMockImplementation()!('', {
      model: 'deepseek-flash',
      reasoning: 'off'
    });
    vi.mocked(ctx.deepseek.analyzeJob).mockResolvedValue({
      ...analysis,
      title: 'Engenheira de Plataforma',
      company: 'Outra Empresa'
    });
    vi.mocked(ctx.deepseek.assessFit).mockRejectedValueOnce(new Error('falhou'));
    const failed = await send(`${url}/chat`, { command: 'reanalyze', jobText: NEW_JOB_TEXT });
    expect(cardsOf(messagesOf(failed), 'error')).toHaveLength(1);
    expect(await detail()).toEqual(before);

    const retried = messagesOf(await send(`${url}/chat`, { retry: true }));
    expect(retried.at(-1)!.text).toContain('O currículo não mudou.');
    expect(cardsOf(retried, 'questions')).toEqual([]);
    const after = await detail();
    expect(after).toMatchObject({
      jobTitle: 'Engenheira de Plataforma',
      companyName: 'Outra Empresa',
      rawJobText: NEW_JOB_TEXT
    });
    expect(after.tailoringPlan).toEqual(before.tailoringPlan);
  });

  it('retries a failed reanalysis even before there were questions', async () => {
    vi.mocked(ctx.deepseek.assessFit).mockRejectedValueOnce(new Error('falhou'));
    const { id } = await startApplication();
    const url = `/api/applications/${id}/chat`;
    vi.mocked(ctx.deepseek.analyzeJob).mockRejectedValueOnce(new Error('falhou'));
    await send(url, { command: 'reanalyze', jobText: NEW_JOB_TEXT });
    const retried = await send(url, { retry: true });
    const done = retried.at(-1)!;
    expect(done.type === 'done' && done.application.rawJobText).toBe(NEW_JOB_TEXT);
    expect(cardsOf(messagesOf(retried), 'questions')).toHaveLength(1);
  });

  it('answers 404 for unknown applications', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications/missing/chat',
      payload: { text: 'oi', intent: 'question' }
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Chat service', () => {
  it('refuses a restore or a second turn while a turn is running', async () => {
    const ctx = await createTestApp();
    try {
      await populateTestProfile(ctx.app);
      const created = await ctx.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: { rawJobText: JOB_TEXT }
      });
      const id = created.json().id as string;
      await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/propose`, payload: {} });

      let release!: () => void;
      const answer = vi.mocked(ctx.deepseek.chatEdit).getMockImplementation()!;
      const deepseek = {
        ...ctx.deepseek,
        chatEdit: vi.fn(async (...args: Parameters<typeof answer>) => {
          await new Promise<void>((resolve) => (release = resolve));
          return answer(...args);
        })
      };
      const applications = new ApplicationService({
        db: ctx.db,
        config: ctx.config,
        scraper: ctx.scraper,
        deepseek
      });
      const chat = new ChatService({ db: ctx.db, deepseek, applications });
      const [initial] = chat.getThread(id).checkpoints;
      const running = chat.runTurn(
        id,
        { text: 'encurte o resumo', intent: 'edit', references: [] },
        () => {},
        new AbortController().signal
      );
      await vi.waitFor(() => expect(deepseek.chatEdit).toHaveBeenCalled());

      expect(() => chat.restore(id, initial!.id)).toThrow(/ainda está respondendo/);
      expect(() => chat.manualEdit(id, { itemId: 'summary', text: 'x' })).toThrow(/ainda/);
      await expect(
        chat.runTurn(
          id,
          { text: 'oi', intent: 'question', references: [] },
          () => {},
          new AbortController().signal
        )
      ).rejects.toThrow(/ainda/);

      release();
      await running;
      expect(chat.restore(id, initial!.id).checkpoints.at(-1)?.origin).toBe('restore');
    } finally {
      await ctx.cleanup();
    }
  });

  it('drops an edit when the turn is stopped and marks the message interrupted', async () => {
    const ctx = await createTestApp();
    try {
      await populateTestProfile(ctx.app);
      const created = await ctx.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: { rawJobText: JOB_TEXT }
      });
      const id = created.json().id as string;
      await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/propose`, payload: {} });

      // A service over the same database, with a model call the user stops.
      const controller = new AbortController();
      const answer = vi.mocked(ctx.deepseek.chatEdit).getMockImplementation()!;
      const deepseek = {
        ...ctx.deepseek,
        chatEdit: vi.fn(async (...args: Parameters<typeof answer>) => {
          controller.abort();
          return answer(...args);
        })
      };
      const applications = new ApplicationService({
        db: ctx.db,
        config: ctx.config,
        scraper: ctx.scraper,
        deepseek
      });
      const chat = new ChatService({ db: ctx.db, deepseek, applications });
      const events: ChatTurnEvent[] = [];
      await chat.runTurn(
        id,
        { text: 'encurte o resumo', intent: 'edit', references: [] },
        (event) => events.push(event),
        controller.signal
      );

      const stored = chat.getThread(id);
      expect(stored.messages).toEqual([
        expect.objectContaining({ role: 'user', status: 'interrupted' })
      ]);
      expect(stored.checkpoints.map(({ origin }) => origin)).toEqual(['initial']);
      expect(applications.getById(id).tailoringPlan?.summary.finalText).not.toBe(
        'Resumo encurtado.'
      );
      expect(events.some(({ type }) => type === 'done')).toBe(false);
    } finally {
      await ctx.cleanup();
    }
  });

  it('cancels the provider request when the turn is stopped, so the chat is free again', async () => {
    const ctx = await createTestApp();
    try {
      await populateTestProfile(ctx.app);
      const created = await ctx.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: { rawJobText: JOB_TEXT }
      });
      const id = created.json().id as string;
      await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/propose`, payload: {} });

      // A provider that never answers: only the stop signal ends the request.
      const create = vi.fn(
        (_request: unknown, { signal }: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) =>
            signal.addEventListener('abort', () => reject(new Error('aborted')))
          )
      );
      const provider = new DeepSeekService({
        getApiKey: () => 'sk-test',
        baseUrls: { deepseek: 'http://deepseek.test', openai: 'http://openai.test' },
        clientFactory: () =>
          ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>
      });
      const chat = new ChatService({
        db: ctx.db,
        deepseek: provider,
        applications: new ApplicationService({
          db: ctx.db,
          config: ctx.config,
          scraper: ctx.scraper,
          deepseek: provider
        })
      });
      const controller = new AbortController();
      const running = chat.runTurn(
        id,
        { text: 'encurte o resumo', intent: 'edit', references: [] },
        () => {},
        controller.signal
      );
      await vi.waitFor(() => expect(create).toHaveBeenCalled());
      controller.abort();
      await running;

      expect(create).toHaveBeenCalledTimes(1);
      expect(() => chat.assertIdle(id)).not.toThrow();
      expect(chat.getThread(id).messages.map(({ status }) => status)).toEqual(['interrupted']);
    } finally {
      await ctx.cleanup();
    }
  });

  it('stores no answer when the turn is stopped while the answer is polished', async () => {
    const ctx = await createTestApp();
    try {
      await populateTestProfile(ctx.app);
      const created = await ctx.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: { rawJobText: JOB_TEXT }
      });
      const id = created.json().id as string;
      await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/assess`, payload: {} });
      const questions = await ctx.app.inject({
        method: 'POST',
        url: `/api/applications/${id}/evidence-questions`,
        payload: {}
      });
      const questionId = questions.json().evidenceQuestions.questions[0].id as string;

      const controller = new AbortController();
      const deepseek = {
        ...ctx.deepseek,
        polishEvidenceAnswer: vi.fn(async () => {
          controller.abort();
          throw new Error('aborted');
        })
      };
      const applications = new ApplicationService({
        db: ctx.db,
        config: ctx.config,
        scraper: ctx.scraper,
        deepseek
      });
      const chat = new ChatService({ db: ctx.db, deepseek, applications });
      await chat.runTurn(
        id,
        {
          text: '',
          command: 'proceed',
          answers: [{ questionId, answer: 'Usei Docker.' }],
          references: []
        },
        () => {},
        controller.signal
      );

      expect(deepseek.polishEvidenceAnswer).toHaveBeenCalled();
      const stored = applications.getById(id).evidenceQuestions!.questions;
      expect(stored.every(({ answer }) => answer === '')).toBe(true);
    } finally {
      await ctx.cleanup();
    }
  });

  /** A service over the test database, with some AI steps replaced. */
  function chatWith(ctx: TestAppContext, steps: Partial<DeepSeekClientInterface>) {
    const deepseek = { ...ctx.deepseek, ...steps };
    const applications = new ApplicationService({
      db: ctx.db,
      config: ctx.config,
      scraper: ctx.scraper,
      deepseek
    });
    return { applications, chat: new ChatService({ db: ctx.db, deepseek, applications }) };
  }

  async function drafted(ctx: TestAppContext): Promise<string> {
    await populateTestProfile(ctx.app);
    const payload = { rawJobText: JOB_TEXT };
    const created = await ctx.app.inject({ method: 'POST', url: '/api/applications', payload });
    const id = created.json().id as string;
    await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/propose`, payload: {} });
    return id;
  }

  it('leaves no application behind when stopped during the first analysis', async () => {
    const ctx = await createTestApp();
    try {
      const controller = new AbortController();
      const analyze = vi.mocked(ctx.deepseek.analyzeJob).getMockImplementation()!;
      const { chat, applications } = chatWith(ctx, {
        analyzeJob: async (...args) => {
          controller.abort();
          return analyze(...args);
        }
      });
      const events: ChatTurnEvent[] = [];
      await chat.startApplication(
        { text: JOB_TEXT, references: [] },
        (event) => events.push(event),
        controller.signal
      );
      expect(events.map(({ type }) => type)).toEqual(['status']);
      expect(applications.list()).toEqual([]);
    } finally {
      await ctx.cleanup();
    }
  });

  it('skips the analysis when stopped while the link is read', async () => {
    const ctx = await createTestApp();
    try {
      const controller = new AbortController();
      vi.spyOn(ctx.scraper, 'scrapeUrl').mockImplementation(async () => {
        controller.abort();
        return { ok: true, text: JOB_TEXT } as Awaited<ReturnType<typeof ctx.scraper.scrapeUrl>>;
      });
      const { chat, applications } = chatWith(ctx, {});
      await chat.startApplication(
        { text: 'https://example.com/vaga', references: [] },
        () => {},
        controller.signal
      );
      expect(ctx.deepseek.analyzeJob).not.toHaveBeenCalled();
      expect(applications.list()).toEqual([]);
    } finally {
      await ctx.cleanup();
    }
  });

  it('offers to send again a message the server never answered, but not a running one', async () => {
    const ctx = await createTestApp();
    try {
      await populateTestProfile(ctx.app);
      const statuses: string[][] = [];
      const answer = vi.mocked(ctx.deepseek.chatQuestion).getMockImplementation()!;
      const { chat } = chatWith(ctx, {
        chatQuestion: async (...args) => {
          statuses.push(chat.getThread(id).messages.map(({ status }) => status));
          return answer(...args);
        }
      });
      const id = await drafted(ctx);
      insertMessage(ctx.db, id, { role: 'user', text: 'Oi?', request: { intent: 'question' } });
      for (let i = 0; i < 2; i++) {
        expect(chat.getThread(id).messages.map(({ status }) => status)).toEqual(['interrupted']);
      }
      await chat.runTurn(
        id,
        { text: '', retry: true, references: [] },
        () => {},
        new AbortController().signal
      );
      expect(statuses).toEqual([['ok']]);
      expect(chat.getThread(id).messages.map(({ status }) => status)).toEqual(['ok', 'ok']);
    } finally {
      await ctx.cleanup();
    }
  });

  it('does not overwrite a plan that changed during an edit or the first draft', async () => {
    const ctx = await createTestApp();
    try {
      const id = await drafted(ctx);
      const change = (summary: string) => {
        const plan = applications.getById(id).tailoringPlan ?? draftedPlan;
        applications.saveTailoringPlan(id, {
          ...plan,
          summary: { ...plan.summary, finalText: summary }
        });
      };
      const edit = vi.mocked(ctx.deepseek.chatEdit).getMockImplementation()!;
      const propose = vi.mocked(ctx.deepseek.proposeTailoring).getMockImplementation()!;
      const { chat, applications } = chatWith(ctx, {
        chatEdit: async (...args) => {
          change('Mudou no meio.');
          return edit(...args);
        },
        proposeTailoring: async (...args) => {
          change('Mudou no rascunho.');
          return propose(...args);
        }
      });
      const draftedPlan = applications.getById(id).tailoringPlan!;
      const run = async (input: Parameters<ChatService['runTurn']>[1]) => {
        const events: ChatTurnEvent[] = [];
        await chat.runTurn(id, input, (event) => events.push(event), new AbortController().signal);
        return cardsOf(messagesOf(events), 'error');
      };
      const refused = [
        { kind: 'error', message: expect.stringContaining('mudou enquanto a IA'), retryable: true }
      ];

      expect(await run({ text: 'encurte', intent: 'edit', references: [] })).toEqual(refused);
      expect(applications.getById(id).tailoringPlan?.summary.finalText).toBe('Mudou no meio.');

      updateById(ctx.db, id, { tailoringPlanJson: null });
      expect(await run({ text: '', command: 'proceed', references: [] })).toEqual(refused);
      expect(applications.getById(id).tailoringPlan?.summary.finalText).toBe('Mudou no rascunho.');
    } finally {
      await ctx.cleanup();
    }
  });
});
