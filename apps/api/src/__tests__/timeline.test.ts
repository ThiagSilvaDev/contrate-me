import { describe, expect, it } from 'vitest';
import type { FullProfile } from '@contrate-me/shared';
import { parseResumeMonth, profileTimeline } from '../services/ai/timeline.js';

function experience(id: string, startDate: string, endDate: string, isCurrent = false) {
  return {
    id,
    profileId: 'default-profile',
    company: 'Empresa',
    role: 'Dev',
    location: '',
    startDate,
    endDate,
    isCurrent,
    sortOrder: 0,
    bullets: []
  };
}

function profileWith(experiences: ReturnType<typeof experience>[]): FullProfile {
  return {
    profile: {
      id: 'default-profile',
      fullName: '',
      headline: '',
      email: '',
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      summary: '',
      updatedAt: ''
    },
    experiences,
    projects: [],
    educations: [],
    skillCategories: [],
    certifications: [],
    languages: []
  } as FullProfile;
}

describe('parseResumeMonth', () => {
  it.each([
    ['2023', { year: 2023, month: null }],
    ['Mar 2023', { year: 2023, month: 3 }],
    ['março de 2023', { year: 2023, month: 3 }],
    ['Setembro/2021', { year: 2021, month: 9 }],
    ['03/2023', { year: 2023, month: 3 }],
    ['15/11/2020', { year: 2020, month: 11 }],
    ['2023-07', { year: 2023, month: 7 }],
    ['Dec 2019', { year: 2019, month: 12 }],
    ['Atual', null],
    ['', null]
  ])('reads %j', (text, expected) => {
    expect(parseResumeMonth(text)).toEqual(expected);
  });
});

describe('profileTimeline', () => {
  const now = new Date(2026, 11, 4);

  it('counts inclusive months, current roles up to the reference date, and overlaps once', () => {
    const timeline = profileTimeline(
      profileWith([
        experience('exp-1', 'Jan 2020', 'Dez 2021'),
        experience('exp-2', 'Jun 2021', 'Mar 2022'),
        experience('exp-3', 'Jan 2026', '', true)
      ]),
      now
    );
    expect(timeline).toEqual({
      referenceDate: '2026-12-04',
      experiences: [
        { id: 'exp-1', durationMonths: 24 },
        { id: 'exp-2', durationMonths: 10 },
        { id: 'exp-3', durationMonths: 12 }
      ],
      projects: [],
      totalExperienceMonths: 27 + 12
    });
  });

  it('flags year-only dates and skips records whose period cannot be computed', () => {
    const timeline = profileTimeline(
      profileWith([
        experience('exp-1', '2018', '2020'),
        experience('exp-2', 'Mar 2022', ''),
        experience('exp-3', 'Mar 2023', 'Jan 2022')
      ]),
      now
    );
    expect(timeline.experiences).toEqual([{ id: 'exp-1', durationMonths: 25, approximate: true }]);
    expect(timeline.totalExperienceMonths).toBe(25);
    expect(timeline.totalApproximate).toBe(true);
  });
});
