import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { applicationStage } from '@vitfolio/shared';
import type {
  ApplicationSummary,
  BulletSuggestions,
  ChatCard,
  ChatMessage,
  ChatTurnEvent,
  FullProfile,
  ModelChoice,
  ProfileImportDraft
} from '@vitfolio/shared';
import { buildApp } from '../../app.js';
import type { DatabaseHandle } from '../../db/client.js';
import { createFakeAi } from '../../dev/fake-ai.js';
import { seedApplications } from '../../dev/seed-applications.js';
import { CodeInbox, signIn, type ApiClient } from '../../dev/sign-in.js';
import { grantAccess, updateAccess } from '../../repositories/access-repository.js';
import { MAX_PARALLEL_STEPS } from '../../services/ai/budget-guard.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import { seedProfile } from '../../dev/seed-profile.js';
import { CV_TEXT } from '../cv-fixture.js';
import {
  provisionTestDatabaseUrl,
  TEST_ADMIN_EMAIL,
  TEST_APP_URL,
  testConfig,
  type ProvisionedTestDatabase
} from '../test-helpers.js';

const JOB_TEXT = 'Pessoa Desenvolvedora Backend\nBuscamos experiência com TypeScript, Docker e Go.';
const AUTO: ModelChoice = { model: 'auto', reasoning: 'off' };

