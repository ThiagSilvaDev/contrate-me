import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildResumeDataFromPlan,
  buildResumeDataFromProfile,
  type FullProfile
} from '@contrate-me/shared';
import { basePlan } from '../services/ai/plan-patcher.js';
import { renderResumeDocx } from '../services/documents/docx.js';
import { exportResumePdf } from '../services/documents/pdf-export.js';
import { buildProfile } from './fixtures.js';

const profile: FullProfile = buildProfile({
  basics: {
    fullName: 'Marina Silva',
    headline: 'Engenheira de Software',
    email: 'marina@example.com',
    phone: '+55 11 99999-0000',
    location: 'São Paulo, SP',
    githubUrl: 'https://github.com/marina',
    summary: 'Engenheira com foco em APIs & serviços <backend>.\u0007'
  },
  experiences: [
    {
      id: 'exp-1',
      profileId: 'default-profile',
      company: 'Fintech Alpha',
      role: 'Engenheira Backend',
      subtitle: 'Squad de Pagamentos',
      location: 'Remoto',
      startDate: '2022-03',
      endDate: '',
      isCurrent: true,
      sortOrder: 0,
      bullets: [
        { id: 'b-1', experienceId: 'exp-1', content: 'Construiu APIs em Node.js.', sortOrder: 0 },
        { id: 'b-2', experienceId: 'exp-1', content: 'Mentorou a equipe.', sortOrder: 1 }
      ]
    },
    {
      id: 'exp-2',
      profileId: 'default-profile',
      company: 'Agência Beta',
      role: 'Desenvolvedora Júnior',
      location: '',
      startDate: '2019-01',
      endDate: '2022-02',
      isCurrent: false,
      sortOrder: 1,
      bullets: [{ id: 'b-3', experienceId: 'exp-2', content: 'Criou portais.', sortOrder: 0 }]
    }
  ],
  educations: [
    {
      id: 'edu-1',
      profileId: 'default-profile',
      institution: 'USP',
      degree: 'Bacharelado',
      fieldOfStudy: 'Ciência da Computação',
      startDate: '2015',
      endDate: '2019',
      sortOrder: 0
    }
  ],
  skillCategories: [
    {
      id: 'sk-1',
      profileId: 'default-profile',
      name: 'Backend',
      skills: ['Node.js', 'PostgreSQL'],
      sortOrder: 0
    }
  ],
  languages: [
    {
      id: 'lang-1',
      profileId: 'default-profile',
      name: 'Inglês',
      proficiency: 'Avançado',
      sortOrder: 0
    }
  ]
});

/** The Word package parts, as text. */
function openDocx(buffer: Buffer): Record<string, string> {
  return Object.fromEntries(
    Object.entries(unzipSync(buffer)).map(([name, bytes]) => [name, strFromU8(bytes)])
  );
}

/** Every paragraph of the document body as `[style, text]`, line breaks as `\n`. */
function paragraphs(documentXml: string): [string, string][] {
  return [...documentXml.matchAll(/<w:p>(.*?)<\/w:p>/g)].map(([, inner]) => [
    inner.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? '',
    inner
      .replaceAll('<w:br/>', '\n')
      .replace(/<w:t[^>]*>(.*?)<\/w:t>|<[^>]+>/g, (_, text: string | undefined) => text ?? '')
  ]);
}

