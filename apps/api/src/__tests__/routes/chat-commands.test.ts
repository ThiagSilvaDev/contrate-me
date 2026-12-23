import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEditResult } from '../../services/ai/index.js';
import { getAiContext } from '../../services/ai/ai-context.js';
import {
  cardsOf,
  createApplication,
  JOB_TEXT,
  messagesOf,
  runTurn,
  startApplication,
  threadOf
} from '../chat-helpers.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

let ctx: TestAppContext;

beforeEach(async () => {
  ctx = await createTestApp();
  await populateTestProfile(ctx.app);
});

afterEach(async () => {
  await ctx.cleanup();
});

/** Runs a turn on an application and returns the messages it added. */
const send = async (id: string, payload: object) =>
  messagesOf(await runTurn(ctx.app, `/api/applications/${id}/chat`, payload));

/** What the model answers to the next edit. */
function nextEdit(result: Partial<ChatEditResult>): void {
  vi.mocked(ctx.ai.chatEdit).mockResolvedValueOnce({
    action: 'edit',
    reply: 'Resposta.',
    rejections: [],
    answers: [],
    focus: {},
    ...result
  });
}

describe('An edit request', () => {
  let id: string;
  const edit = (text = 'melhore o resumo') => send(id, { text, intent: 'edit' });

  beforeEach(async () => {
    id = await createApplication(ctx.app);
    await ctx.applications.assessFit(id, {});
    await ctx.applications.generateEvidenceQuestions(id, {});
    await propose(ctx.applications, id);
  });

  it('says that nothing changed, and why, when the guard refused every rewrite', async () => {
    const before = await threadOf(ctx.app, id);
    const { tailoringPlan } = await ctx.applications.getById(id);
    nextEdit({
      reply: 'Tentei melhorar.',
      rejections: [
        { id: 'summary', reason: 'number', values: ['40%', '3'] },
        { id: 'summary', reason: 'term', values: ['Go'] },
        { id: tailoringPlan!.experiences[0]!.bullets[0]!.id, reason: 'length', limit: 300 }
      ]
    });
    const [, reply, note] = await edit();
    expect(reply!.text).toBe(
      'Tentei melhorar. Não apliquei: Resumo (Números sem fonte no perfil: 40%, 3.); ' +
        'Engenheira Full-Stack · Acme Tech (Mais longo que 300 caracteres.)'
    );
    expect(note).toMatchObject({
      role: 'note',
      text: 'Nenhuma alteração foi aplicada ao currículo.'
    });
    expect((await threadOf(ctx.app, id)).checkpoints).toEqual(before.checkpoints);
    expect((await ctx.applications.getById(id)).tailoringPlan).toEqual(tailoringPlan);
  });

  it('shows the refused parts next to the ones it applied', async () => {
    const { tailoringPlan } = await ctx.applications.getById(id);
    const next = structuredClone(tailoringPlan!);
    next.summary.finalText = 'Resumo novo.';
    nextEdit({
      plan: next,
      rejections: [{ id: 'headline', reason: 'term', values: ['Kubernetes'] }]
    });
    const [card] = cardsOf(await edit(), 'changes');
    expect(card).toMatchObject({
      changes: [{ itemId: 'summary', after: 'Resumo novo.' }],
      rejected: [{ label: 'Título', reason: 'Termo sem fonte no perfil: Kubernetes.' }]
    });
  });

  it('only answers when the model has nothing to change, still keeping what the user told', async () => {
    const before = await threadOf(ctx.app, id);
    nextEdit({
      action: 'answer',
      reply: 'Falta evidência.',
      answers: [{ questionId: 'question-1', answer: 'Usei Docker.' }]
    });
    const [, reply] = await edit('Usei Docker.');
    expect(reply).toMatchObject({ role: 'assistant', text: 'Falta evidência.' });
    expect(cardsOf([reply!], 'profile_suggestion')).toHaveLength(1);
    expect((await threadOf(ctx.app, id)).checkpoints).toEqual(before.checkpoints);
    const { evidenceQuestions } = await ctx.applications.getById(id);
    expect(evidenceQuestions!.questions[0]!.answer).toBe('Usei Docker.');
  });

  it('ignores ids the model made up, and stores the focus of a real requirement', async () => {
    nextEdit({
      action: 'answer',
      answers: [{ questionId: 'question-99', answer: 'Inventada.' }],
      focus: { 'requirement-2': 'ignore', 'requirement-99': 'highlight' }
    });
    const messages = await edit();
    expect(messages.map(({ status }) => status)).toEqual(['ok', 'ok']);
    expect(ctx.ai.polishEvidenceAnswer).not.toHaveBeenCalled();
    const { fitAssessment } = await ctx.applications.getById(id);
    expect(fitAssessment!.requirements.map((item) => [item.id, item.focus])).toEqual([
      ['requirement-1', 'normal'],
      ['requirement-2', 'ignore']
    ]);
  });

  it('names the version after the request, shortened to one line', async () => {
    await edit(`encurte\n  o resumo ${'bastante '.repeat(20)}`);
    const { label } = (await threadOf(ctx.app, id)).checkpoints.at(-1)!;
    expect(label).toMatch(/^encurte o resumo bastante .*…$/);
    expect(label).toHaveLength(58);
  });
});

