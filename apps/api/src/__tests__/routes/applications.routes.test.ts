import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApplicationAnalyticsSchema,
  EMPTY_TRACKING,
  type ApplicationDetail,
  type ResumeSectionKey,
  type TailoringPlan
} from '@vitfolio/shared';
import { JOB_TEXT, messagesOf, runTurn } from '../chat-helpers.js';
import {
  createTestApp,
  idOf,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

describe('Applications routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const editInChat = (id: string, text: string) =>
    ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat`,
      payload: { text, intent: 'edit' }
    });

  async function readWord(id: string) {
    const result = await ctx.app.inject({
      method: 'GET',
      url: `/api/applications/${id}/download/docx`
    });
    expect(result.statusCode).toBe(200);
    expect(result.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    expect(result.headers['content-disposition']).toMatch(/\.docx"$/);
    return {
      buffer: result.rawPayload,
      xml: strFromU8(unzipSync(result.rawPayload)['word/document.xml'])
    };
  }

  it('aggregates saved requirements once per vacancy and tracks outcomes independently of generation', async () => {
    await populateTestProfile(ctx.app);
    const responses = [];
    for (const status of ['missing', 'partial'] as const) {
      const created = await ctx.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: {
          rawJobText:
            'Vaga para Engenheiro Full-Stack Sênior com experiência em TypeScript e avaliação de testes de integração.'
        }
      });
      expect(created.statusCode).toBe(201);
      const path = `/api/applications/${created.json().id}`;
      const proposed = await propose(ctx.applications, idOf(path));
      const plan = proposed.tailoringPlan as TailoringPlan;
      const assessment = {
        text: status === 'missing' ? 'Testes de integração' : 'testes de integracao',
        priority: 'required' as const,
        status,
        evidenceIds: status === 'partial' ? ['evidence-1'] : []
      };
      const saved = await ctx.applications.saveTailoringPlan(idOf(path), {
        ...plan,
        matchScore: status === 'missing' ? 0 : 50,
        requirementAssessments: [assessment, assessment]
      });
      responses.push({ path, application: saved });
    }

    const target = responses[0];
    const setStatus = (status: string) =>
      ctx.app.inject({
        method: 'PATCH',
        url: `${target.path}/tracking`,
        payload: { status }
      });
    expect((await setStatus('invalid')).statusCode).toBe(400);
    // A résumé must exist before the application can be registered as sent.
    expect((await setStatus('submitted')).statusCode).toBe(409);
    const generated = await ctx.applications.generate(idOf(target.path), {
      densityPreset: 'normal'
    });
    target.application = generated.application;

    // tracking.test.ts covers the transitions; here each change must reach the database.
    const submitted = (await setStatus('submitted')).json();
    expect(submitted).toEqual({ ...EMPTY_TRACKING, submittedAt: expect.any(String) });
    expect((await setStatus('offer')).json()).toMatchObject({
      submittedAt: submitted.submittedAt,
      offerAt: expect.any(String)
    });
    expect((await setStatus('withdrawn')).json()).toMatchObject({
      offerAt: expect.any(String),
      outcome: 'withdrawn',
      outcomeAt: expect.any(String)
    });
    await setStatus('interview');

    const response = await ctx.app.inject({ method: 'GET', url: '/api/applications/analytics' });
    expect(response.statusCode).toBe(200);
    const analytics = ApplicationAnalyticsSchema.parse(response.json());
    expect(analytics.assessedApplications).toBe(2);
    expect(analytics.requirements).toEqual([
      expect.objectContaining({ gaps: 2, required: 2, partial: 1 })
    ]);
    expect(analytics.seniorities).toEqual([{ label: 'Sênior', scored: 2, average: 25 }]);
    expect(analytics.applications.find(({ id }) => id === target.application.id)).toMatchObject({
      status: 'generated',
      tracking: expect.objectContaining({ interviewAt: expect.any(String), outcome: null }),
      updatedAt: target.application.updatedAt
    });
    expect((await setStatus('untracked')).json()).toEqual(EMPTY_TRACKING);
  });

  it('registers what happened after the send, and puts back what was there before', async () => {
    await populateTestProfile(ctx.app);
    const created = await ctx.applications.createAndAnalyze({ rawJobText: JOB_TEXT });
    const url = `/api/applications/${created.id}`;
    const request = async (method: 'PATCH' | 'PUT', payload: object) => {
      const res = await ctx.app.inject({ method, url: `${url}/tracking`, payload });
      return [res.statusCode, res.json()];
    };
    const stored = async () =>
      (await ctx.app.inject({ method: 'GET', url })).json<ApplicationDetail>().tracking;

    expect(await request('PATCH', { followedUp: true })).toEqual([409, expect.anything()]);
    const sent = { ...EMPTY_TRACKING, submittedAt: '2026-11-01T12:00:00.000Z' };
    expect(await request('PUT', sent)).toEqual([200, sent]);

    const [, asked] = await request('PATCH', { followedUp: true });
    expect(asked).toEqual({ ...sent, followedUpAt: expect.any(String) });
    const remindAt = '2026-12-20T03:00:00.000Z';
    await request('PATCH', { remindAt });
    const interviewDate = '2026-12-23T17:00:00.000Z';
    await request('PATCH', { status: 'interview', interviewDate });
    const interview = {
      ...asked,
      respondedAt: expect.any(String),
      interviewAt: expect.any(String),
      interviewDate
    };
    expect(await stored()).toEqual(interview);

    await request('PATCH', { status: 'rejected' });
    expect(await request('PUT', await stored())).toEqual([200, await stored()]);
    expect(await request('PUT', asked)).toEqual([200, asked]);
    expect(await stored()).toEqual(asked);

    for (const [method, payload] of [
      ['PATCH', { status: 'interview', interviewDate: 'amanhã' }],
      ['PATCH', { remindAt: 'semana que vem' }],
      ['PUT', { ...EMPTY_TRACKING, respondedAt: sent.submittedAt }],
      ['PUT', { ...sent, outcome: 'accepted' }],
      ['PUT', { submittedAt: sent.submittedAt }]
    ] as const) {
      expect([payload, (await request(method, payload))[0]]).toEqual([payload, 400]);
    }
    expect(await stored()).toEqual(asked);
  });

  it('saves, changes and clears where the job was found, and refuses anything else', async () => {
    await populateTestProfile(ctx.app);
    const create = (payload: object) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/applications',
        payload: { rawJobText: JOB_TEXT, ...payload }
      });
    expect((await create({ source: 'orkut' })).statusCode).toBe(400);
    expect((await create({})).json()).toMatchObject({ source: null });
    const created = (await create({ source: 'gupy' })).json();
    expect(created).toMatchObject({ source: 'gupy' });

    const url = `/api/applications/${created.id}`;
    const setSource = (payload: object) =>
      ctx.app.inject({ method: 'PATCH', url: `${url}/source`, payload });
    const stored = async () => (await ctx.app.inject({ method: 'GET', url })).json();

    const changed = await setSource({ source: 'referral' });
    expect([changed.statusCode, changed.json()]).toEqual([200, { source: 'referral' }]);
    // The label is not a change to the résumé, so it does not restart how long it has waited.
    expect(await stored()).toMatchObject({ source: 'referral', updatedAt: created.updatedAt });

    for (const payload of [{ source: 'https://gupy.io/vaga' }, { source: '' }, {}]) {
      expect((await setSource(payload)).statusCode).toBe(400);
    }
    expect(await stored()).toMatchObject({ source: 'referral' });

    expect((await setSource({ source: null })).json()).toEqual({ source: null });
    expect(await stored()).toMatchObject({ source: null });

    const unknown = await ctx.app.inject({
      method: 'PATCH',
      url: '/api/applications/nao-existe/source',
      payload: { source: 'gupy' }
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('keeps the source sent with the first message of the chat', async () => {
    await populateTestProfile(ctx.app);
    const url = '/api/applications/chat';
    const payload = { text: JOB_TEXT, source: 'linkedin' };
    const [message] = messagesOf(await runTurn(ctx.app, url, payload));
    const [listed] = (await ctx.app.inject({ method: 'GET', url: '/api/applications' })).json();
    expect(listed).toMatchObject({ id: message!.applicationId, source: 'linkedin' });

    const invalid = await ctx.app.inject({
      method: 'POST',
      url,
      payload: { ...payload, source: 'orkut' }
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('runs complete flow: populate profile -> create application -> propose -> generate -> download', async () => {
    const healthRes = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json().ok).toBe(true);

    const profile = await populateTestProfile(ctx.app);
    expect(profile.experiences.length).toBeGreaterThan(0);

    const createRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js, Fastify, PostgreSQL e Docker com foco em confiabilidade e escala.',
        model: 'deepseek-v4-pro',
        reasoning: 'max'
      }
    });
    expect(createRes.statusCode).toBe(201);
    const appId = createRes.json().id as string;
    // The dropped Pro model is accepted from old clients and runs on Flash.
    expect(createRes.json()).toMatchObject({ modelUsed: 'deepseek-flash', reasoningUsed: 'max' });

    const proposeRes = await propose(ctx.applications, appId, {
      model: 'deepseek-flash',
      reasoning: 'high'
    });
    expect(proposeRes).toMatchObject({ modelUsed: 'deepseek-flash', reasoningUsed: 'high' });
    const proposedPlan = proposeRes.tailoringPlan as TailoringPlan;
    expect(proposedPlan.matchScore).toBe(91);
    expect(proposedPlan.projects.length).toBeGreaterThan(0);
    expect(proposedPlan.skillCategories.length).toBeGreaterThan(0);

    proposedPlan.summary = {
      ...proposedPlan.summary,
      decision: 'edited',
      finalText: 'Arquitetura de APIs & serviços <backend>.'
    };
    const experience = proposedPlan.experiences[0];
    experience.bullets[0].decision = 'edited';
    experience.bullets[0].finalText = 'Projetei APIs para serviços distribuídos.';
    proposedPlan.resumeEdits = {
      basics: { headline: 'Desenvolvedora Backend', portfolioUrl: '' },
      experiences: {
        [experience.id]: { role: 'Engenheira de Plataforma', subtitle: 'Equipe de Integrações' }
      }
    };

    const patchPlanRes = await ctx.applications.saveTailoringPlan(appId, proposedPlan);
    expect(patchPlanRes.tailoringPlan!.projects).toHaveLength(proposedPlan.projects.length);
    expect(patchPlanRes.tailoringPlan!.skillCategories).toHaveLength(
      proposedPlan.skillCategories.length
    );

    const generateRes = await ctx.applications.generate(appId, { densityPreset: 'normal' });
    expect(generateRes.application.status).toBe('generated');
    expect(generateRes.application.pageCount).toBe(2);
    expect(generateRes.application.tailoredData!.projects.length).toBeGreaterThan(0);
    expect(generateRes.application.tailoredData!.skillCategories.length).toBeGreaterThan(0);

    const detailRes = await ctx.app.inject({ method: 'GET', url: `/api/applications/${appId}` });
    expect(detailRes.json().tailoringPlan.summary.finalText).toBe(proposedPlan.summary.finalText);

    const word = await readWord(appId);
    expect(word.xml).toContain('Projetos');
    expect(word.xml).toContain('Habilidades Técnicas');
    expect(word.xml).toMatch(
      /Engenheira de Plataforma[^<]*<.*?ExperienceSubtitle.*?Equipe de Integrações/
    );
    expect(strFromU8(unzipSync(word.buffer)['word/styles.xml'])).toMatch(
      /w:styleId="ExperienceSubtitle"[^]*?<w:i\/>/
    );
    expect(word.xml).toContain('Desenvolvedora Backend');
    expect(word.xml).toContain('Arquitetura de APIs &amp; serviços &lt;backend&gt;.');
    expect(word.xml).toContain('Projetei APIs para serviços distribuídos.');
    expect(word.xml).not.toContain('https://marina.dev');
    expect(word.xml).toContain('<w:numPr>');
    expect(ctx.pdfExporter).toHaveBeenCalledWith(word.buffer);

    const unchangedProfile = await ctx.app.inject({ method: 'GET', url: '/api/profile' });
    expect(unchangedProfile.json().basics.headline).toBe(profile.basics.headline);
    expect(unchangedProfile.json().experiences[0].role).toBe(profile.experiences[0].role);

    const pdfDownload = await ctx.app.inject({
      method: 'GET',
      url: `/api/applications/${appId}/download/pdf?inline=1`
    });
    expect(pdfDownload.statusCode).toBe(200);
    expect(pdfDownload.headers['content-type']).toContain('application/pdf');
    expect(pdfDownload.body).toContain('%PDF-1.4');
  });

  it('publishes Word on PDF failure, keeps the previous PDF, and retries the approved version', async () => {
    await populateTestProfile(ctx.app);
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js, Fastify, PostgreSQL e Docker com foco em confiabilidade e escala.'
      }
    });
    const id = created.json().id as string;
    const proposed = await propose(ctx.applications, id);
    const first = await ctx.applications.generate(id, {});
    expect(first.application).toMatchObject({ docxMatchesPlan: true, pdfMatchesPlan: true });
    const previousWord = await readWord(id);
    const plan = proposed.tailoringPlan as TailoringPlan;
    plan.summary.finalText += ' Atualizado.';
    plan.summary.decision = 'edited';
    const saved = await ctx.applications.saveTailoringPlan(id, plan);
    expect(saved).toMatchObject({ docxMatchesPlan: false, pdfMatchesPlan: false });

    vi.mocked(ctx.pdfExporter).mockRejectedValueOnce(new Error('Conversor indisponível'));
    const failed = await ctx.applications.generate(id, {});
    expect(failed.application).toMatchObject({
      status: 'generated',
      docxMatchesPlan: true,
      pdfMatchesPlan: false,
      hasPdf: true,
      pdfExportError: expect.any(String)
    });
    const updatedWord = await readWord(id);
    expect(updatedWord.xml).toContain('Atualizado.');
    expect(updatedWord.buffer.equals(previousWord.buffer)).toBe(false);

    const retry = await ctx.applications.generate(id, {});
    expect(retry.application).toMatchObject({
      docxMatchesPlan: true,
      pdfMatchesPlan: true,
      pdfExportError: null
    });
  });

  it('serializes exports and keeps one Word/PDF pair after retrying', async () => {
    await populateTestProfile(ctx.app);
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js, Fastify, PostgreSQL e Docker com foco em confiabilidade e escala.'
      }
    });
    const id = created.json().id as string;
    await propose(ctx.applications, id);
    // Records when each export starts and ends, so the order shows they never overlap.
    const exports: string[] = [];
    let finish!: (value: { buffer: Buffer; pageCount: number }) => void;
    vi.mocked(ctx.pdfExporter)
      .mockImplementationOnce(() => {
        exports.push('first starts');
        return new Promise((resolve) => {
          finish = (value) => {
            exports.push('first ends');
            resolve(value);
          };
        });
      })
      .mockImplementationOnce(async () => {
        exports.push('second starts');
        return { buffer: Buffer.from('%PDF-1.4 test'), pageCount: 2 };
      });
    const generate = () => ctx.applications.generate(id, {});
    const first = Promise.resolve(generate());
    await vi.waitFor(() => expect(ctx.pdfExporter).toHaveBeenCalledTimes(1));
    const second = Promise.resolve(generate());

    finish({ buffer: Buffer.from('%PDF-1.4 first'), pageCount: 1 });
    await first;
    expect((await second).application).toMatchObject({
      hasDocx: true,
      hasPdf: true,
      pageCount: 2
    });
    expect(exports).toEqual(['first starts', 'first ends', 'second starts']);
    const { readdir } = await import('node:fs/promises');
    expect((await readdir(ctx.tempArtifactsDir)).sort()).toEqual([
      expect.stringMatching(/\.docx$/),
      expect.stringMatching(/\.pdf$/)
    ]);
  });

  it('respects an explicit compact layout even when the PDF fits on one page', async () => {
    await populateTestProfile(ctx.app);

    const createRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js, Fastify, PostgreSQL e Docker com foco em confiabilidade e escala.'
      }
    });
    const appId = createRes.json().id as string;
    await propose(ctx.applications, appId);

    vi.mocked(ctx.pdfExporter).mockResolvedValue({ buffer: Buffer.from('%PDF'), pageCount: 1 });
    const { application } = await ctx.applications.generate(appId, { densityPreset: 'compact' });
    expect(application).toMatchObject({ densityPreset: 'compact', pageCount: 1 });
  });

  it('preserves plan.sectionOrder on a chat edit and applies plan.sectionOrder or defaultSectionOrder on generate', async () => {
    await populateTestProfile(ctx.app);

    await ctx.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: {
        defaultSectionOrder: [
          'skills',
          'summary',
          'experiences',
          'projects',
          'educations',
          'certifications'
        ]
      }
    });

    const createRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js, Fastify, PostgreSQL e Docker com foco em confiabilidade e escala.'
      }
    });
    expect(createRes.statusCode).toBe(201);
    const appId = createRes.json().id as string;

    const proposeRes = await propose(ctx.applications, appId);
    const proposedPlan = proposeRes.tailoringPlan as TailoringPlan;

    // 1. Without plan.sectionOrder -> falls back to defaultSectionOrder (skills before experiences)
    await ctx.applications.generate(appId, { densityPreset: 'normal' });
    const { xml: fallbackText } = await readWord(appId);
    expect(fallbackText.indexOf('>Habilidades Técnicas<')).toBeLessThan(
      fallbackText.indexOf('>Experiência Profissional<')
    );

    // 2. Custom plan.sectionOrder survives a chat edit and overrides defaultSectionOrder on generate
    const customOrder: ResumeSectionKey[] = [
      'summary',
      'educations',
      'projects',
      'skills',
      'experiences',
      'certifications'
    ];
    const patchRes = await ctx.applications.saveTailoringPlan(appId, {
      ...proposedPlan,
      sectionOrder: customOrder
    });
    expect(patchRes.tailoringPlan!.sectionOrder).toEqual(customOrder);

    await editInChat(appId, 'Encurte o resumo.');
    const edited = (await ctx.applications.getById(appId)).tailoringPlan!;
    expect(edited.summary.finalText).toBe('Resumo encurtado.');
    expect(edited.sectionOrder).toEqual(customOrder);

    await ctx.applications.generate(appId, { densityPreset: 'normal' });
    const { xml: customText } = await readWord(appId);
    expect(customText.indexOf('>Formação Acadêmica<')).toBeLessThan(
      customText.indexOf('>Projetos<')
    );
    expect(customText.indexOf('>Projetos<')).toBeLessThan(
      customText.indexOf('>Experiência Profissional<')
    );
  });

  it('answers an unknown route with its method and path', async () => {
    const url = '/api/applications/unknown/plan';
    const response = await ctx.app.inject({ method: 'PATCH', url, payload: {} });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: `Rota não encontrada: PATCH ${url}`,
      code: 'ROUTE_NOT_FOUND'
    });
  });

  it('explains an invalid new application with flattened details', async () => {
    const invalid = await ctx.app.inject({ method: 'POST', url: '/api/applications', payload: {} });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: 'Dados inválidos', details: expect.any(Object) });
  });

  it('diagnoses the job, keeps focus choices across reassessment, and proposes from the diagnosis', async () => {
    await populateTestProfile(ctx.app);
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior com experiência em TypeScript, Node.js e Docker.'
      }
    });
    const id = created.json().id as string;
    expect(created.json().fitAssessment).toBeNull();

    await expect(
      ctx.applications.saveFitFocus(id, { 'requirement-1': 'highlight' })
    ).rejects.toThrow(expect.objectContaining({ statusCode: 400 }));

    expect(await ctx.applications.assessFit(id, {})).toMatchObject({
      status: 'analyzed',
      matchScore: 83,
      tailoringPlan: null,
      fitAssessment: { matchScore: 83, strategySummary: 'Destacar TypeScript e Node.js.' }
    });

    const focused = await ctx.applications.saveFitFocus(id, {
      'requirement-2': 'ignore',
      unknown: 'highlight'
    });
    expect(focused.fitAssessment!.requirements.map(({ focus }) => focus)).toEqual([
      'normal',
      'ignore'
    ]);

    await ctx.applications.assessFit(id, {});
    const reassessed = await ctx.app.inject({ method: 'GET', url: `/api/applications/${id}` });
    expect(
      reassessed.json().fitAssessment.requirements.map(({ focus }: { focus: string }) => focus)
    ).toEqual(['normal', 'ignore']);

    const proposed = await propose(ctx.applications, id);
    const proposeCall = vi.mocked(ctx.ai.proposeTailoring).mock.calls.at(-1)!;
    expect(proposeCall[0].fit?.requirements[1]!.focus).toBe('ignore');
    // The diagnosis owns the listed score even when the plan double reports another.
    expect(proposed).toMatchObject({ status: 'reviewing', matchScore: 83 });
  });

  it('stores a diagnosis derived from legacy proposals that assessed requirements themselves', async () => {
    await populateTestProfile(ctx.app);
    const proposal = vi.mocked(ctx.ai.proposeTailoring);
    const defaultProposal = proposal.getMockImplementation()!;
    proposal.mockImplementationOnce(async (...args) => ({
      ...(await defaultProposal(...args)),
      matchScore: 50,
      requirementAssessments: [
        { text: 'Docker', priority: 'required', status: 'partial', evidenceIds: ['x'] }
      ]
    }));
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior com experiência em TypeScript, Node.js e Docker.'
      }
    });
    const path = `/api/applications/${created.json().id}`;
    const proposed = await propose(ctx.applications, idOf(path));
    expect(proposed.fitAssessment).toMatchObject({
      matchScore: 50,
      requirements: [{ id: 'requirement-1', text: 'Docker', focus: 'normal' }]
    });
  });

  it('keeps the stored diagnosis and score when a chat edit rewrites the plan', async () => {
    await populateTestProfile(ctx.app);
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        rawJobText:
          'Vaga para Engenheiro Full-Stack Sênior com experiência em TypeScript, Node.js e Docker.'
      }
    });
    const path = `/api/applications/${created.json().id}`;
    await ctx.applications.assessFit(idOf(path), {});
    const proposed = await propose(ctx.applications, idOf(path));
    const { fitAssessment, matchScore } = proposed;

    await editInChat(idOf(path), 'Encurte o resumo.');
    const edited = await ctx.applications.getById(idOf(path));
    expect(edited.tailoringPlan!.summary.finalText).toBe('Resumo encurtado.');
    expect(edited).toMatchObject({ matchScore, fitAssessment });
  });
});
