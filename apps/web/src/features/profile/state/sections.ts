import { Award, Briefcase, FolderGit2, GraduationCap, UserRound, Wrench } from '@lucide/svelte';
import type { FullProfile } from '@vitfolio/shared';
import { countSkills } from '../../../lib/readiness.js';

export type ProfileSectionId =
  | 'section-basic'
  | 'section-experiences'
  | 'section-projects'
  | 'section-educations'
  | 'section-skills'
  | 'section-certifications';

export type AddModalType =
  | 'experience'
  | 'project'
  | 'education'
  | 'skillCategory'
  | 'language'
  | 'certification';

export interface ProfileSectionMeta {
  id: ProfileSectionId;
  label: string;
  icon: typeof UserRound;
  getCount?: (profile: FullProfile) => number;
}

export const PROFILE_SECTIONS: readonly ProfileSectionMeta[] = [
  { id: 'section-basic', label: 'Dados e resumo', icon: UserRound },
  {
    id: 'section-experiences',
    label: 'Experiências',
    icon: Briefcase,
    getCount: (profile) => profile.experiences.length
  },
  {
    id: 'section-projects',
    label: 'Projetos',
    icon: FolderGit2,
    getCount: (profile) => profile.projects.length
  },
  {
    id: 'section-skills',
    label: 'Habilidades',
    icon: Wrench,
    getCount: (profile) => countSkills(profile) + profile.languages.length
  },
  {
    id: 'section-educations',
    label: 'Formação',
    icon: GraduationCap,
    getCount: (profile) => profile.educations.length
  },
  {
    id: 'section-certifications',
    label: 'Certificações',
    icon: Award,
    getCount: (profile) => profile.certifications.length
  }
];
