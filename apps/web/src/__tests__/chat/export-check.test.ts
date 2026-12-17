import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RESUME_SECTION_ORDER,
  type ApplicationDetail,
  type FitRequirement,
  type FullProfile
} from '@contrate-me/shared';
import { exportCheck } from '../../features/chat/dialogs/export-check.js';

const profile = (basics: Partial<FullProfile['basics']> = {}): FullProfile => ({
  basics: {
    id: 'p',
    updatedAt: '',
    fullName: 'Ana',
    headline: 'Dev',
    email: 'ana@example.com',
    phone: '11 99999-0000',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    summary: 'Resumo.',
    ...basics
  },
  experiences: [],
  educations: [],
  projects: [],
  skillCategories: [],
  certifications: [],
  languages: []
});

const requirement = (
  text: string,
  status: FitRequirement['status'],
  priority: FitRequirement['priority'] = 'required'
) => ({ id: text, text, status, priority, evidenceIds: [], focus: 'normal', note: '' });

const application = (overrides: object = {}) =>
  ({
    id: 'app',
    densityPreset: 'normal',
    tailoringPlan: null,
    fitAssessment: null,
    jobAnalysis: null,
    hasDocx: false,
    hasPdf: false,
    ...overrides
  }) as unknown as ApplicationDetail;

const check = (app: ApplicationDetail, who = profile()) =>
  exportCheck(app, who, DEFAULT_RESUME_SECTION_ORDER);
const find = (items: ReturnType<typeof check>, id: string) => items.find((item) => item.id === id);

describe('exportCheck', () => {
  it('has nothing to point out when everything is fine', () => {
    const items = check(
      application({ fitAssessment: { requirements: [requirement('Node.js', 'supported')] } })
    );
    expect(items.map(({ id, level }) => [id, level])).toEqual([
      ['contact', 'ok'],
      ['pages', 'ok'],
      ['requirements', 'ok']
    ]);
    expect(find(items, 'pages')?.title).toBe('Cerca de 1 página');
  });

  it('asks to look at more than two pages', () => {
    const items = check(application(), profile({ summary: 'linha\n'.repeat(120) }));
    expect(items[0]).toMatchObject({ id: 'pages', level: 'attention' });
    expect(items[0]?.title).toMatch(/^Cerca de [3-9] páginas$/);
  });

  it('names required requirements without or with partial evidence', () => {
    const items = check(
      application({
        fitAssessment: {
          requirements: [
            requirement('AWS', 'missing'),
            requirement('Go', 'missing'),
            requirement('Docker', 'partial'),
            requirement('Rust', 'missing', 'preferred')
          ]
        }
      })
    );
    expect(find(items, 'missing')).toMatchObject({
      level: 'attention',
      title: '2 requisitos obrigatórios sem evidência',
      detail: 'AWS, Go'
    });
    expect(find(items, 'partial')).toMatchObject({
      title: '1 requisito obrigatório com evidência parcial',
      detail: 'Docker'
    });
    expect(find(items, 'requirements')).toBeUndefined();
  });

  it('lists eligibility conditions and missing contact data', () => {
    const items = check(
      application({ jobAnalysis: { eligibility: ['CNH B'] } }),
      profile({ email: ' ', phone: '' })
    );
    expect(find(items, 'eligibility')).toMatchObject({
      level: 'attention',
      title: '1 condição da vaga para confirmar',
      detail: 'CNH B'
    });
    expect(find(items, 'contact')?.title).toBe('Faltam e-mail e telefone no currículo');
    expect(find(check(application(), profile({ phone: '' })), 'contact')?.title).toBe(
      'Falta telefone no currículo'
    );
  });

  it('says when the files already match the résumé', () => {
    const files = { hasDocx: true, hasPdf: true, docxMatchesPlan: true, pdfMatchesPlan: true };
    expect(find(check(application(files)), 'files')).toMatchObject({
      level: 'ok',
      detail: 'Gerar de novo substitui os dois.'
    });
    expect(find(check(application({ ...files, hasPdf: false })), 'files')?.title).toBe(
      'O Word atual já corresponde ao currículo'
    );
    expect(find(check(application({ ...files, pdfMatchesPlan: false })), 'files')).toBeUndefined();
  });
});
