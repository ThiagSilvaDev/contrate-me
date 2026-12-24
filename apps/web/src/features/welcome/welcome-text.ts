import type { FullProfile } from '@vitfolio/shared';
import { formatNumber } from '$lib/format.js';
import { countSkills, evaluateProfileReadiness } from '$lib/readiness.js';
import { profilePath } from '../profile/state/section-slugs.js';
import type { AiAccess } from './ai-access.js';

export const firstNameOf = (fullName: string): string => fullName.trim().split(/\s+/)[0] ?? '';

/** What the profile has now, in the order of the profile page: "2 experiências", "1 projeto". */
export function profileCounts(profile: FullProfile): string[] {
  const counts: [number, string, string][] = [
    [profile.experiences.length, 'experiência', 'experiências'],
    [profile.projects.length, 'projeto', 'projetos'],
    [countSkills(profile), 'habilidade', 'habilidades'],
    [profile.languages.length, 'idioma', 'idiomas'],
    [profile.educations.length, 'formação', 'formações'],
    [profile.certifications.length, 'certificação', 'certificações']
  ];
  return counts
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${formatNumber(count)} ${count === 1 ? one : many}`);
}

export interface NextStep {
  title: string;
  message: string;
  action: string;
  path: string;
}

/** The end of the welcome: what the profile allows now and the one thing to do next. */
export function nextStepAfterWelcome(profile: FullProfile, ai: AiAccess): NextStep {
  const { hasBasicIdentity, hasExperiencesOrProjects } = evaluateProfileReadiness(profile);
  const firstName = firstNameOf(profile.basics.fullName);
  const named = (greeting: string) => (firstName ? `${greeting}, ${firstName}.` : `${greeting}.`);

  if (!hasExperiencesOrProjects && !hasBasicIdentity) {
    return {
      title: 'Bom começo.',
      message:
        'Para criar um currículo, ainda faltam o seu nome e uma experiência ou um projeto. Dá para contar aos poucos.',
      action: 'Completar meus dados',
      path: '/profile'
    };
  }
  if (!hasExperiencesOrProjects) {
    return {
      title: named('Bom começo'),
      message:
        'Para criar um currículo, falta contar uma experiência ou um projeto. Vale emprego, estágio, voluntariado ou trabalho por conta própria.',
      action: 'Adicionar uma experiência',
      path: profilePath('section-experiences')
    };
  }
  if (!hasBasicIdentity) {
    return {
      title: named('Quase lá'),
      message: 'Falta só o seu nome para criar o primeiro currículo.',
      action: 'Completar meus dados',
      path: '/profile'
    };
  }
  if (ai === 'other-model') {
    return {
      title: `${named('Pronto')} Seu perfil está salvo.`,
      message:
        'O modelo de IA escolhido não está disponível. Escolha outro para criar o primeiro currículo.',
      action: 'Escolher outro modelo',
      path: '/settings/ai'
    };
  }
  if (ai === 'none') {
    return {
      title: `${named('Pronto')} Seu perfil está salvo.`,
      message:
        'Quando a IA estiver ligada por aqui, é só colar uma vaga para criar o primeiro currículo.',
      action: 'Ver meu perfil',
      path: '/profile'
    };
  }
  return {
    title: `${named('Pronto')} Já dá para criar um currículo.`,
    message:
      'Achou uma vaga que interessa? Cole o texto dela, e a IA prepara o primeiro rascunho para você revisar.',
    action: 'Colar uma vaga',
    path: '/applications/new'
  };
}
