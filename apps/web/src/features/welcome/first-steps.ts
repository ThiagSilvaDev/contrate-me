import {
  canBeSubmitted,
  type ApplicationSummary,
  type FullProfile,
  type ModelOption
} from '@vitfolio/shared';
import { applicationPath } from '$lib/paths.js';
import { evaluateProfileReadiness } from '$lib/readiness.js';
import { profilePath } from '../profile/state/section-slugs.js';
import type { AiAccess } from './ai-access.js';

export interface FirstStep {
  label: string;
  done: boolean;
  /** What the button of the step says and opens; absent when the step is done on this page. */
  action?: string;
  path?: string;
  /** How to do the step, what is in its way, or which application it is about. */
  note?: string;
}

type StepAction = Pick<FirstStep, 'action' | 'path' | 'note'>;

const NO_AI = 'A IA ainda não está ligada por aqui.';

function createApplication(ai: AiAccess): StepAction {
  switch (ai) {
    case 'ready':
      return { note: 'Cole o texto da vaga no campo abaixo.' };
    case 'other-model':
      return {
        action: 'Escolher outro modelo',
        path: '/settings/ai',
        note: 'O modelo de IA escolhido não está disponível.'
      };
    case 'none':
      return { note: `${NO_AI} Quando estiver, é só colar uma vaga.` };
  }
}

/** Another model is chosen in the conversation itself, and generating a draft needs no AI. */
function continueApplication(application: ApplicationSummary, ai: AiAccess): StepAction {
  if (ai === 'none' && application.status !== 'reviewing') {
    return { note: `${NO_AI} Quando estiver, é só continuar a candidatura.` };
  }
  const { id, jobTitle, companyName } = application;
  return {
    action: 'Continuar',
    path: applicationPath(id),
    note: [jobTitle, companyName].filter(Boolean).join(' · ')
  };
}

/** The way to the first résumé, each step read from what the person really has. */
export function firstSteps(
  profile: FullProfile,
  applications: readonly ApplicationSummary[],
  /** Whether the AI can run with this model, or with the default one. */
  aiAccess: (model?: ModelOption) => AiAccess
): FirstStep[] {
  const { hasBasicIdentity, hasExperiencesOrProjects } = evaluateProfileReadiness(profile);
  const latest = applications[0];
  return [
    {
      label: 'Coloque seu nome no perfil',
      done: hasBasicIdentity,
      action: 'Começar',
      path: '/profile'
    },
    {
      label: 'Conte uma experiência ou um projeto',
      done: hasExperiencesOrProjects,
      action: 'Adicionar',
      path: profilePath('section-experiences')
    },
    {
      label: 'Crie a primeira candidatura',
      done: applications.length > 0,
      ...createApplication(aiAccess())
    },
    {
      label: 'Gere o primeiro currículo',
      done: applications.some(canBeSubmitted),
      ...(latest && continueApplication(latest, aiAccess(latest.modelUsed)))
    }
  ];
}
