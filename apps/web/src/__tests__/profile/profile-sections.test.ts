import { describe, expect, it } from 'vitest';
import {
  profilePath,
  SECTION_SLUGS,
  sectionFromSlug,
  slugForSection
} from '../../features/profile/state/section-slugs.js';
import type { ProfileSectionId } from '../../features/profile/state/sections.js';

describe('profile section slugs', () => {
  it('round-trips every section through a unique URL slug', () => {
    const ids = Object.keys(SECTION_SLUGS) as ProfileSectionId[];
    for (const id of ids) {
      expect(sectionFromSlug(slugForSection(id))).toBe(id);
    }
    expect(new Set(Object.values(SECTION_SLUGS)).size).toBe(ids.length);
  });

  it('falls back to personal data for missing or unknown slugs', () => {
    expect(sectionFromSlug(null)).toBe('section-basic');
    expect(sectionFromSlug('inexistente')).toBe('section-basic');
  });
});

describe('profilePath', () => {
  it('points each section at its own query and the default one at the bare path', () => {
    expect(profilePath('section-basic')).toBe('/profile');
    expect(profilePath('section-skills')).toBe('/profile?secao=habilidades');
    const ids = Object.keys(SECTION_SLUGS) as ProfileSectionId[];
    // Every path reopens the section it names.
    for (const id of ids) {
      const query = new URLSearchParams(profilePath(id).split('?')[1] ?? '');
      expect(sectionFromSlug(query.get('secao'))).toBe(id);
    }
  });
});