/** The whole chat against the fake provider, through the real AI admin and guards. */
describe('Fake AI server', () => {
  let fakeAi: FastifyInstance;
  let app: FastifyInstance;
  let admin: ApiClient;
  let inbox: CodeInbox;
  let dbHandle: DatabaseHandle;
  let provisionedDb: ProvisionedTestDatabase;
  let calls: string[];
  let artifactsDir: string;
  /** Holds each request to the fake provider for as long as a test wants. */
  let slowDown: () => Promise<void>;
  /** Sees what each request takes to the provider. */
  let readRequest: (body: unknown) => void;

  beforeEach(async () => {
    calls = [];
    artifactsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vitfolio-test-'));
    provisionedDb = await provisionTestDatabaseUrl();
    fakeAi = createFakeAi({ slowDelayMs: 0, log: (line) => calls.push(line) });
    slowDown = async () => {};
    readRequest = () => {};
    fakeAi.addHook('preHandler', async ({ body }) => {
      readRequest(body);
      await slowDown();
    });
    const url = await fakeAi.listen({ port: 0, host: '127.0.0.1' });
    inbox = new CodeInbox();
    ({ app, dbHandle } = await buildApp({
      email: inbox,
      pdfExporter: async () => ({ buffer: Buffer.from('%PDF-1.4'), pageCount: 1 }),
      config: {
        ...testConfig(),
        databaseUrl: provisionedDb.url,
        artifactsDir,
        deepseekApiKey: 'fake',
        deepseekBaseUrl: `${url}/deepseek`,
        openaiApiKey: 'fake',
        openaiBaseUrl: `${url}/openai`
      }
    }));
    await app.ready();
    admin = await signIn(app, inbox, { email: TEST_ADMIN_EMAIL, appUrl: TEST_APP_URL });
    await seedProfile(admin);
  });

  afterEach(async () => {
    await app.close();
    await provisionedDb.drop();
    await fakeAi.close();
    await fs.rm(artifactsDir, { recursive: true, force: true });
  });

  async function send(url: string, payload: object): Promise<ChatMessage[]> {
    const res = await admin.inject({ method: 'POST', url, payload: { ...AUTO, ...payload } });
    expect(res.statusCode).toBe(200);
    const events = res.body
      .split('\n\n')
      .filter((chunk) => chunk.trim().startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.trim().slice('data: '.length)) as ChatTurnEvent);
    return events.flatMap((event) => (event.type === 'message' ? [event.message] : []));
  }

  const cards = <K extends ChatCard['kind']>(messages: ChatMessage[], kind: K) =>
    messages.flatMap((message) =>
      message.cards.filter((card): card is Extract<ChatCard, { kind: K }> => card.kind === kind)
    );

  async function start(): Promise<string> {
    const messages = await send('/api/applications/chat', { text: JOB_TEXT });
    expect(cards(messages, 'error')).toEqual([]);
    expect(cards(messages, 'questions')).toHaveLength(1);
    return `/api/applications/${messages[0]!.applicationId}/chat`;
  }

  it('imports a CV without sending personal data to the provider', async () => {
    const sent: string[] = [];
    readRequest = (body) => sent.push(JSON.stringify(body));
    const draft = async (text: string) =>
      await admin.inject({ method: 'POST', url: '/api/profile/import/draft', payload: { text } });

    const res = await draft(CV_TEXT);
    expect(res.statusCode).toBe(200);
    const { basics, experiences, projects } = res.json<ProfileImportDraft>();
    expect(basics).toMatchObject({ fullName: 'Bruno Lima Castro', email: 'bruno@exemplo.com' });
    expect(experiences.map(({ company }) => company)).toEqual(['Acme Tech', 'Beta Sistemas']);
    expect(projects[0]).toMatchObject({ repoUrl: 'https://github.com/brunolc/rotas' });
    expect(calls).toEqual(['[fake-ai] importProfile → deepseek-flash (off)']);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Reduziu o tempo');
    expect(sent[0]).not.toMatch(/bruno|castro|exemplo\.com|98765|123\.456|51020|github\.com/i);

    const invented = (await draft(`${CV_TEXT}\n/inventar`)).json<ProfileImportDraft>();
    expect(invented.leftOut).toEqual(['Blockchain']);
    expect(invented.experiences[0]!.bullets.at(-1)!.unverified).toContain('87%');

    // An error of the provider is explained, and trying again works.
    const failed = await draft(`${CV_TEXT}\n/erro`);
    expect(failed.statusCode).toBeGreaterThanOrEqual(400);
    expect(failed.body).not.toContain('Acme');
    expect((await draft(`${CV_TEXT}\n/erro`)).statusCode).toBe(200);
  });

  it('stops the AI for a member over their limit, and only for them', async () => {
    const email = 'bruno@exemplo.com';
    const { id } = await grantAccess(dbHandle.db, email, 'member');
    await updateAccess(dbHandle.db, id, { limit: { kind: 'custom', usd: 1 } });
    const member = await signIn(app, inbox, { email, appUrl: TEST_APP_URL });
    const ask = async (who: ApiClient) =>
      (
        await who.inject({
          method: 'POST',
          url: '/api/applications/chat',
          payload: { ...AUTO, text: JOB_TEXT }
        })
      ).body;
    const { id: userId } = (await member.inject({ method: 'GET', url: '/api/session' })).json();
    await insertAiCall(dbHandle.db, {
      id: 'spent',
      userId,
      createdAt: new Date().toISOString(),
      step: 'analyzeJob',
      provider: 'deepseek',
      model: 'deepseek-flash',
      reasoning: 'off',
      attempt: 1,
      outcome: 'accepted',
      durationMs: 1,
      estCostMicros: 1_000_000
    });
    const before = calls.length;
    expect(await ask(member)).toContain('Você atingiu o seu limite mensal de IA.');
    expect(calls).toHaveLength(before);
    expect(await ask(admin)).not.toContain('BUDGET_EXCEEDED');
  });

  it('runs only a few AI steps of one person at a time', async () => {
    let running = 0;
    let most = 0;
    slowDown = async () => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 30));
      running -= 1;
    };
    const asks = Array.from({ length: 8 }, () =>
      admin.inject({
        method: 'POST',
        url: '/api/applications/chat',
        payload: { ...AUTO, text: JOB_TEXT }
      })
    );
    for (const answer of await Promise.all(asks)) {
      expect(answer.body).not.toContain('"kind":"error"');
    }
    expect(most).toBe(MAX_PARALLEL_STEPS);
  });

  it('seeds a profile with every field filled', async () => {
    const profile = (
      await admin.inject({ method: 'GET', url: '/api/profile' })
    ).json<FullProfile>();
    const empty: string[] = [];
    const visit = (value: unknown, path: string) => {
      if (value === '' || value === null || (Array.isArray(value) && !value.length)) {
        empty.push(path);
      } else if (typeof value === 'object') {
        for (const [key, item] of Object.entries(value as object)) visit(item, `${path}.${key}`);
      }
    };
    visit(profile, 'profile');
    // Only what is still going on has no end date.
    expect(empty).toEqual(['profile.experiences.0.endDate', 'profile.projects.0.endDate']);
  });

  it('seeds sample applications for every stage, once', async () => {
    const list = async () =>
      (await admin.inject({ method: 'GET', url: '/api/applications' })).json<
        ApplicationSummary[]
      >();
    await seedApplications(admin, dbHandle);
    const seeded = await list();
    expect(new Set(seeded.map(applicationStage))).toEqual(
      new Set([
        'analyzed',
        'reviewing',
        'ready',
        'submitted',
        'responded',
        'interview',
        'offer',
        'accepted',
        'rejected',
        'no_response',
        'withdrawn'
      ])
    );
    await seedApplications(admin, dbHandle);
    expect(await list()).toHaveLength(seeded.length);
  });

  it('runs the job, an answer, the draft and edits with the automatic models', async () => {
    const chat = await start();
    const answered = await send(chat, {
      command: 'proceed',
      answers: [{ questionId: 'question-1', answer: 'Usei Docker para publicar as APIs.' }]
    });
    expect(cards(answered, 'profile_suggestion')).toHaveLength(1);
    const drafted = cards(answered, 'changes')[0]!;
    expect(new Set(drafted.changes.map(({ scope }) => scope))).toEqual(
      new Set(['headline', 'summary', 'record', 'bullet', 'order', 'skills'])
    );
    expect(drafted.rejected).toEqual([]);
    const sources = drafted.changes.find(({ scope }) => scope === 'summary')?.sources ?? [];
    expect(sources.map(({ label }) => label)).toEqual([
      'Perfil mestre',
      expect.stringContaining('Habilidades: '),
      expect.stringContaining('Sua resposta: ')
    ]);

    for (const text of ['Deixe o currículo em 1 página.', 'oculte um item']) {
      const edited = cards(await send(chat, { text, intent: 'edit' }), 'changes')[0]!;
      expect(edited.changes).toHaveLength(1);
      expect(edited.rejected).toEqual([]);
    }

    expect(calls).toEqual([
      '[fake-ai] analyzeJob → deepseek-flash (off)',
      '[fake-ai] assessFit → gpt-6.2-sol (medium)',
      '[fake-ai] askEvidenceQuestions → deepseek-flash (high)',
      '[fake-ai] polishEvidenceAnswer → deepseek-flash (low)',
      '[fake-ai] proposeTailoring → gpt-6.2-sol (high)',
      '[fake-ai] chatEdit → deepseek-flash (high)',
      '[fake-ai] chatEdit → deepseek-flash (high)'
    ]);
  });

  it('analyzes a corrected job text', async () => {
    const chat = await start();
    const messages = await send(chat, {
      command: 'reanalyze',
      jobText: `${JOB_TEXT} Também pedimos Kafka e Angular.`
    });
    expect(cards(messages, 'error')).toEqual([]);
    expect(cards(messages, 'job')[0]!.analysis.technologies).toContain('Kafka');
    expect(cards(messages, 'fit')).toHaveLength(1);
    expect(cards(messages, 'questions')).toHaveLength(1);
  });

  it('offers a change asked as a question, and declines other topics', async () => {
    const chat = await start();
    await send(chat, { command: 'proceed' });
    const asked = await send(chat, { text: 'Oculte um item', intent: 'question' });
    expect(cards(asked, 'changes')).toEqual([]);
    expect(cards(asked, 'edit_suggestion')).toEqual([
      expect.objectContaining({ instruction: 'Oculte um item' })
    ]);
    const declined = await send(chat, { text: 'Quem ganhou no futebol?', intent: 'question' });
    expect(declined.at(-1)!.text).toContain('só ajudo com a vaga');
  });

  it('hides an item when asked', async () => {
    const chat = await start();
    await send(chat, { command: 'proceed' });
    const edited = await send(chat, { text: 'Oculte uma certificação', intent: 'edit' });
    expect(cards(edited, 'changes')[0]!.changes).toEqual([
      expect.objectContaining({ itemId: 'certifications', scope: 'selection' })
    ]);
  });

  it('shows applied and refused changes of the same edit', async () => {
    const chat = await start();
    await send(chat, { command: 'proceed' });
    const messages = await send(chat, { text: 'Deixe mais impressionante.', intent: 'edit' });
    const edited = cards(messages, 'changes')[0]!;
    expect(edited.changes).toHaveLength(1);
    expect(edited.rejected).toHaveLength(1);
  });

  it('improves bullets from the draft, the notes and the answers', async () => {
    const ask = async (input: object) => {
      const res = await admin.inject({
        method: 'POST',
        url: '/api/profile/bullet-suggestions',
        payload: input
      });
      expect(res.statusCode).toBe(200);
      return res.json<BulletSuggestions>();
    };
    const record = {
      kind: 'experience',
      company: 'Padaria Sol',
      bullets: [{ key: 'b1', content: 'Fui responsável por fechar o caixa.' }]
    };
    const first = await ask({ record, notes: 'Organizei o estoque com 2 colegas.' });
    expect(first.suggestions).toMatchObject([
      { bulletKey: 'b1', text: 'Fechar o caixa, na Padaria Sol.' },
      { text: 'Organizei o estoque com 2 colegas.' }
    ]);
    expect(first.questions).toHaveLength(3);
    expect(calls).toEqual(['[fake-ai] improveBullets → deepseek-flash (off)']);

    const { question } = first.questions[0]!;
    const second = await ask({ record, answers: [{ question, answer: 'Os donos da padaria.' }] });
    expect(second.suggestions.at(-1)!.text).toBe('Os donos da padaria.');
    expect(second.questions.map((item) => item.question)).not.toContain(question);
  });

  it('shows how the guard refuses an invented result', async () => {
    const res = await admin.inject({
      method: 'POST',
      url: '/api/profile/bullet-suggestions',
      payload: { record: { kind: 'project' }, notes: 'Quero algo impressionante sobre o site.' }
    });
    expect(res.json<BulletSuggestions>().suggestions).toHaveLength(1);
    expect(res.body).not.toContain('80%');
    // The first answer and the retry.
    expect(calls).toHaveLength(2);
  });

  it('fails once with /erro, so a retry works, and always with /invalido', async () => {
    const chat = await start();
    expect(cards(await send(chat, { text: '/erro', intent: 'question' }), 'error')).toHaveLength(1);
    expect(cards(await send(chat, { retry: true }), 'error')).toEqual([]);
    expect(
      cards(await send(chat, { text: '/invalido', intent: 'question' }), 'error')
    ).toHaveLength(1);
  });
});
