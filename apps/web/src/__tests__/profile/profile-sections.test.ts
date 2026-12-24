import { describe, expect, it } from 'vitest';
import {
  profilePath,
  SECTION_SLUGS,
  sectionFromSlug
} from '../../features/profile/state/section-slugs.js';
import { PROFILE_SECTIONS, type ProfileSectionId } from '../../features/profile/state/sections.js';
import { buildFilledProfile } from './import/import-fixtures.js';

describe('profile section slugs', () => {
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

describe('the number next to a section', () => {
  it('counts each skill and language, not the groups of skills', () => {
    const profile = buildFilledProfile();
    profile.skillCategories[0]!.skills = ['Node.js', 'Python', 'Go'];
    const skills = PROFILE_SECTIONS.find(({ id }) => id === 'section-skills')!;
    expect(skills.getCount!(profile)).toBe(4);
  });
});
