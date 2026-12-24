import { describe, expect, it } from 'vitest';
import {
  findSameCertification,
  findSameEducation,
  findSameExperience,
  findSameLanguage,
  findSameProject,
  findSameSkillCategory,
  ImportCvTextInputSchema,
  MAX_CV_TEXT_LENGTH,
  newBullets,
  newSkills,
  ProfileImportInputSchema
} from '../index.js';

describe('repeated items', () => {
  const job = { company: 'Acme Tech', role: 'Engenheira de Software', startDate: 'Jan 2019' };

  it('takes one job in other words for the same', () => {
    expect(
      findSameExperience(
        { company: 'ACME  tech.', role: 'engenheira de software', startDate: '01/2019' },
        [job]
      )
    ).toBe(job);
    expect(findSameExperience({ ...job, startDate: '' }, [job])).toBe(job);
  });

  it('keeps a promotion and a return to the company apart', () => {
    expect(findSameExperience({ ...job, role: 'Tech Lead' }, [job])).toBeUndefined();
    expect(findSameExperience({ ...job, startDate: '2023' }, [job])).toBeUndefined();
    expect(findSameExperience({ company: '', role: '', startDate: '' }, [job])).toBeUndefined();
  });

  it.each([
    ['jan/21', 'Mar 2023', false],
    ['jan/21', 'fev/21', false],
    ['Jan 2021', 'Set 2021', false],
    ['01/21', '09/2021', false],
    ['jan/21', 'Janeiro de 2021', true],
    ["Jan '21", '01/2021', true],
    ['jan/21', '2021', true],
    ['jan/98', '1998', true],
    ['começo do ano', 'jan/21', false],
    ['', 'jan/21', true]
  ])('compares the starts %j and %j', (startDate, other, isSame) => {
    const found = findSameExperience({ ...job, startDate }, [{ ...job, startDate: other }]);
    expect(Boolean(found)).toBe(isSame);
  });

  it('compares the other sections by what names them', () => {
    const degree = { institution: 'USP', degree: 'Bacharelado', fieldOfStudy: 'Direito' };
    expect(findSameEducation({ ...degree, fieldOfStudy: '' }, [degree])).toBe(degree);
    expect(findSameEducation({ ...degree, degree: 'Mestrado' }, [degree])).toBeUndefined();
    const certification = { name: 'AWS Solutions Architect', issuer: 'Amazon' };
    expect(
      findSameCertification({ name: 'AWS Solutions Architect', issuer: '' }, [certification])
    ).toBe(certification);
    expect(findSameLanguage({ name: 'ingles' }, [{ name: 'Inglês' }])).toBeDefined();
    expect(findSameProject({ name: 'Pulse Metrics' }, [{ name: 'Outro' }])).toBeUndefined();
    expect(findSameSkillCategory({ name: 'BACKEND' }, [{ name: 'Backend' }])).toBeDefined();
  });

  it('finds the skills and bullets that are new', () => {
    expect(
      newSkills(['JS', 'C#', 'c#', 'C++', 'Excel'], [{ skills: ['JavaScript', 'C'] }])
    ).toEqual(['C#', 'C++', 'Excel']);
    expect(
      newBullets(['Criou APIs.', 'Liderou  o time', 'liderou o time.'], [{ content: 'criou APIs' }])
    ).toEqual(['Liderou  o time']);
  });
});

describe('import schemas', () => {
  it('asks for a CV of a reasonable size', () => {
    const message = (text: string) =>
      ImportCvTextInputSchema.safeParse({ text }).error?.issues[0]?.message;
    expect(message('Maria')).toContain('muito curto');
    expect(message('a'.repeat(MAX_CV_TEXT_LENGTH + 1))).toContain('30 mil caracteres');
    expect(message('a'.repeat(MAX_CV_TEXT_LENGTH))).toBeUndefined();
  });

  it('fills in what is missing from a reviewed import, and refuses an incomplete item', () => {
    expect(ProfileImportInputSchema.parse({ basics: { email: 'a@b.c' } })).toMatchObject({
      basics: { email: 'a@b.c' },
      replaceBasics: [],
      experiences: []
    });
    const experience = { company: 'Acme', role: 'Dev', startDate: '' };
    const refused = ProfileImportInputSchema.safeParse({ experiences: [experience] });
    expect(refused.error?.issues[0]?.path).toEqual(['experiences', 0, 'startDate']);
  });
});
