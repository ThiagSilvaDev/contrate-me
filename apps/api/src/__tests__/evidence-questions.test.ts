import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import type { FitRequirement, FullProfile, JobAnalysis } from '@contrate-me/shared';
import {
  DeepSeekService,
  evidenceQuestionsPrompt,
  polishEvidenceAnswerPrompt,
  projectProfile,
  unsupportedSuggestionNumbers,
  validateEvidenceQuestions,
  validateEvidenceSuggestion,
  type RawEvidenceQuestion
} from '../services/ai/index.js';
import { createTestApp, populateTestProfile, type TestAppContext } from './test-helpers.js';

const profile: FullProfile = {
  basics: {
    id: 'default-profile',
    fullName: 'Ana Costa',
    headline: 'Desenvolvedora Backend',
    email: 'ana@example.com',
    phone: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: 'Desenvolvedora Node.js.',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'default-profile',
      company: 'Fintech X',
      role: 'Backend Dev',
      location: '',
      startDate: '2022',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [
        {
          id: 'b-1',
          experienceId: 'exp-1',
          content: 'Construiu a API de pagamentos.',
          sortOrder: 0
        }
      ]
    }
  ],
  projects: [
    {
      id: 'proj-1',
      profileId: 'default-profile',
      name: 'Pulse',
      roleOrContext: '',
      url: '',
      repoUrl: '',
      techStack: [],
      startDate: '',
      endDate: '',
      isCurrent: false,
      sortOrder: 0,
      bullets: [{ id: 'pb-1', projectId: 'proj-1', content: 'Painel de métricas.', sortOrder: 0 }]
    }
  ],
  educations: [],
  skillCategories: [],
  certifications: [],
  languages: []
};

const requirement = (
  id: string,
  priority: FitRequirement['priority'],
  status: FitRequirement['status'],
  focus: FitRequirement['focus'] = 'normal'
): FitRequirement => ({ id, text: id, priority, status, evidenceIds: [], focus, note: '' });

const requirements = [
  requirement('req-docker', 'preferred', 'missing'),
  requirement('req-node', 'required', 'supported'),
  requirement('req-aws', 'required', 'missing'),
  requirement('req-k8s', 'preferred', 'partial', 'highlight'),
  requirement('req-ignored', 'required', 'missing', 'ignore')
];

const ask = (fields: Partial<RawEvidenceQuestion>): RawEvidenceQuestion => ({
  requirementId: undefined,
  recordId: undefined,
  bulletId: undefined,
  question: 'Pergunta?',
  why: '',
  ...fields
});

describe('validateEvidenceQuestions', () => {
  it('drops questions with unknown or mismatched ids and orders must-have gaps first', () => {
    const questions = validateEvidenceQuestions(
      [
        ask({ requirementId: 'req-docker', question: 'Você usou Docker?' }),
        ask({ requirementId: 'req-unknown', question: 'Inventada?' }),
        ask({ recordId: 'exp-404', question: 'Registro inexistente?' }),
        ask({ recordId: 'exp-1', bulletId: 'pb-1', question: 'Bullet de outro registro?' }),
        ask({ bulletId: 'b-404', question: 'Bullet inexistente?' }),
        ask({ question: 'Sem referência?' }),
        ask({ requirementId: 'req-ignored', question: 'Requisito ignorado?' }),
        ask({ requirementId: 'req-node', question: 'Requisito já comprovado?' }),
        ask({ requirementId: 'req-k8s', question: 'Você usou Kubernetes?' }),
        ask({
          requirementId: 'req-node',
          bulletId: 'b-1',
          question: '  Quantos usuários a API de pagamentos atendia?  ',
          why: ' Escala. '
        }),
        ask({ requirementId: 'req-aws', question: 'Você usou AWS?' }),
        ask({ requirementId: 'req-aws', question: 'você usou aws?' })
      ],
      projectProfile(profile),
      requirements
    );

    expect(questions).toEqual([
      {
        id: 'question-1',
        requirementId: 'req-aws',
        question: 'Você usou AWS?',
        why: '',
        answer: ''
      },
      {
        id: 'question-2',
        requirementId: 'req-k8s',
        question: 'Você usou Kubernetes?',
        why: '',
        answer: ''
      },
      {
        id: 'question-3',
        requirementId: 'req-docker',
        question: 'Você usou Docker?',
        why: '',
        answer: ''
      },
      {
        id: 'question-4',
        requirementId: 'req-node',
        recordId: 'exp-1',
        bulletId: 'b-1',
        question: 'Quantos usuários a API de pagamentos atendia?',
        why: 'Escala.',
        answer: ''
      }
    ]);
  });

  it('caps the list', () => {
    const raw = Array.from({ length: 12 }, (_, index) =>
      ask({ recordId: 'proj-1', question: `Pergunta ${index}?` })
    );
    expect(validateEvidenceQuestions(raw, projectProfile(profile), [])).toHaveLength(8);
  });
});

