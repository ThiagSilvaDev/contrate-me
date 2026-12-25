import type { ProfileSectionId } from './sections.js';

export const SECTION_QUERY_PARAM = 'secao';

/** URL values for `?secao=`, kept stable so links and reloads reopen the same tab. */
export const SECTION_SLUGS: Record<ProfileSectionId, string> = {
  'section-basic': 'dados',
  'section-skills': 'habilidades',
  'section-experiences': 'experiencias',
  'section-projects': 'projetos',
  'section-educations': 'formacao',
  'section-certifications': 'certificacoes'
};

export function sectionFromSlug(slug: string | null): ProfileSectionId {
  const match = Object.entries(SECTION_SLUGS).find(([, value]) => value === slug);
  return (match?.[0] as ProfileSectionId | undefined) ?? 'section-basic';
}

export function slugForSection(id: ProfileSectionId): string {
  return SECTION_SLUGS[id];
}

/**
 * Where a profile section lives. "Dados & Resumo" is the default, so it needs no query. The job
 * requirement the person came to add stays in the address while they look for its section.
 */
export function profilePath(id: ProfileSectionId, requirement?: string): string {
  const page = requirement ? `/profile/evidence/${encodeURIComponent(requirement)}` : '/profile';
  return id === 'section-basic' ? page : `${page}?${SECTION_QUERY_PARAM}=${slugForSection(id)}`;
}
