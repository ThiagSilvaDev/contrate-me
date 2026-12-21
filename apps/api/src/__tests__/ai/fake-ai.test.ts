import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { applicationStage } from '@contrate-me/shared';
import type {
  ApplicationSummary,
  ChatCard,
  ChatMessage,
  ChatTurnEvent,
  FullProfile,
  ModelChoice
} from '@contrate-me/shared';
import { buildApp } from '../../app.js';
import type { DatabaseHandle } from '../../db/client.js';
import { loadConfig } from '../../config.js';
import { createFakeAi } from '../../dev/fake-ai.js';
import { seedApplications } from '../../dev/seed-applications.js';
import { seedProfile } from '../../dev/seed-profile.js';
import { provisionTestDatabaseUrl, type ProvisionedTestDatabase } from '../test-helpers.js';

const JOB_TEXT = 'Pessoa Desenvolvedora Backend\nBuscamos experiência com TypeScript, Docker e Go.';
const AUTO: ModelChoice = { model: 'auto', reasoning: 'off' };

/** The whole chat against the fake provider, through the real AI client and guards. */
describe('Fake AI server', () => {
  let fakeAi: FastifyInstance;
  let app: FastifyInstance;
  let dbHandle: DatabaseHandle;
  let provisionedDb: ProvisionedTestDatabase;
  let calls: string[];
  let artifactsDir: string;

  beforeEach(async () => {
    calls = [];
    artifactsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-test-'));
    provisionedDb = await provisionTestDatabaseUrl();
    fakeAi = createFakeAi({ slowDelayMs: 0, log: (line) => calls.push(line) });
    const url = await fakeAi.listen({ port: 0, host: '127.0.0.1' });
    ({ app, dbHandle } = await buildApp({
      pdfExporter: async () => ({ buffer: Buffer.from('%PDF-1.4'), pageCount: 1 }),
      config: {
        ...loadConfig(),
        databaseUrl: provisionedDb.url,
        artifactsDir,
        deepseekApiKey: 'fake',
        deepseekBaseUrl: `${url}/deepseek`,
        openaiApiKey: 'fake',
        openaiBaseUrl: `${url}/openai`
      }
    }));
    await app.ready();
    await seedProfile(app);
  });

  afterEach(async () => {
    await app.close();
    await provisionedDb.drop();
    await fakeAi.close();
    await fs.rm(artifactsDir, { recursive: true, force: true });
  });

  async function send(url: string, payload: object): Promise<ChatMessage[]> {
    const res = await app.inject({ method: 'POST', url, payload: { ...AUTO, ...payload } });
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

  it('seeds a profile with every field filled', async () => {
    const profile = (await app.inject({ method: 'GET', url: '/api/profile' })).json<FullProfile>();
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
      (await app.inject({ method: 'GET', url: '/api/applications' })).json<ApplicationSummary[]>();
    await seedApplications(app, dbHandle);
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
        'rejected',
        'no_response',
        'withdrawn'
      ])
    );
    await seedApplications(app, dbHandle);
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

  it.each([
    ['uma certificação', 'certifications'],
    ['um idioma', 'languages'],
    ['uma formação', 'educations']
  ])('hides %s when asked', async (item, itemId) => {
    const chat = await start();
    await send(chat, { command: 'proceed' });
    const edited = await send(chat, { text: `Oculte ${item}`, intent: 'edit' });
    expect(cards(edited, 'changes')[0]!.changes).toEqual([
      expect.objectContaining({ itemId, scope: 'selection' })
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

  it('fails once with /erro, so a retry works, and always with /invalido', async () => {
    const chat = await start();
    expect(cards(await send(chat, { text: '/erro', intent: 'question' }), 'error')).toHaveLength(1);
    expect(cards(await send(chat, { retry: true }), 'error')).toEqual([]);
    expect(
      cards(await send(chat, { text: '/invalido', intent: 'question' }), 'error')
    ).toHaveLength(1);
  });
});
