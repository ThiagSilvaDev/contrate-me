import type { FullProfile } from '@vitfolio/shared';

export interface ProfileReadiness {
  hasBasicIdentity: boolean;
  hasExperiencesOrProjects: boolean;
  hasSkills: boolean;
  hasEducation: boolean;
  completedCount: number;
  totalCount: number;
  percent: number;
  isReadyForApplications: boolean;
  missingLabels: string[];
}

/** Whether the profile has no experience, project or any other item. The basic data may be filled. */
export function hasNoItems(profile: FullProfile): boolean {
  return [
    profile.experiences,
    profile.projects,
    profile.skillCategories,
    profile.educations,
    profile.certifications,
    profile.languages
  ].every((items) => items.length === 0);
}

/** What the basic data has, one name for each kind; empty when nothing is filled. */
export function filledBasics({ basics }: FullProfile): string[] {
  const kinds: [string, string[]][] = [
    ['Seu nome', [basics.fullName]],
    ['Seu cargo', [basics.headline]],
    [
      'Seus contatos',
      [
        basics.email,
        basics.phone,
        basics.location,
        basics.linkedinUrl,
        basics.githubUrl,
        basics.portfolioUrl
      ]
    ],
    ['Seu resumo', [basics.summary]]
  ];
  return kinds.filter(([, values]) => values.some((value) => value.trim())).map(([kind]) => kind);
}

/** Skills of every group, each one counted. */
export function countSkills(profile: FullProfile): number {
  return profile.skillCategories.reduce((sum, { skills }) => sum + skills.length, 0);
}

export function evaluateProfileReadiness(profile: FullProfile | null): ProfileReadiness {
  if (!profile) {
    return {
      hasBasicIdentity: false,
      hasExperiencesOrProjects: false,
      hasSkills: false,
      hasEducation: false,
      completedCount: 0,
      totalCount: 4,
      percent: 0,
      isReadyForApplications: false,
      missingLabels: ['Dados pessoais', 'Experiências ou Projetos', 'Habilidades', 'Formação']
    };
  }

  const hasBasicIdentity = Boolean(profile.basics.fullName.trim());
  const hasExperiencesOrProjects = profile.experiences.length > 0 || profile.projects.length > 0;
  const hasSkills = profile.skillCategories.some((cat) => cat.skills.length > 0);
  const hasEducation = profile.educations.length > 0;

  const checks = [
    { ok: hasBasicIdentity, label: 'Nome completo' },
    { ok: hasExperiencesOrProjects, label: 'Experiências ou Projetos' },
    { ok: hasSkills, label: 'Habilidades' },
    { ok: hasEducation, label: 'Formação' }
  ];

  const completedCount = checks.filter((c) => c.ok).length;
  const totalCount = checks.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  const isReadyForApplications = hasBasicIdentity && hasExperiencesOrProjects;
  const missingLabels = checks.filter((c) => !c.ok).map((c) => c.label);

  return {
    hasBasicIdentity,
    hasExperiencesOrProjects,
    hasSkills,
    hasEducation,
    completedCount,
    totalCount,
    percent,
    isReadyForApplications,
    missingLabels
  };
}

/** "Falta uma experiência ou um projeto": what an application cannot start without, if anything. */
export function missingForApplications(readiness: ProfileReadiness): string {
  const missing = [
    readiness.hasBasicIdentity ? '' : 'seu nome completo',
    readiness.hasExperiencesOrProjects ? '' : 'uma experiência ou um projeto'
  ].filter(Boolean);
  return missing.length
    ? `${missing.length === 1 ? 'Falta' : 'Faltam'} ${missing.join(' e ')}`
    : '';
}
