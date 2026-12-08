import type { FullProfile } from '@contrate-me/shared';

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

  const hasBasicIdentity = Boolean(profile.profile.fullName.trim());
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
