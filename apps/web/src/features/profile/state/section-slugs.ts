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

/** Where a profile section lives. "Dados & Resumo" is the default, so it needs no query. */
export function profilePath(id: ProfileSectionId): string {
  return id === 'section-basic'
    ? '/profile'
    : `/profile?${SECTION_QUERY_PARAM}=${slugForSection(id)}`;
}
