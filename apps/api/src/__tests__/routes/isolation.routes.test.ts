import type { InjectOptions } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_TRACKING,
  type ApplicationDetail,
  type ChatThread,
  type FullProfile
} from '@vitfolio/shared';
import type { ApiClient } from '../../dev/sign-in.js';
import { insertAiCall } from '../../repositories/ai-usage-repository.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  routesOf,
  type TestAppContext
} from '../test-helpers.js';

const JOB_TEXT = 'Vaga SEGREDO-DA-MARINA para pessoa engenheira com TypeScript, Node.js e Docker.';
const TURN_ID = '7b0c2f0e-5a0f-4d59-9b1e-0d3f5f1f7a11';
/** Words that only appear in Marina's data. */
const MARINA = /SEGREDO-DA-MARINA|Marina|marina|Acme Tech|USP/;

/** Marina has everything; Bruno is another signed-in user with an application of his own. */
let ctx: TestAppContext;
let marina: ApiClient;
let bruno: ApiClient;
let appId: string;
let brunoAppId: string;
let profile: FullProfile;
let skillId: string;
let thread: ChatThread;
let releaseTurn: () => void;
let runningTurn: Promise<unknown>;

const get = async <T>(client: ApiClient, url: string): Promise<T> =>
  (await client.inject({ method: 'GET', url })).json() as T;
const post = (client: ApiClient, url: string, payload: object) =>
  client.inject({ method: 'POST', url, payload });

async function createApplication(client: ApiClient, rawJobText: string): Promise<string> {
  const res = await post(client, '/api/applications', { rawJobText });
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}

/** Everything stored for Marina, to show that nothing Bruno sent changed it. */
async function storedForMarina() {
  const { db, userId } = ctx;
  const mine = { where: { profile: { userId } }, orderBy: { id: 'asc' } } as const;
  const child = { where: { applicationId: appId }, orderBy: { id: 'asc' } } as const;
  return {
    profile: await db.profile.findMany({ where: { userId } }),
    experiences: await db.experience.findMany({ ...mine, include: { bullets: true } }),
    projects: await db.project.findMany({ ...mine, include: { bullets: true } }),
    educations: await db.education.findMany(mine),
    skills: await db.skillCategory.findMany(mine),
    certifications: await db.certification.findMany(mine),
    languages: await db.language.findMany(mine),
    applications: await db.application.findMany(mine),
    messages: await db.applicationMessage.findMany(child),
    checkpoints: await db.applicationCheckpoint.findMany(child),
    instructionSkills: await db.instructionSkill.findMany({ where: { userId } }),
    settings: await db.userSettings.findMany({ where: { userId } }),
    calls: await db.aiCall.findMany({ where: { userId } })
  };
}

beforeEach(async () => {
  ctx = await createTestApp();
  marina = ctx.app;
  bruno = await ctx.signInAs('bruno@exemplo.com');

  profile = await populateTestProfile(marina);
  appId = await createApplication(marina, JOB_TEXT);
  await ctx.applications.assessFit(appId, {});
  await ctx.applications.generateEvidenceQuestions(appId, {});
  await propose(ctx.applications, appId);
  const chatUrl = `/api/applications/${appId}/chat`;
  await post(marina, chatUrl, { command: 'generate' });
  await post(marina, `${chatUrl}/manual-edit`, { itemId: 'summary', text: 'Resumo da Marina.' });
  const skill = await post(marina, '/api/instruction-skills', {
    content: '---\nname: tom-da-marina\ndescription: Tom\n---\nEscreva como a Marina.'
  });
  skillId = skill.json().id as string;
  await insertAiCall(ctx.db, {
    id: 'call-marina',
    userId: ctx.userId,
    createdAt: new Date().toISOString(),
    applicationId: appId,
    step: 'analyzeJob',
    provider: 'deepseek',
    model: 'deepseek-flash',
    reasoning: 'off',
    attempt: 1,
    outcome: 'accepted',
    durationMs: 1,
    estCostMicros: 4321
  });
  thread = await get<ChatThread>(marina, chatUrl);

  brunoAppId = await createApplication(
    bruno,
    'Vaga de marcenaria para a oficina do bairro, com prática.'
  );

  // A reply of Marina's that is still being written.
  const gate = new Promise<void>((resolve) => (releaseTurn = resolve));
  vi.mocked(ctx.ai.chatQuestion).mockImplementationOnce(async () => {
    await gate;
    return { reply: 'Resposta para a Marina.' };
  });
  runningTurn = post(marina, chatUrl, { text: 'Como ficou?', intent: 'question', turnId: TURN_ID });
  await vi.waitFor(() => expect(ctx.ai.chatQuestion).toHaveBeenCalled());
});

