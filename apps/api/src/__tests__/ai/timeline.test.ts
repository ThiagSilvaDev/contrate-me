import { describe, expect, it } from 'vitest';
import type { FullProfile } from '@contrate-me/shared';
import { parseResumeMonth, profileTimeline, timelineEvidence } from '../../services/ai/timeline.js';

function experience(
  id: string,
  startDate: string,
  endDate: string,
  isCurrent = false,
  { role = 'Dev', bullets = [] as string[] } = {}
) {
  return {
    id,
    profileId: 'default-profile',
    company: 'Empresa',
    role,
    location: '',
    startDate,
    endDate,
    isCurrent,
    sortOrder: 0,
    bullets: bullets.map((content, index) => ({
      id: `${id}-b${index}`,
      experienceId: id,
      content,
      sortOrder: index
    }))
  };
}

function profileWith(experiences: ReturnType<typeof experience>[]): FullProfile {
  return {
    basics: {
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

describe('timelineEvidence', () => {
  const now = new Date(2026, 11, 4);

  it('floors the total over overlapping and current roles, in both languages', () => {
    const profile = profileWith([
      experience('exp-1', 'Jan 2020', 'Dez 2021'),
      experience('exp-2', 'Jun 2021', 'Mar 2022'),
      experience('exp-3', 'Jan 2026', '', true)
    ]);
    // Jan 2020 – Mar 2022 (27 months) plus Jan – Dec 2026 (12 months): 39 months.
    expect(timelineEvidence(profile, now, [])).toEqual([
      {
        id: 'timeline-total',
        text: '3 anos de experiência profissional (3 years of professional experience)',
        years: 3
      }
    ]);
  });

  it('counts each term over the experiences that mention it, without double-counting', () => {
    const profile = profileWith([
      experience('exp-1', 'Jan 2020', 'Dez 2021', false, { bullets: ['APIs em Node.js.'] }),
      experience('exp-2', 'Jun 2021', 'Mar 2022', false, { role: 'Dev Node.js' }),
      experience('exp-3', 'Jan 2026', '', true, { bullets: ['Rotinas em Python.'] })
    ]);
    expect(
      timelineEvidence(profile, now, ['Node.js', 'node.js', 'Python', 'Docker', 'Java'])
    ).toEqual([
      {
        id: 'timeline-total',
        text: '3 anos de experiência profissional (3 years of professional experience)',
        years: 3
      },
      {
        id: 'timeline-node-js',
        text: '2 anos de experiência com Node.js (2 years of experience with Node.js)',
        years: 2
      },
      {
        id: 'timeline-python',
        text: '1 ano de experiência com Python (1 year of experience with Python)',
        years: 1
      }
    ]);
  });

  it('reads year-only dates as a lower bound and skips less than a year', () => {
    // Mid-year reading would give 37 months; the lower bound is Dec 2020 – Jan 2023.
    expect(timelineEvidence(profileWith([experience('exp-1', '2020', '2023')]), now, [])).toEqual([
      {
        id: 'timeline-total',
        text: '2 anos de experiência profissional (2 years of professional experience)',
        years: 2
      }
    ]);
    expect(timelineEvidence(profileWith([experience('exp-1', '2023', '2023')]), now, [])).toEqual(
      []
    );
    expect(
      timelineEvidence(profileWith([experience('exp-1', 'Mar 2026', '', true)]), now, [])
    ).toEqual([]);
  });

  it('gives terms with the same slug distinct ids', () => {
    const profile = profileWith([
      experience('exp-1', 'Jan 2020', 'Dez 2021', false, { bullets: ['Serviços em C++ e C#.'] })
    ]);
    expect(timelineEvidence(profile, now, ['C++', 'C#']).map(({ id }) => id)).toEqual([
      'timeline-total',
      'timeline-c',
      'timeline-c-2'
    ]);
  });
});
