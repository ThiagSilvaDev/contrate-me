import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApplicationAnalyticsSchema,
  type ResumeSectionKey,
  type TailoringPlan
} from '@contrate-me/shared';
import { createTestApp, populateTestProfile, type TestAppContext } from './test-helpers.js';

describe('Applications routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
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
      const proposed = await ctx.app.inject({
        method: 'POST',
        url: `${path}/propose`,
        payload: {}
      });
      const plan = proposed.json().tailoringPlan as TailoringPlan;
      const assessment = {
        text: status === 'missing' ? 'Testes de integração' : 'testes de integracao',
        priority: 'required' as const,
        status,
        evidenceIds: status === 'partial' ? ['evidence-1'] : []
      };
      const saved = await ctx.app.inject({
        method: 'PATCH',
        url: `${path}/plan`,
        payload: {
          ...plan,
          matchScore: status === 'missing' ? 0 : 50,
          requirementAssessments: [assessment, assessment]
        }
      });
      expect(saved.statusCode).toBe(200);
      responses.push({ path, application: saved.json() });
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
    const generated = await ctx.app.inject({
      method: 'POST',
      url: `${target.path}/generate`,
      payload: { densityPreset: 'normal' }
    });
    expect(generated.statusCode).toBe(200);
    target.application = generated.json().application;
    // Outcomes only make sense once the application was sent.
    expect((await setStatus('rejected')).statusCode).toBe(409);

    const empty = {
      submittedAt: null,
      respondedAt: null,
      interviewAt: null,
      offerAt: null,
      outcome: null,
      outcomeAt: null
    };
    const submitted = (await setStatus('submitted')).json();
    expect(submitted).toEqual({ ...empty, submittedAt: expect.any(String) });
    const interviewed = (await setStatus('interview')).json();
    expect(interviewed).toEqual({
      ...submitted,
      respondedAt: expect.any(String),
      interviewAt: expect.any(String)
    });
    expect((await setStatus('interview')).json()).toEqual(interviewed);

    const offered = (await setStatus('offer')).json();
    expect(offered).toEqual({ ...interviewed, offerAt: expect.any(String) });
    const withdrawn = (await setStatus('withdrawn')).json();
    expect(withdrawn).toEqual({
      ...offered,
      outcome: 'withdrawn',
      outcomeAt: expect.any(String)
    });
    // Same outcome again keeps its date; another one replaces it, milestones stay.
    expect((await setStatus('withdrawn')).json()).toEqual(withdrawn);
    expect((await setStatus('rejected')).json()).toEqual({
      ...offered,
      outcome: 'rejected',
      outcomeAt: expect.any(String)
    });
    // Going back to a milestone reopens the application and clears later milestones.
    expect((await setStatus('responded')).json()).toEqual({
      ...empty,
      submittedAt: submitted.submittedAt,
      respondedAt: interviewed.respondedAt
    });
    await setStatus('interview');

    const response = await ctx.app.inject({ method: 'GET', url: '/api/applications/analytics' });
    expect(response.statusCode).toBe(200);
    const analytics = ApplicationAnalyticsSchema.parse(response.json());
    expect(analytics.assessedApplications).toBe(2);
    expect(analytics.requirements).toEqual([
      expect.objectContaining({ evaluated: 2, required: 2, missing: 1, partial: 1 })
    ]);
    expect(analytics.seniorities).toEqual([{ label: 'Sênior', scored: 2, average: 25 }]);
    expect(analytics.applications.find(({ id }) => id === target.application.id)).toMatchObject({
      status: 'generated',
      tracking: expect.objectContaining({ interviewAt: expect.any(String), outcome: null }),
      updatedAt: target.application.updatedAt
    });
    expect((await setStatus('untracked')).json()).toEqual(empty);
  });

  it('runs complete flow: populate profile -> create application -> propose -> refine -> generate -> download', async () => {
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

    const proposeRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/propose`,
      // A discontinued model ID from an old client maps to Flash with thinking on.
      payload: { model: 'deepseek-reasoner' }
    });
    expect(proposeRes.statusCode).toBe(200);
    expect(proposeRes.json()).toMatchObject({ modelUsed: 'deepseek-flash', reasoningUsed: 'high' });
    const proposedPlan = proposeRes.json().tailoringPlan as TailoringPlan;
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

    const patchPlanRes = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/applications/${appId}/plan`,
      payload: proposedPlan
    });
    expect(patchPlanRes.statusCode).toBe(200);
    expect(patchPlanRes.json().tailoringPlan.projects).toHaveLength(proposedPlan.projects.length);
    expect(patchPlanRes.json().tailoringPlan.skillCategories).toHaveLength(
      proposedPlan.skillCategories.length
    );

    const refineRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/refine`,
      payload: { instruction: 'Deixe o resumo mais direto.' }
    });
    expect(refineRes.statusCode).toBe(200);
    expect(refineRes.json().tailoringPlan.refinementHistory).toHaveLength(1);
    expect(refineRes.json().tailoringPlan.projects.length).toBeGreaterThan(0);
    expect(refineRes.json().tailoringPlan.skillCategories.length).toBeGreaterThan(0);

    const generateRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/generate`,
      payload: { densityPreset: 'normal' }
    });
    expect(generateRes.statusCode).toBe(200);
    expect(generateRes.json().application.status).toBe('generated');
    expect(generateRes.json().application.pageCount).toBe(2);
    expect(generateRes.json().application.tailoredData.projects.length).toBeGreaterThan(0);
    expect(generateRes.json().application.tailoredData.skillCategories.length).toBeGreaterThan(0);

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
    const extracted = await ctx.app.inject({
      method: 'GET',
      url: `/api/applications/${appId}/docx-text`
    });
    expect(extracted.json().text).toMatch(/^Marina Oliveira\nDesenvolvedora Backend\n/);
    expect(extracted.json().text).toContain('Arquitetura de APIs & serviços <backend>.');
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
    const proposed = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/propose`,
      payload: {}
    });
    const first = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/generate`,
      payload: {}
    });
    expect(first.json().application).toMatchObject({ docxMatchesPlan: true, pdfMatchesPlan: true });
    const previousWord = await readWord(id);
    const plan = proposed.json().tailoringPlan as TailoringPlan;
    plan.summary.finalText += ' Atualizado.';
    plan.summary.decision = 'edited';
    const saved = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/applications/${id}/plan`,
      payload: plan
    });
    expect(saved.json()).toMatchObject({ docxMatchesPlan: false, pdfMatchesPlan: false });

    vi.mocked(ctx.pdfExporter).mockRejectedValueOnce(new Error('Conversor indisponível'));
    const failed = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/generate`
    });
    expect(failed.json().application).toMatchObject({
      status: 'generated',
      docxMatchesPlan: true,
      pdfMatchesPlan: false,
      hasPdf: true,
      pdfExportError: expect.any(String)
    });
    const updatedWord = await readWord(id);
    expect(updatedWord.xml).toContain('Atualizado.');
    expect(updatedWord.buffer.equals(previousWord.buffer)).toBe(false);

    const retry = await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/generate` });
    expect(retry.json().application).toMatchObject({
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
    await ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/propose`, payload: {} });
    let finish!: (value: { buffer: Buffer; pageCount: number }) => void;
    vi.mocked(ctx.pdfExporter).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const generate = () =>
      ctx.app.inject({ method: 'POST', url: `/api/applications/${id}/generate` });
    const first = Promise.resolve(generate());
    await vi.waitFor(() => expect(ctx.pdfExporter).toHaveBeenCalledTimes(1));
    const second = Promise.resolve(generate());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ctx.pdfExporter).toHaveBeenCalledTimes(1);

    finish({ buffer: Buffer.from('%PDF-1.4 first'), pageCount: 1 });
    expect((await first).statusCode).toBe(200);
    expect((await second).json().application).toMatchObject({
      hasDocx: true,
      hasPdf: true,
      pageCount: 2
    });
    const { readdir } = await import('node:fs/promises');
    expect((await readdir(ctx.tempArtifactsDir)).sort()).toEqual([
      expect.stringMatching(/\.docx$/),
      expect.stringMatching(/\.pdf$/)
    ]);
  });

  it('keeps the previously applied density when generate is called without densityPreset', async () => {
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
    await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/propose`,
      payload: {}
    });

    const compactRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/generate`,
      payload: { densityPreset: 'compact' }
    });
    expect(compactRes.json().application.densityPreset).toBe('compact');

    const regenRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/generate`,
      payload: {}
    });
    expect(regenRes.statusCode).toBe(200);
    expect(regenRes.json().application.densityPreset).toBe('compact');
  });

  it('preserves plan.sectionOrder on refine and applies plan.sectionOrder or defaultSectionOrder on generate', async () => {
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

    const proposeRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/propose`,
      payload: {}
    });
    expect(proposeRes.statusCode).toBe(200);
    const proposedPlan = proposeRes.json().tailoringPlan as TailoringPlan;

    // 1. Without plan.sectionOrder -> falls back to defaultSectionOrder (skills before experiences)
    const fallbackGenRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/generate`,
      payload: { densityPreset: 'normal' }
    });
    expect(fallbackGenRes.statusCode).toBe(200);
    const { xml: fallbackText } = await readWord(appId);
    expect(fallbackText.indexOf('>Habilidades Técnicas<')).toBeLessThan(
      fallbackText.indexOf('>Experiência Profissional<')
    );

    // 2. Custom plan.sectionOrder survives refine and overrides defaultSectionOrder on generate
    const customOrder: ResumeSectionKey[] = [
      'summary',
      'educations',
      'projects',
      'skills',
      'experiences',
      'certifications'
    ];
    const patchRes = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/applications/${appId}/plan`,
      payload: { ...proposedPlan, sectionOrder: customOrder }
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().tailoringPlan.sectionOrder).toEqual(customOrder);

    const refineRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/refine`,
      payload: { instruction: 'Destaque formação e projetos.' }
    });
    expect(refineRes.statusCode).toBe(200);
    expect(refineRes.json().tailoringPlan.sectionOrder).toEqual(customOrder);

    const customGenRes = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${appId}/generate`,
      payload: { densityPreset: 'normal' }
    });
    expect(customGenRes.statusCode).toBe(200);
    const { xml: customText } = await readWord(appId);
    expect(customText.indexOf('>Formação Acadêmica<')).toBeLessThan(
      customText.indexOf('>Projetos<')
    );
    expect(customText.indexOf('>Projetos<')).toBeLessThan(
      customText.indexOf('>Experiência Profissional<')
    );
  });

  it('stores the canonical LinkedIn job URL when created from a search-results link', async () => {
    const createRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: {
        jobUrl:
          'https://www.linkedin.com/jobs/search-results/?currentJobId=4492647173&keywords=Software&trackingId=abc',
        rawJobText:
          'Vaga de estágio em desenvolvimento de software com TypeScript, Node.js, SQL e testes automatizados.'
      }
    });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().jobUrl).toBe('https://www.linkedin.com/jobs/view/4492647173/');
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
    const path = `/api/applications/${created.json().id}`;
    expect(created.json().fitAssessment).toBeNull();

    const focusBefore = await ctx.app.inject({
      method: 'PATCH',
      url: `${path}/fit`,
      payload: { focus: { 'requirement-1': 'highlight' } }
    });
    expect(focusBefore.statusCode).toBe(400);

    const assessed = await ctx.app.inject({ method: 'POST', url: `${path}/assess`, payload: {} });
    expect(assessed.statusCode).toBe(200);
    expect(assessed.json()).toMatchObject({
      status: 'analyzed',
      matchScore: 83,
      tailoringPlan: null,
      fitAssessment: { matchScore: 83, strategySummary: 'Destacar TypeScript e Node.js.' }
    });

    const invalid = await ctx.app.inject({
      method: 'PATCH',
      url: `${path}/fit`,
      payload: { focus: { 'requirement-2': 'always' } }
    });
    expect(invalid.statusCode).toBe(400);
    const focused = await ctx.app.inject({
      method: 'PATCH',
      url: `${path}/fit`,
      payload: { focus: { 'requirement-2': 'ignore', unknown: 'highlight' } }
    });
    expect(focused.statusCode).toBe(200);
    expect(
      focused.json().fitAssessment.requirements.map(({ focus }: { focus: string }) => focus)
    ).toEqual(['normal', 'ignore']);

    await ctx.app.inject({ method: 'POST', url: `${path}/assess`, payload: {} });
    const reassessed = await ctx.app.inject({ method: 'GET', url: path });
    expect(
      reassessed.json().fitAssessment.requirements.map(({ focus }: { focus: string }) => focus)
    ).toEqual(['normal', 'ignore']);

    const proposed = await ctx.app.inject({ method: 'POST', url: `${path}/propose`, payload: {} });
    expect(proposed.statusCode).toBe(200);
    const proposeCall = vi.mocked(ctx.deepseek.proposeTailoring).mock.calls.at(-1)!;
    expect(proposeCall[3]?.requirements[1].focus).toBe('ignore');
    // The diagnosis owns the listed score even when the plan double reports another.
    expect(proposed.json()).toMatchObject({ status: 'reviewing', matchScore: 83 });
  });

  it('stores a diagnosis derived from legacy proposals that assessed requirements themselves', async () => {
    await populateTestProfile(ctx.app);
    const propose = vi.mocked(ctx.deepseek.proposeTailoring);
    const defaultProposal = propose.getMockImplementation()!;
    propose.mockImplementationOnce(async (...args) => ({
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
    const proposed = await ctx.app.inject({ method: 'POST', url: `${path}/propose`, payload: {} });
    expect(proposed.json().fitAssessment).toMatchObject({
      matchScore: 50,
      requirements: [{ id: 'requirement-1', text: 'Docker', focus: 'normal' }]
    });
  });

  it('keeps the stored diagnosis and score when a refinement rewrites the plan', async () => {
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
    await ctx.app.inject({ method: 'POST', url: `${path}/assess`, payload: {} });
    const proposed = await ctx.app.inject({ method: 'POST', url: `${path}/propose`, payload: {} });
    const { fitAssessment, matchScore } = proposed.json();

    vi.mocked(ctx.deepseek.refineTailoring).mockImplementationOnce(
      async (_profile, _analysis, currentPlan, instruction) => ({
        ...currentPlan,
        refinementHistory: [
          ...currentPlan.refinementHistory,
          { instruction, appliedAt: new Date().toISOString(), note: 'Node.js destacado.' }
        ]
      })
    );

    const refined = await ctx.app.inject({
      method: 'POST',
      url: `${path}/refine`,
      payload: {
        instruction: 'Destaque Node.js nas experiências.',
        requirementIds: ['requirement-1']
      }
    });
    expect(refined.statusCode).toBe(200);
    expect(vi.mocked(ctx.deepseek.refineTailoring).mock.lastCall?.[6]).toEqual(['requirement-1']);
    expect(refined.json()).toMatchObject({ matchScore, fitAssessment });
  });
});