afterEach(async () => {
  releaseTurn();
  await runningTurn;
  await ctx.cleanup();
});

interface Attempt {
  /** Marina's ids, for the parameters of the path. */
  url: string;
  payload?: object;
}

/** One valid request with Marina's ids for every route that takes an id in its path. */
function attempts(): Record<string, Attempt> {
  const application = `/api/applications/${appId}`;
  const [first, last] = [thread.checkpoints[0]!.id, thread.checkpoints.at(-1)!.id];
  const changed = thread.messages.find(({ cards }) =>
    cards.some(({ kind }) => kind === 'changes')
  )!;
  const record = (key: string, id: string, payload: object): Record<string, Attempt> => ({
    [`PUT /api/profile/${key}/:id`]: { url: `/api/profile/${key}/${id}`, payload },
    [`DELETE /api/profile/${key}/:id`]: { url: `/api/profile/${key}/${id}` }
  });
  return {
    // First: a change made after it would no longer let it be undone.
    'POST /api/applications/:id/chat/undo': {
      url: `${application}/chat/undo`,
      payload: { messageId: changed.id }
    },
    'GET /api/applications/:id': { url: application },
    'GET /api/applications/:id/usage': { url: `${application}/usage` },
    'PATCH /api/applications/:id/tracking': {
      url: `${application}/tracking`,
      payload: { status: 'submitted' }
    },
    'PUT /api/applications/:id/tracking': {
      url: `${application}/tracking`,
      payload: { ...EMPTY_TRACKING, submittedAt: '2026-01-01T00:00:00.000Z' }
    },
    'PATCH /api/applications/:id/source': {
      url: `${application}/source`,
      payload: { source: 'gupy' }
    },
    'POST /api/applications/:id/evidence-questions/:questionId/add-to-profile': {
      url: `${application}/evidence-questions/question-1/add-to-profile`,
      payload: { target: 'skill', categoryId: profile.skillCategories[0]!.id, text: 'Invadido' }
    },
    'GET /api/applications/:id/download/docx': { url: `${application}/download/docx` },
    'GET /api/applications/:id/download/pdf': { url: `${application}/download/pdf` },
    'GET /api/applications/:id/chat': { url: `${application}/chat` },
    'POST /api/applications/:id/chat': {
      url: `${application}/chat`,
      payload: { text: 'encurte o resumo', intent: 'edit' }
    },
    'POST /api/applications/:id/chat/manual-items': {
      url: `${application}/chat/manual-items`,
      payload: { visibility: [{ itemId: 'summary', included: false }] }
    },
    'POST /api/applications/:id/chat/manual-edit': {
      url: `${application}/chat/manual-edit`,
      payload: { itemId: 'summary', text: 'Invadido' }
    },
    'POST /api/applications/:id/chat/restore': {
      url: `${application}/chat/restore`,
      payload: { checkpointId: first }
    },
    'GET /api/applications/:id/chat/compare': {
      url: `${application}/chat/compare?from=${first}&to=${last}`
    },
    'PATCH /api/applications/:id/fit/focus': {
      url: `${application}/fit/focus`,
      payload: { requirementId: 'requirement-1', focus: 'highlight' }
    },
    'GET /api/chat/turns/:turnId/events': { url: `/api/chat/turns/${TURN_ID}/events` },
    'POST /api/chat/turns/:turnId/stop': { url: `/api/chat/turns/${TURN_ID}/stop` },
    ...record('experiences', profile.experiences[0]!.id, {
      company: 'Invadida',
      role: 'Dev',
      startDate: '2020'
    }),
    ...record('projects', profile.projects[0]!.id, { name: 'Invadido' }),
    ...record('educations', profile.educations[0]!.id, { institution: 'X', degree: 'Y' }),
    ...record('skills', profile.skillCategories[0]!.id, { name: 'Invadida', skills: ['X'] }),
    ...record('certifications', profile.certifications[0]!.id, { name: 'Invadida' }),
    ...record('languages', profile.languages[0]!.id, { name: 'X', proficiency: 'Y' }),
    'PATCH /api/instruction-skills/:id': {
      url: `/api/instruction-skills/${skillId}`,
      payload: { enabled: false }
    },
    'DELETE /api/instruction-skills/:id': { url: `/api/instruction-skills/${skillId}` },
    // Last: the other requests need it to exist when Marina repeats them.
    'DELETE /api/applications/:id': { url: application }
  };
}