describe('evidenceQuestionsPrompt', () => {
  it('asks neutral pt-BR questions tied to valid ids without suggesting answers', () => {
    for (const heading of ['Goal:', 'Inputs:', 'Hard rules:', 'Writing guidelines:']) {
      expect(evidenceQuestionsPrompt).toContain(`${heading}\n`);
    }
    expect(evidenceQuestionsPrompt).toContain(
      'question and why are ALWAYS written in Brazilian Portuguese (pt-BR)'
    );
    expect(evidenceQuestionsPrompt).toContain('Never suggest the answer, never presume');
    expect(evidenceQuestionsPrompt).toContain('Questions with unknown ids are discarded');
    expect(evidenceQuestionsPrompt).toContain('Return at most 8 questions');
    expect(evidenceQuestionsPrompt).toContain('first missing or partial "required" requirements');
    expect(evidenceQuestionsPrompt).toContain('"questions": [');
  });

  it('sends the projected profile, job and diagnosis and validates the answer', async () => {
    const create = vi.fn().mockResolvedValueOnce({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              questions: [
                { requirementId: 'req-aws', question: 'Você usou AWS?', why: 'A vaga exige.' },
                { requirementId: 'req-made-up', question: 'Inventada?' },
                { requirementId: null, recordId: 'proj-1', question: 'Quantos usuários?' }
              ]
            })
          }
        }
      ]
    });
    const service = new DeepSeekService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>
    });
    const job = { title: 'Backend', keywords: [], technologies: [] } as unknown as JobAnalysis;
    const questions = await service.askEvidenceQuestions(
      profile,
      job,
      { matchScore: 50, requirements, strategySummary: '', assessedAt: '' },
      { model: 'deepseek-flash', reasoning: 'off' }
    );

    expect(questions.map(({ id, question }) => ({ id, question }))).toEqual([
      { id: 'question-1', question: 'Você usou AWS?' },
      { id: 'question-2', question: 'Quantos usuários?' }
    ]);
    const [system, user] = create.mock.calls[0][0].messages;
    expect(system.content).toBe(evidenceQuestionsPrompt);
    const payload = JSON.parse(user.content);
    expect(Object.keys(payload)).toEqual(['masterProfile', 'jobAnalysis', 'requirements']);
    expect(user.content).not.toContain('ana@example.com');
    expect(payload.requirements[0]).toEqual({
      id: 'req-docker',
      text: 'req-docker',
      priority: 'preferred',
      status: 'missing',
      evidenceIds: [],
      focus: 'normal',
      note: ''
    });
  });
});