describe('renderResumeDocx', () => {
  it('writes a Word package with the résumé header and sections in the given order', () => {
    const buffer = renderResumeDocx(buildResumeDataFromProfile(profile), 'normal', [
      'skills',
      'experiences',
      'summary',
      'educations',
      'projects',
      'certifications'
    ]);
    const parts = openDocx(buffer);
    expect(Object.keys(parts).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'word/_rels/document.xml.rels',
      'word/document.xml',
      'word/numbering.xml',
      'word/styles.xml'
    ]);

    // Empty sections (projects, certifications) get no heading.
    expect(paragraphs(parts['word/document.xml'])).toEqual([
      ['ResumeName', 'Marina Silva'],
      ['Normal', 'Engenheira de Software'],
      ['Contact', 'marina@example.com | +55 11 99999-0000 | São Paulo, SP'],
      ['Contact', 'https://github.com/marina'],
      ['Heading1', 'Habilidades Técnicas'],
      ['Normal', 'Backend: Node.js, PostgreSQL'],
      ['Normal', 'Idiomas: Inglês – Avançado'],
      ['Heading1', 'Experiência Profissional'],
      ['Heading2', 'Engenheira Backend | Fintech Alpha'],
      ['ExperienceSubtitle', 'Squad de Pagamentos'],
      ['Normal', '2022-03 – Atual | Remoto'],
      ['Bullet', 'Construiu APIs em Node.js.'],
      ['Bullet', 'Mentorou a equipe.'],
      ['Heading2', 'Desenvolvedora Júnior | Agência Beta'],
      ['Normal', '2019-01 – 2022-02'],
      ['Bullet', 'Criou portais.'],
      ['Heading1', 'Resumo Profissional'],
      // XML special characters are escaped and control characters dropped.
      ['Normal', 'Engenheira com foco em APIs &amp; serviços &lt;backend&gt;.'],
      ['Heading1', 'Formação Acadêmica'],
      ['Heading2', 'Bacharelado – Ciência da Computação'],
      ['Normal', 'USP | 2015 – 2019']
    ]);
    expect(parts['word/document.xml']).toMatch(/Bullet"\/><w:numPr>.*?<w:numId w:val="1"\/>/);
    expect(parts['word/numbering.xml']).toContain('<w:numFmt w:val="bullet"/>');
  });

  it('uses the default section order when none is given', () => {
    const xml = openDocx(renderResumeDocx(buildResumeDataFromProfile(profile), 'normal', []))[
      'word/document.xml'
    ];
    const headings = paragraphs(xml)
      .filter(([style]) => style === 'Heading1')
      .map(([, text]) => text);
    expect(headings).toEqual([
      'Resumo Profissional',
      'Experiência Profissional',
      'Habilidades Técnicas',
      'Formação Acadêmica'
    ]);
  });

  it('renders only what the tailoring plan keeps, with line breaks inside a paragraph', () => {
    const plan = basePlan(profile);
    plan.experiences[1].included = false;
    plan.experiences[0].bullets[1].included = false;
    plan.summary.finalText = 'Primeira linha.\nSegunda linha.';
    plan.summary.decision = 'edited';
    const xml = openDocx(renderResumeDocx(buildResumeDataFromPlan(profile, plan), 'normal', []))[
      'word/document.xml'
    ];
    const texts = paragraphs(xml).map(([, text]) => text);

    expect(texts).toContain('Primeira linha.\nSegunda linha.');
    expect(texts).toContain('Construiu APIs em Node.js.');
    expect(texts).not.toContain('Mentorou a equipe.');
    expect(texts.join('\n')).not.toContain('Agência Beta');
  });

  it('uses smaller text and margins in the compact density', () => {
    const data = buildResumeDataFromProfile(profile);
    const normal = openDocx(renderResumeDocx(data, 'normal', []));
    const compact = openDocx(renderResumeDocx(data, 'compact', []));
    const bodySize = (styles: string) =>
      styles.match(/w:styleId="Normal".*?<w:sz w:val="(\d+)"/)?.[1];
    const margin = (document: string) => document.match(/<w:pgMar w:top="(\d+)"/)?.[1];

    expect([bodySize(normal['word/styles.xml']), bodySize(compact['word/styles.xml'])]).toEqual([
      '22',
      '20'
    ]);
    expect([margin(normal['word/document.xml']), margin(compact['word/document.xml'])]).toEqual([
      '1080',
      '810'
    ]);
    expect(paragraphs(compact['word/document.xml'])).toEqual(
      paragraphs(normal['word/document.xml'])
    );
  });
});

describe('exportResumePdf', () => {
  it('converts the Word file to a one-page PDF with LibreOffice', { timeout: 60_000 }, async () => {
    const docx = renderResumeDocx(buildResumeDataFromProfile(profile), 'normal', []);
    const { buffer, pageCount } = await exportResumePdf(docx);
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pageCount).toBe(1);
  });
});