describe('The stages of a new application', () => {
  it('writes the draft at once when there is nothing to ask', async () => {
    vi.mocked(ctx.ai.askEvidenceQuestions).mockResolvedValueOnce([]);
    const { events } = await startApplication(ctx.app);
    const messages = messagesOf(events);
    expect(cardsOf(messages, 'questions')).toEqual([]);
    expect(cardsOf(messages, 'changes')).toEqual([expect.objectContaining({ draft: true })]);
  });

  it('goes on from the diagnosis of an application made before the chat', async () => {
    const id = await createApplication(ctx.app);
    await ctx.applications.assessFit(id, {});
    const messages = await send(id, { command: 'continue' });
    expect(messages[0]).toMatchObject({
      text: 'Li a vaga de Engenheiro Full-Stack na Empresa Teste.',
      cards: [{ kind: 'job' }, { kind: 'fit' }]
    });
    expect(ctx.ai.assessFit).toHaveBeenCalledTimes(1);
    expect(cardsOf(messages, 'questions')).toHaveLength(1);
  });

  it('points to the draft of one that already had it, without asking or writing again', async () => {
    const id = await createApplication(ctx.app);
    await ctx.applications.assessFit(id, {});
    await propose(ctx.applications, id);
    const messages = await send(id, { command: 'continue' });
    expect(messages.map(({ text }) => text)).toEqual([
      expect.stringContaining('O rascunho desta candidatura está ao lado.')
    ]);
    expect(ctx.ai.askEvidenceQuestions).not.toHaveBeenCalled();
    expect(ctx.ai.proposeTailoring).toHaveBeenCalledTimes(1);
  });

  it('drafts after a new job text that leaves nothing to ask', async () => {
    const { id } = await startApplication(ctx.app);
    vi.mocked(ctx.ai.askEvidenceQuestions).mockResolvedValueOnce([]);
    const messages = await send(id, { command: 'reanalyze', jobText: `${JOB_TEXT} Com Go.` });
    expect(cardsOf(messages, 'questions')).toEqual([]);
    expect(cardsOf(messages, 'changes')).toHaveLength(1);
  });

  it('asks for the text of the job when the first message has none', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications/chat',
      payload: { command: 'proceed' }
    });
    expect(res.statusCode).toBe(400);
    expect(ctx.ai.analyzeJob).not.toHaveBeenCalled();
    expect((await ctx.app.inject({ method: 'GET', url: '/api/applications' })).json()).toEqual([]);
  });
});

describe('Asking for more questions', () => {
  it('says so when there is nothing else worth asking', async () => {
    const { id } = await startApplication(ctx.app);
    vi.mocked(ctx.ai.askEvidenceQuestions).mockResolvedValueOnce([]);
    const messages = await send(id, { command: 'ask_questions' });
    expect(messages.at(-1)!.text).toMatch(/^Não encontrei mais perguntas úteis/);
    expect(cardsOf(messages, 'questions')).toEqual([]);
  });

  it('diagnoses the job first when that was never done', async () => {
    const id = await createApplication(ctx.app);
    const messages = await send(id, { command: 'ask_questions' });
    expect(cardsOf(messages, 'fit')).toHaveLength(1);
    expect(cardsOf(messages, 'questions')).toHaveLength(1);
  });

  it('leaves out the ones already answered', async () => {
    const { id } = await startApplication(ctx.app);
    await ctx.applications.saveEvidenceAnswer(id, 'question-1', 'Sim.');
    const [card] = cardsOf(await send(id, { command: 'ask_questions' }), 'questions');
    expect(card!.questions.map((question) => question.id)).toEqual(['question-2']);
  });
});

describe('Answers to the questions', () => {
  it('offers nothing for the profile when the answer has no fact in it', async () => {
    const { id } = await startApplication(ctx.app);
    vi.mocked(ctx.ai.polishEvidenceAnswer).mockResolvedValueOnce({
      kind: 'none',
      text: '',
      note: 'Sem fato.',
      createdAt: '2026-01-01T00:00:00.000Z'
    });
    const messages = await send(id, {
      command: 'proceed',
      answers: [{ questionId: 'question-1', answer: 'Não sei.' }]
    });
    expect(cardsOf(messages, 'profile_suggestion')).toEqual([]);
    expect(cardsOf(messages, 'changes')).toHaveLength(1);
  });

  it('refuses an experience told for a requirement of an older diagnosis', async () => {
    const { id } = await startApplication(ctx.app);
    const before = await threadOf(ctx.app, id);
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat`,
      payload: {
        command: 'add_evidence',
        evidence: { requirementId: 'requirement-99', answer: 'Usei por 3 anos.' }
      }
    });
    expect([res.statusCode, res.json().error]).toEqual([
      409,
      'O diagnóstico mudou. Abra a aba Vaga e tente de novo.'
    ]);
    expect(await threadOf(ctx.app, id)).toEqual(before);
  });
});

describe('Warnings about the monthly limit', () => {
  it('come once per turn and say whose limit it is', async () => {
    const id = await createApplication(ctx.app);
    const assess = vi.mocked(ctx.ai.assessFit).getMockImplementation()!;
    vi.mocked(ctx.ai.assessFit).mockImplementationOnce(async (...args) => {
      const warning = { ratio: 0.996, spentMicros: 996_000, limitMicros: 1_000_000 };
      getAiContext().onBudgetWarning?.({ scope: 'user', ...warning });
      getAiContext().onBudgetWarning?.({ scope: 'app', ...warning });
      return assess(...args);
    });
    const events = await runTurn(ctx.app, `/api/applications/${id}/chat`, {
      command: 'reassess'
    });
    const warnings = events.filter(
      (event) => event.type === 'status' && event.stage === 'budget_warning'
    );
    // Never "100%": the limit was not reached yet.
    expect(warnings).toEqual([
      expect.objectContaining({
        message: 'Atenção: você já usou 99% do seu limite mensal de IA.'
      })
    ]);
  });
});
