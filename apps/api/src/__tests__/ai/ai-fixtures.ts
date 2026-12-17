import { vi } from 'vitest';
import type OpenAI from 'openai';
import type { FullProfile, JobAnalysis, ModelChoice } from '@contrate-me/shared';
import { AiService, type ChatEditContext } from '../../services/ai/index.js';
import { buildProfile } from '../fixtures.js';

/** Shared data and provider stubs of the AI client tests. */

export const FLASH: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };
export const FLASH_THINKING: ModelChoice = { model: 'deepseek-flash', reasoning: 'high' };

export const mockProfile = buildProfile({
  basics: {
    fullName: 'Ana Costa',
    headline: 'Desenvolvedora Backend',
    email: 'ana@example.com',
    location: 'SP',
    summary: 'Desenvolvedora Node.js com 4 anos de experiência.'
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'default-profile',
      company: 'Fintech X',
      role: 'Backend Dev',
      location: 'Remoto',
      startDate: '2022',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [
        {
          id: 'b-1',
          experienceId: 'exp-1',
          content: 'Construiu APIs em Node.js e PostgreSQL.',
          sortOrder: 0
        }
      ]
    }
  ],
  educations: [
    {
      id: 'edu-1',
      profileId: 'default-profile',
      institution: 'USP',
      degree: 'CC',
      fieldOfStudy: '',
      startDate: '2018',
      endDate: '2021',
      sortOrder: 0
    }
  ],
  skillCategories: [
    {
      id: 'sk-1',
      profileId: 'default-profile',
      name: 'Backend',
      skills: ['Node.js', 'PostgreSQL', 'Docker'],
      sortOrder: 0
    }
  ]
});

export const mockJobAnalysis: JobAnalysis = {
  title: 'Backend Engineer',
  company: 'Acme',
  location: 'Remoto',
  seniority: 'Pleno',
  summary: 'API em Node.js e Docker.',
  mustHaveRequirements: [{ text: 'Node.js' }, { text: 'PostgreSQL' }],
  niceToHaveRequirements: [{ text: 'Docker' }],
  keywords: ['Node.js', 'PostgreSQL', 'Docker'],
  technologies: ['Node.js', 'PostgreSQL', 'Docker'],
  eligibility: [],
  responsibilities: ['Desenvolver APIs']
};

export const profileWithProject: FullProfile = {
  ...mockProfile,
  projects: [
    {
      id: 'proj-1',
      profileId: 'default-profile',
      name: 'PulseMetrics',
      roleOrContext: 'Autora',
      techStack: ['Docker'],
      startDate: '2024',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      url: 'https://pulse.example',
      repoUrl: 'https://git.example/private',
      bullets: [
        {
          id: 'pb-1',
          projectId: 'proj-1',
          content: 'Executou os serviços em Docker.',
          sortOrder: 0
        }
      ]
    }
  ],
  certifications: [
    {
      id: 'cert-1',
      profileId: 'default-profile',
      name: 'Cloud practitioner',
      issuer: 'Example',
      issueDate: '2025',
      url: 'https://example.com/profile/certificate',
      sortOrder: 0
    }
  ],
  languages: [
    {
      id: 'lang-1',
      profileId: 'default-profile',
      name: 'English',
      proficiency: 'B2',
      sortOrder: 0
    }
  ]
};

export function completion(value: unknown, reasoning?: string, finishReason = 'stop') {
  return {
    choices: [
      {
        finish_reason: finishReason,
        message: {
          content: typeof value === 'string' ? value : JSON.stringify(value),
          reasoning_content: reasoning
        }
      }
    ]
  };
}

export function mockService(...responses: ReturnType<typeof completion>[]) {
  const create = vi.fn();
  for (const response of responses) create.mockResolvedValueOnce(response);
  const service = new AiService({
    getApiKey: () => 'sk-test',
    baseUrls: { deepseek: 'https://api.deepseek.com', openai: 'https://api.openai.com/v1' },
    clientFactory: () => ({ chat: { completions: { create } } }) as unknown as Pick<OpenAI, 'chat'>
  });
  return { service, create };
}

/** A chat edit answer of the model. */
export const edit = (patch: object) => completion({ action: 'edit', reply: 'Pronto.', ...patch });

/** Runs a chat edit over a plan, outside any conversation. */
export const editPlan = (
  service: AiService,
  input: Pick<ChatEditContext, 'plan' | 'message'> & Partial<ChatEditContext>
) =>
  service.chatEdit(
    {
      profile: mockProfile,
      jobAnalysis: mockJobAnalysis,
      fit: null,
      questions: [],
      conversation: [],
      references: [],
      ...input
    },
    FLASH
  );