describe('evidence questions routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  async function createApplication() {
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: { rawJobText: 'Vaga para Engenheiro Full-Stack com TypeScript, Node.js e Docker.' }
    });
    return `/api/applications/${created.json().id}`;
  }

  it('generates, persists and answers questions and adds the user text to the profile', async () => {
    const profile = await populateTestProfile(ctx.app);
    const experience = profile.experiences[0]!;
    const category = profile.skillCategories[0]!;
    const path = await createApplication();

    const early = await ctx.app.inject({ method: 'POST', url: `${path}/evidence-questions` });
    expect(early.statusCode).toBe(400);
    expect(ctx.deepseek.askEvidenceQuestions).not.toHaveBeenCalled();

    await ctx.app.inject({ method: 'POST', url: `${path}/assess`, payload: {} });
    const generated = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions`,
      payload: { model: 'deepseek-flash', reasoning: 'high' }
    });
    expect(generated.statusCode).toBe(200);
    expect(generated.json().evidenceQuestions.questions).toHaveLength(2);
    const call = vi.mocked(ctx.deepseek.askEvidenceQuestions).mock.calls[0]!;
    expect(call[2].requirements.map(({ id }) => id)).toEqual(['requirement-1', 'requirement-2']);
    expect(call[3]).toEqual({ model: 'deepseek-flash', reasoning: 'high' });

    const answered = await ctx.app.inject({
      method: 'PATCH',
      url: `${path}/evidence-questions/question-1`,
      payload: { answer: 'Sim, na Acme para empacotar as APIs.' }
    });
    expect(answered.statusCode).toBe(200);
    const missing = await ctx.app.inject({
      method: 'PATCH',
      url: `${path}/evidence-questions/question-9`,
      payload: { answer: 'x' }
    });
    expect(missing.statusCode).toBe(404);

    const reloaded = await ctx.app.inject({ method: 'GET', url: path });
    expect(reloaded.json().evidenceQuestions.questions[0]).toMatchObject({
      id: 'question-1',
      answer: 'Sim, na Acme para empacotar as APIs.'
    });
    expect(reloaded.json().evidenceQuestions.questions[0].addedAt).toBeUndefined();

    const invalid = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-1/add-to-profile`,
      payload: { target: 'bullet', recordId: experience.id, text: '   ' }
    });
    expect(invalid.statusCode).toBe(400);
    const unknownRecord = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-1/add-to-profile`,
      payload: { target: 'bullet', recordId: 'nope', text: 'Empacotou APIs com Docker.' }
    });
    expect(unknownRecord.statusCode).toBe(404);

    const bullet = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-1/add-to-profile`,
      payload: { target: 'bullet', recordId: experience.id, text: 'Empacotou APIs com Docker.' }
    });
    expect(bullet.statusCode).toBe(200);
    const bullets = bullet.json().profile.experiences[0].bullets;
    expect(bullets.map(({ content }: { content: string }) => content)).toEqual([
      experience.bullets[0]!.content,
      'Empacotou APIs com Docker.'
    ]);
    const again = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-1/add-to-profile`,
      payload: { target: 'bullet', recordId: experience.id, text: 'empacotou APIs com Docker.' }
    });
    expect(again.json().profile.experiences[0].bullets).toHaveLength(2);
    // Existing bullet ids stay stable, so plans keep pointing at them.
    expect(bullets[0].id).toBe(experience.bullets[0]!.id);
    expect(bullet.json().application.evidenceQuestions.questions[0].addedAt).toEqual(
      expect.any(String)
    );

    for (const text of ['Kubernetes', 'kubernetes']) {
      const skill = await ctx.app.inject({
        method: 'POST',
        url: `${path}/evidence-questions/question-1/add-to-profile`,
        payload: { target: 'skill', categoryId: category.id, text }
      });
      expect(skill.statusCode).toBe(200);
    }
    const after = await ctx.app.inject({ method: 'GET', url: '/api/profile' });
    expect(after.json().skillCategories[0].skills).toEqual([...category.skills, 'Kubernetes']);

    // Regenerating keeps the answers given to the same questions.
    await ctx.app.inject({ method: 'POST', url: `${path}/evidence-questions`, payload: {} });
    const regenerated = await ctx.app.inject({ method: 'GET', url: path });
    expect(regenerated.json().evidenceQuestions.questions[0]).toMatchObject({
      answer: 'Sim, na Acme para empacotar as APIs.',
      addedAt: expect.any(String)
    });
    expect(regenerated.json().evidenceQuestions.questions[1].answer).toBe('');
  });

  it('keeps the id of a repeated question and never reuses an id for a new one', async () => {
    await populateTestProfile(ctx.app);
    const path = await createApplication();
    await ctx.app.inject({ method: 'POST', url: `${path}/assess`, payload: {} });
    const generate = async () => {
      const url = `${path}/evidence-questions`;
      const res = await ctx.app.inject({ method: 'POST', url, payload: {} });
      return res.json().evidenceQuestions.questions as { id: string; question: string }[];
    };
    const first = await generate();
    expect(first.map(({ id }) => id)).toEqual(['question-1', 'question-2']);

    vi.mocked(ctx.deepseek.askEvidenceQuestions).mockResolvedValueOnce([
      { id: 'question-1', question: 'Você liderou pessoas?', why: '', answer: '' },
      { id: 'question-2', question: first[0]!.question, why: '', answer: '' }
    ]);
    const second = await generate();
    expect(second[0]!.id).toMatch(/^question-[0-9a-f]{8}$/);
    expect(second[1]!.id).toBe('question-1');
  });

  it('polishes an answer into a suggestion without touching the profile', async () => {
    const profile = await populateTestProfile(ctx.app);
    const path = await createApplication();
    await ctx.app.inject({ method: 'POST', url: `${path}/assess`, payload: {} });
    await ctx.app.inject({ method: 'POST', url: `${path}/evidence-questions`, payload: {} });

    const empty = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-2/polish`,
      payload: { answer: '   ' }
    });
    expect(empty.statusCode).toBe(400);

    const polished = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-2/polish`,
      payload: { answer: 'Cerca de 10 mil usuários por dia.', model: 'deepseek-flash' }
    });
    expect(polished.statusCode).toBe(200);
    const question = polished.json().evidenceQuestions.questions[1];
    expect(question).toMatchObject({
      answer: 'Cerca de 10 mil usuários por dia.',
      suggestion: { kind: 'bullet', recordId: profile.experiences[0]!.id }
    });
    const call = vi.mocked(ctx.deepseek.polishEvidenceAnswer).mock.calls[0]!;
    expect(call[2].id).toBe('question-2');
    expect(call[3]).toBe('Cerca de 10 mil usuários por dia.');
    const after = await ctx.app.inject({ method: 'GET', url: '/api/profile' });
    expect(after.json().experiences[0].bullets).toHaveLength(
      profile.experiences[0]!.bullets.length
    );

    // Changing the answer drops the suggestion made from the old one.
    const edited = await ctx.app.inject({
      method: 'PATCH',
      url: `${path}/evidence-questions/question-2`,
      payload: { answer: 'Cerca de 20 mil usuários por dia.' }
    });
    expect(edited.json().evidenceQuestions.questions[1].suggestion).toBeUndefined();

    const missing = await ctx.app.inject({
      method: 'POST',
      url: `${path}/evidence-questions/question-9/polish`,
      payload: { answer: 'x' }
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('evidence answer polishing', () => {
  const question = {
    id: 'question-1',
    recordId: 'proj-1',
    question: 'Você usou Docker?',
    why: '',
    answer: ''
  };
  const withCategory: FullProfile = {
    ...profile,
    skillCategories: [
      { id: 'cat-1', profileId: 'default-profile', name: 'Ferramentas', skills: [], sortOrder: 0 }
    ]
  } as FullProfile;

  it('falls back to the question record and drops unknown ids', () => {
    expect(
      validateEvidenceSuggestion(
        { kind: 'bullet', text: ' Usou Docker no deploy. ', recordId: 'nope', note: 'ok' },
        question,
        profile,
        'now'
      )
    ).toEqual({
      kind: 'bullet',
      text: 'Usou Docker no deploy.',
      recordId: 'proj-1',
      note: 'ok',
      createdAt: 'now'
    });
    expect(
      validateEvidenceSuggestion(
        { kind: 'skill', text: 'Docker', categoryId: 'nope', note: '' },
        question,
        withCategory,
        'now'
      )
    ).toEqual({ kind: 'skill', text: 'Docker', note: '', createdAt: 'now' });
    expect(
      validateEvidenceSuggestion(
        { kind: 'skill', text: 'Docker', categoryId: 'cat-1', note: '' },
        question,
        withCategory,
        'now'
      ).categoryId
    ).toBe('cat-1');
  });

  it('turns empty or denied answers into "none" with a note', () => {
    const none = validateEvidenceSuggestion(
      { kind: 'bullet', text: '', note: '' },
      question,
      profile,
      'now'
    );
    expect(none.kind).toBe('none');
    expect(none.note).not.toBe('');
  });

  it('flags numbers the answer and record do not state', () => {
    expect(
      unsupportedSuggestionNumbers('Atendeu 10 mil usuários com 99% de uptime.', [
        '10 mil usuários'
      ])
    ).toEqual(['99%']);
  });

  it('keeps the polishing prompt grounded in the answer', () => {
    expect(polishEvidenceAnswerPrompt).toContain('Use only facts stated in answer');
    expect(polishEvidenceAnswerPrompt).toContain('kind "none"');
  });
});