const requestOf = (route: string, { url, payload }: Attempt): InjectOptions => ({
  method: route.split(' ')[0] as 'GET',
  url,
  ...(payload ? { payload } : {})
});

describe('one person and the data of another', () => {
  it('answers 404 on every route that takes an id, and changes nothing', async () => {
    const cases = attempts();
    const withId = routesOf(ctx.server).filter(
      (route) => route.includes('/:') && !route.includes(' /api/admin/')
    );
    // A new route with an id fails here until it has a case above.
    expect(Object.keys(cases).sort()).toEqual(withId.sort());

    const before = await storedForMarina();
    for (const [route, attempt] of Object.entries(cases)) {
      const res = await bruno.inject(requestOf(route, attempt));
      // Stopping may arrive before its turn, so any id is accepted; see the next test.
      const expected = route.endsWith('/stop') ? 200 : 404;
      expect([route, res.statusCode]).toEqual([route, expected]);
      expect(res.body).not.toMatch(MARINA);
    }
    expect(await storedForMarina()).toEqual(before);

    // The same requests work for Marina, so what refused Bruno was not the request itself.
    releaseTurn();
    await runningTurn;
    for (const [route, attempt] of Object.entries(cases)) {
      const res = await marina.inject(requestOf(route, attempt));
      expect([route, res.statusCode < 300, res.body]).toEqual([route, true, res.body]);
    }
  });

  it('cannot stop, follow or see a running turn', async () => {
    expect((await post(bruno, `/api/chat/turns/${TURN_ID}/stop`, {})).statusCode).toBe(200);
    expect((await get<ChatThread>(marina, `/api/applications/${appId}/chat`)).activeTurnId).toBe(
      TURN_ID
    );
    // Using the same id for a turn of his own neither collides nor joins hers.
    const own = await post(bruno, `/api/applications/${brunoAppId}/chat`, {
      text: 'Como ficou?',
      intent: 'question',
      turnId: TURN_ID
    });
    expect(own.statusCode).toBe(200);
    expect(own.body).not.toMatch(MARINA);

    releaseTurn();
    await runningTurn;
    const { messages } = await get<ChatThread>(marina, `/api/applications/${appId}/chat`);
    expect(messages.at(-1)?.text).toBe('Resposta para a Marina.');
  });

  it('never shows it in lists, exports, analytics or usage', async () => {
    const lists = routesOf(ctx.server)
      .filter((route) => route.startsWith('GET ') && !route.includes('/:'))
      .map((route) => route.slice('GET '.length))
      .filter((url) => !url.startsWith('/api/admin/') && !url.startsWith('/api/auth/'));
    expect(lists).toContain('/api/profile/backup');
    for (const url of lists) {
      const res = await bruno.inject({ method: 'GET', url });
      expect([url, res.statusCode]).toEqual([url, 200]);
      expect(res.body).not.toMatch(MARINA);
      expect(res.body).not.toContain(appId);
    }
    const applications = await get<ApplicationDetail[]>(bruno, '/api/applications');
    expect(applications.map(({ id }) => id)).toEqual([brunoAppId]);
    expect(await get(bruno, '/api/usage')).toMatchObject({ totals: { calls: 0 } });
    expect(await get(marina, '/api/usage')).toMatchObject({ totals: { estCostMicros: 4321 } });
  });

  it('refuses ids of another person inside a request about his own data', async () => {
    const before = await storedForMarina();
    const chat = `/api/applications/${brunoAppId}/chat`;
    const [first, last] = [thread.checkpoints[0]!.id, thread.checkpoints.at(-1)!.id];
    const answers = [
      await post(bruno, `${chat}/restore`, { checkpointId: first }),
      await post(bruno, `${chat}/undo`, { messageId: thread.messages[0]!.id }),
      await bruno.inject({ method: 'GET', url: `${chat}/compare?from=${first}&to=${last}` }),
      await bruno.inject({
        method: 'PUT',
        url: '/api/profile/skills/reorder',
        payload: { categoryIds: profile.skillCategories.map(({ id }) => id) }
      })
    ];
    for (const res of answers) {
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).toBeLessThan(500);
      expect(res.body).not.toMatch(MARINA);
    }

    // A bullet id is chosen by the page: one that is taken gets replaced, not moved or refused.
    const stolen = profile.experiences[0]!.bullets[0]!.id;
    const created = await post(bruno, '/api/profile/experiences', {
      company: 'Oficina',
      role: 'Marcenaria',
      startDate: '2020',
      bullets: [{ id: stolen, content: 'Fez mesas.' }]
    });
    expect(created.statusCode).toBe(201);
    const [experience] = (created.json() as FullProfile).experiences;
    expect(experience!.bullets).toMatchObject([{ content: 'Fez mesas.' }]);
    expect(experience!.bullets[0]!.id).not.toBe(stolen);

    expect(await storedForMarina()).toEqual(before);
  });

  it('restores a backup and saves preferences only for the person who asked', async () => {
    const before = await storedForMarina();
    const backup = await get<object>(bruno, '/api/profile/backup');
    const restored = await post(bruno, '/api/profile/backup', {
      ...backup,
      basics: { fullName: 'Bruno', headline: 'Marcenaria' }
    });
    expect(restored.statusCode).toBe(200);
    await bruno.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { targetPages: 1, defaultReasoning: 'high' }
    });
    expect(await storedForMarina()).toEqual(before);
    expect(await get(marina, '/api/settings')).toMatchObject({
      targetPages: 2,
      defaultReasoning: 'off'
    });
  });

  it('gives the AI only the profile and instructions of who is asking', async () => {
    vi.mocked(ctx.ai.assessFit).mockClear();
    await bruno.inject({
      method: 'PUT',
      url: '/api/profile',
      payload: { fullName: 'Bruno Costa', headline: 'Marcenaria' }
    });
    await post(bruno, `/api/applications/${brunoAppId}/chat`, { command: 'proceed' });
    const calls = [
      ...vi.mocked(ctx.ai.assessFit).mock.calls,
      ...vi.mocked(ctx.ai.proposeTailoring).mock.calls.slice(1)
    ];
    expect(calls.length).toBeGreaterThan(0);
    expect(JSON.stringify(calls)).toContain('Bruno Costa');
    expect(JSON.stringify(calls)).not.toMatch(MARINA);
  });
});
