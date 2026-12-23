import { describe, expect, it } from 'vitest';
import {
  buildResumeDataFromProfile,
  estimateResumePages,
  type TailoredResumeData
} from '../index.js';
import { buildProfile } from './fixtures.js';

const empty = buildResumeDataFromProfile(buildProfile());

const resume = (overrides: Partial<TailoredResumeData>): TailoredResumeData => ({
  ...empty,
  ...overrides
});
const repeat = <T>(count: number, build: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => build(index));

const experience = (overrides: Partial<TailoredResumeData['experiences'][number]> = {}) => ({
  id: 'exp',
  company: 'Acme',
  role: 'Dev',
  location: '',
  startDate: '',
  endDate: '',
  isCurrent: false,
  bullets: [],
  ...overrides
});
const project = (overrides: Partial<TailoredResumeData['projects'][number]> = {}) => ({
  id: 'proj',
  name: 'App',
  roleOrContext: '',
  url: '',
  repoUrl: '',
  techStack: [],
  startDate: '',
  endDate: '',
  isCurrent: false,
  bullets: [],
  ...overrides
});
const education = (index: number) => ({
  id: `edu-${index}`,
  institution: 'USP',
  degree: 'Curso',
  fieldOfStudy: '',
  startDate: '',
  endDate: ''
});

describe('estimateResumePages', () => {
  it('counts one page as soon as anything would be printed', () => {
    expect(estimateResumePages(empty)).toBe(0);
    expect(estimateResumePages(resume({ basics: { ...empty.basics, phone: '11 9999' } }))).toBe(1);
    expect(estimateResumePages(resume({ basics: { ...empty.basics, githubUrl: 'x' } }))).toBe(1);
    expect(estimateResumePages(resume({ educations: [education(0)] }))).toBe(1);
    // Spaces alone print nothing.
    expect(estimateResumePages(resume({ basics: { ...empty.basics, summary: '  \n ' } }))).toBe(0);
  });

  it('fits more in the compact layout', () => {
    const data = resume({ educations: repeat(20, education) });
    expect(estimateResumePages(data, 'normal')).toBe(2);
    expect(estimateResumePages(data, 'compact')).toBe(1);
  });

  it.each([
    [
      'the summary',
      (size: number) => ({ basics: { ...empty.basics, summary: 'x'.repeat(86 * size) } })
    ],
    [
      'the bullets of experiences',
      (size: number) => ({
        experiences: [experience({ bullets: repeat(size, () => 'Fez algo.') })]
      })
    ],
    [
      'the bullets of projects',
      (size: number) => ({ projects: [project({ bullets: repeat(size, () => 'Fez algo.') })] })
    ],
    [
      'the skill categories',
      (size: number) => ({
        skillCategories: repeat(size, (index) => ({ id: `${index}`, name: 'Dados', skills: ['R'] }))
      })
    ],
    [
      'the languages, printed on one line',
      (size: number) => ({
        languages: repeat(size * 4, (index) => ({
          id: `${index}`,
          name: 'Português',
          proficiency: 'Nativo'
        }))
      })
    ],
    [
      'the certifications',
      (size: number) => ({
        certifications: repeat(size, (index) => ({
          id: `${index}`,
          name: 'AWS',
          issuer: '',
          issueDate: '',
          url: ''
        }))
      })
    ]
  ])('grows with %s', (_name, build) => {
    expect(estimateResumePages(resume(build(2)))).toBe(1);
    expect(estimateResumePages(resume(build(60)))).toBeGreaterThan(1);
  });

  it('counts the optional lines of each record', () => {
    // As many bare records as fit on one page: any extra line in each spills over.
    const bare = resume({ experiences: repeat(32, () => experience()) });
    expect(estimateResumePages(bare)).toBe(1);
    for (const extra of [
      { subtitle: 'Squad de Pagamentos' },
      { startDate: '2020' },
      { location: 'Remoto' },
      { isCurrent: true }
    ]) {
      const data = resume({ experiences: repeat(32, () => experience(extra)) });
      expect(estimateResumePages(data), JSON.stringify(extra)).toBe(2);
    }

    const bareProjects = resume({ projects: repeat(32, () => project()) });
    expect(estimateResumePages(bareProjects)).toBe(1);
    for (const extra of [
      { roleOrContext: 'Autora' },
      { endDate: '2024' },
      { techStack: ['Go', 'Svelte'] },
      { repoUrl: 'https://github.com/x' }
    ]) {
      const data = resume({ projects: repeat(32, () => project(extra)) });
      expect(estimateResumePages(data), JSON.stringify(extra)).toBe(2);
    }
  });

  it('counts each line of a text with line breaks, but not the blank ones', () => {
    const lines = (count: number, separator: string) =>
      resume({
        basics: { ...empty.basics, summary: repeat(count, () => 'Linha').join(separator) }
      });
    expect(estimateResumePages(lines(50, '\n'))).toBe(2);
    expect(estimateResumePages(lines(30, '\n\n\n'))).toBe(1);
  });
});
