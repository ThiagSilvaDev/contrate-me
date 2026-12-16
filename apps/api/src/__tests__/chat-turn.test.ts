import { describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import type { EvidenceQuestion, FullProfile, JobAnalysis } from '@contrate-me/shared';
import { basePlan, DeepSeekService, type ChatTurnContext } from '../services/ai/index.js';
import { chatTurnPrompt } from '../services/ai/prompts.js';

const profile: FullProfile = {
  basics: {
    id: 'default-profile',
    fullName: 'Ana Costa',
    headline: 'Desenvolvedora Backend',
    email: 'ana@example.com',
    phone: '',
    location: 'SP',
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
        { id: 'b-1', experienceId: 'exp-1', content: 'Construiu APIs em Node.js.', sortOrder: 0 }
      ]
    },
    {
      id: 'exp-2',
      profileId: 'default-profile',
      company: 'Loja Y',
      role: 'Dev',
      location: '',
      startDate: '2019',
      endDate: '2021',
      isCurrent: false,
      sortOrder: 1,
      bullets: [
        { id: 'b-2', experienceId: 'exp-2', content: 'Manteve o site da loja.', sortOrder: 0 }
      ]
    }
  ],
  projects: [],
  educations: [],
  skillCategories: [
    {
      id: 'sk-1',
      profileId: 'default-profile',
      name: 'Backend',
      skills: ['Node.js', 'Docker'],
      sortOrder: 0
    }
  ],
  certifications: [],
  languages: []
};

const job: JobAnalysis = {
  title: 'Backend Engineer',
  company: 'Acme',
  location: '',
  seniority: '',
  summary: '',
  mustHaveRequirements: [{ text: 'Node.js' }],
  niceToHaveRequirements: [{ text: 'Docker' }],
  keywords: ['Node.js', 'Docker'],
  technologies: ['Node.js', 'Docker'],
  eligibility: [],
  responsibilities: []
};

const question: EvidenceQuestion = {
  id: 'question-1',
  recordId: 'exp-1',
  question: 'Você usou Docker em alguma experiência?',
  why: '',
  answer: ''
};

function service(...answers: object[]) {
  const create = vi.fn();
  for (const answer of answers) {
    create.mockResolvedValueOnce({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }]
    });
  }
  return {
    create,
    deepseek: new DeepSeekService({
      getApiKey: () => 'sk-test',
      baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
      clientFactory: () =>
        ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>
    })
  };
}

function context(overrides: Partial<ChatTurnContext> = {}): ChatTurnContext {
  return {
    profile,
    jobAnalysis: job,
    fit: null,
    plan: basePlan(profile),
    questions: [question],
    conversation: [{ role: 'assistant', text: 'Oi! [job analyzed: Backend Engineer]' }],
    references: [],
    message: 'Usei Docker para empacotar as APIs na Fintech X. Pode usar no currículo.',
    ...overrides
  };
}

describe('chat turn', () => {
  it('lets a bullet cite an answer about its own record, given in the same message', async () => {
    const { deepseek, create } = service({
      action: 'edit',
      reply: 'Incluí o Docker no bullet da Fintech X.',
      answers: [{ questionId: 'question-1', answer: 'Usei Docker para empacotar as APIs.' }],
      experiences: [
        {
          id: 'exp-1',
          bullets: [
            {
              id: 'b-1',
              proposed: 'Construiu APIs em Node.js empacotadas com Docker.',
              evidenceIds: ['b-1', 'question-1']
            }
          ]
        }
      ]
    });
    const result = await deepseek.chatTurn(context(), {
      model: 'deepseek-flash',
      reasoning: 'off'
    });

    expect(result.action).toBe('edit');
    expect(result.rejections).toEqual([]);
    expect(result.answers).toEqual([
      { questionId: 'question-1', answer: 'Usei Docker para empacotar as APIs.' }
    ]);
    expect(result.plan?.experiences[0]?.bullets[0]?.finalText).toBe(
      'Construiu APIs em Node.js empacotadas com Docker.'
    );
    const request = create.mock.calls[0]![0];
    expect(request.messages[0].content).toBe(chatTurnPrompt);
    const payload = JSON.parse(request.messages[1].content);
    expect(payload.userMessage).toContain('Usei Docker');
    expect(payload.conversation).toHaveLength(1);
    expect(payload.currentPlan.experiences[0].bullets[0]).toMatchObject({ id: 'b-1' });
  });

  it('rejects a bullet citing an answer about another record and asks again', async () => {
    const answered = { ...question, answer: 'Usei Docker na Fintech X.' };
    const crossRecord = {
      action: 'edit',
      reply: 'Incluí o Docker na Loja Y.',
      experiences: [
        {
          id: 'exp-2',
          bullets: [
            {
              id: 'b-2',
              proposed: 'Manteve o site da loja com Docker.',
              evidenceIds: ['b-2', 'question-1']
            }
          ]
        }
      ]
    };
    const { deepseek, create } = service(crossRecord, crossRecord);
    const result = await deepseek.chatTurn(context({ questions: [answered] }), {
      model: 'deepseek-flash',
      reasoning: 'off'
    });

    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]![0].messages.at(-1).content).toContain('b-2');
    expect(result.plan).toBeUndefined();
    expect(result.rejections).toEqual([expect.objectContaining({ id: 'b-2', reason: 'evidence' })]);
  });

  it('keeps only the user’s own words as answers, so the model cannot launder a claim', async () => {
    const invented = {
      action: 'edit',
      reply: 'Incluí Docker com 500 serviços.',
      answers: [{ questionId: 'question-1', answer: 'Usei Docker em 500 serviços.' }],
      experiences: [
        {
          id: 'exp-1',
          bullets: [
            {
              id: 'b-1',
              proposed: 'Construiu APIs em Node.js com Docker em 500 serviços.',
              evidenceIds: ['b-1', 'question-1']
            }
          ]
        }
      ]
    };
    const { deepseek } = service(invented, invented);
    const result = await deepseek.chatTurn(context({ message: 'Usei Docker no deploy.' }), {
      model: 'deepseek-flash',
      reasoning: 'off'
    });
    // The invented answer is replaced by what the user wrote, which has no "500".
    expect(result.answers).toEqual([
      { questionId: 'question-1', answer: 'Usei Docker no deploy.' }
    ]);
    expect(result.plan).toBeUndefined();
    expect(result.rejections).toEqual([
      expect.objectContaining({ id: 'b-1', reason: 'number', values: ['500'] })
    ]);
  });

  it('turns an edit before the first draft into the draft action', async () => {
    const { deepseek } = service({ action: 'edit', reply: 'Vou escrever o rascunho.' });
    const result = await deepseek.chatTurn(context({ plan: null }), {
      model: 'deepseek-flash',
      reasoning: 'off'
    });
    expect(result).toMatchObject({ action: 'draft', rejections: [] });
    expect(result.plan).toBeUndefined();
  });

  it('returns focus changes and plain answers without touching the plan', async () => {
    const { deepseek } = service({
      action: 'answer',
      reply: 'A vaga pede Docker como diferencial.',
      focus: [{ requirementId: 'requirement-2', focus: 'highlight' }],
      summary: { proposed: 'Ignorado.', evidenceIds: ['default-profile'] }
    });
    const result = await deepseek.chatTurn(context({ message: 'O que a vaga pede?' }), {
      model: 'deepseek-flash',
      reasoning: 'off'
    });
    expect(result).toEqual({
      action: 'answer',
      reply: 'A vaga pede Docker como diferencial.',
      rejections: [],
      answers: [],
      focus: { 'requirement-2': 'highlight' }
    });
  });
});
