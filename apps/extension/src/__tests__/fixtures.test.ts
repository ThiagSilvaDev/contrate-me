import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { EXTRACTORS, extractJobFromDocument, SOURCE_LABELS } from '../extractors/index.js';

/** Collapses whitespace, so line wrapping in the fixture source does not matter. */
function flat(text: string): string {
  return text.replace(/\s+/g, ' ');
}

function loadFixture(name: string, url: string): Document {
  const html = readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
  return new JSDOM(html, { url }).window.document;
}

interface FixtureCase {
  fixture: string;
  url: string;
  source: string;
  strategy: string;
  canonicalUrl?: string;
  title?: string;
  company?: string;
  contains: string[];
  excludes?: string[];
}

const CASES: FixtureCase[] = [
  {
    fixture: 'linkedin-classic.html',
    url: 'https://www.linkedin.com/jobs/search/?currentJobId=4492647173&keywords=TypeScript',
    source: 'linkedin',
    strategy: 'selector:.jobs-description__content .jobs-box__html-content',
    canonicalUrl: 'https://www.linkedin.com/jobs/view/4492647173/',
    title: 'Engenheira de Software Sênior',
    company: 'Acme Brasil',
    contains: ['TypeScript, Node.js, PostgreSQL', 'Trabalho colaborativo'],
    excludes: ['Sobre a vaga', 'Veja como você se compara', 'Analista de Dados']
  },
  {
    fixture: 'linkedin-public.html',
    url: 'https://br.linkedin.com/jobs/view/pessoa-desenvolvedora-backend-123456?trk=public',
    source: 'linkedin',
    strategy: 'selector:.show-more-less-html__markup',
    canonicalUrl: 'https://br.linkedin.com/jobs/view/123456/',
    title: 'Pessoa Desenvolvedora Backend',
    company: 'Fintech XP',
    // A posting's own "Sobre a empresa" section stays when it is inside the description.
    contains: ['Somos uma fintech com 200 pessoas.', 'TypeScript avançado'],
    excludes: ['Exibir mais', 'LinkedIn Corporation']
  },
  {
    fixture: 'linkedin-sdui.html',
    url: 'https://www.linkedin.com/jobs/search-results/?currentJobId=4474295956&keywords=estagio',
    source: 'linkedin',
    strategy: 'sdui-expandable-text',
    canonicalUrl: 'https://www.linkedin.com/jobs/view/4474295956/',
    title: 'Estágio em Desenvolvimento de Soluções',
    company: 'Brasoftware',
    contains: ['Venha fazer parte do Time Brasoftware!', 'C#, Python, Git e Azure'],
    excludes: ['Maria Samara', '… mais', 'fundada em 1987', 'Empresa da Lista']
  },
  {
    fixture: 'linkedin-obfuscated.html',
    url: 'https://www.linkedin.com/jobs/search-results/?currentJobId=4492647173&keywords=estagio',
    source: 'linkedin',
    strategy: 'about-heading',
    title: 'Estagiário em Desenvolvimento de Software',
    company: '4DF Connect',
    contains: ['JavaScript e TypeScript'],
    excludes: ['66 resultados', 'Mottu', 'Premium', '9.940 seguidores', 'Maria Samara']
  },
  {
    fixture: 'linkedin-text-boundaries.html',
    url: 'https://www.linkedin.com/jobs/view/77777/',
    source: 'linkedin',
    strategy: 'text-boundaries',
    title: 'Staff Platform Engineer',
    company: 'Globex',
    contains: ['Own the developer platform', 'Terraform, on-call experience.'],
    excludes: ['Defina um alerta', 'Platform Engineer em São Paulo']
  },
  {
    fixture: 'gupy.html',
    url: 'https://empresa.gupy.io/jobs/987654?jobBoardSource=gupy_public_page',
    source: 'gupy',
    strategy: 'selector:[data-testid="job-description"]',
    title: 'Pessoa Desenvolvedora Full-Stack',
    company: 'Tech Gupy',
    contains: ['Svelte, TypeScript', 'Conhecimento de SQL']
  },
  {
    fixture: 'greenhouse.html',
    url: 'https://job-boards.greenhouse.io/initech/jobs/4012345',
    source: 'greenhouse',
    strategy: 'selector:.job__description',
    title: 'Senior Data Engineer',
    company: 'Initech',
    contains: ['Spark, Kafka and dbt', 'Strong SQL and Python'],
    excludes: ['First name']
  },
  {
    fixture: 'lever.html',
    url: 'https://jobs.lever.co/hooli/0b1c2d3e-4f50-6789-abcd-ef0123456789',
    source: 'lever',
    strategy: 'selector:[data-qa="job-description"]',
    title: 'Frontend Engineer, Growth',
    company: 'Hooli',
    contains: ['React, TypeScript and a modern design system']
  },
  {
    fixture: 'ashby.html',
    url: 'https://jobs.ashbyhq.com/piedpiper/5c6d7e8f-0000-1111-2222-333344445555',
    source: 'ashby',
    strategy: 'selector:[class*="jobDescription"]',
    title: 'Machine Learning Engineer',
    company: 'Pied Piper',
    contains: ['PyTorch, CUDA and Rust', 'Published research is a plus']
  },
  {
    fixture: 'workday.html',
    url: 'https://corp.wd5.myworkdayjobs.com/en-US/careers/job/Backend-Dev_R123',
    source: 'workday',
    strategy: 'selector:[data-automation-id="jobPostingDescription"]',
    title: 'Backend Engineer',
    contains: ['Docker, and Kubernetes']
  },
  {
    fixture: 'indeed.html',
    url: 'https://br.indeed.com/viewjob?jk=a1b2c3d4e5f6&from=serp',
    source: 'indeed',
    strategy: 'selector:#jobDescriptionText',
    title: 'Analista de Suporte N2',
    company: 'Umbrella Tecnologia',
    contains: ['servidores Linux', 'Disponibilidade para escala']
  }
];

describe('extractors on HTML fixtures', () => {
  it.each(CASES)('$fixture → $source ($strategy)', (testCase) => {
    const doc = loadFixture(testCase.fixture, testCase.url);
    const result = extractJobFromDocument(doc, testCase.url);

    expect(result).toMatchObject({
      source: testCase.source,
      sourceLabel: SOURCE_LABELS[result.source],
      strategy: testCase.strategy,
      title: testCase.title,
      company: testCase.company
    });
    if (testCase.canonicalUrl) expect(result.url).toBe(testCase.canonicalUrl);
    if (testCase.title) expect(result.rawJobText).toContain(`Cargo: ${testCase.title}`);
    const text = flat(result.rawJobText);
    for (const expected of testCase.contains) expect(text).toContain(expected);
    for (const unexpected of testCase.excludes ?? []) expect(text).not.toContain(unexpected);
  });

  it('covers every registered site-specific extractor with a fixture', () => {
    const covered = new Set(CASES.map((testCase) => testCase.source));
    const siteSpecific = EXTRACTORS.map((extractor) => extractor.source).filter(
      (source) => source !== 'json-ld' && source !== 'generic'
    );
    expect(siteSpecific.filter((source) => !covered.has(source))).toEqual([]);
  });

  it('derives a label for every source, including the selection', () => {
    expect(SOURCE_LABELS.selection).toBe('Seleção');
    for (const extractor of EXTRACTORS) {
      expect(SOURCE_LABELS[extractor.source]).toBe(extractor.label);
    }
  });

  it('falls through to the generic reader when a portal page has no description', () => {
    const url = 'https://jobs.lever.co/hooli/empty';
    const doc = new JSDOM('<html><body><main><h1>Vaga</h1><p>Curta.</p></main></body></html>', {
      url
    }).window.document;
    const result = extractJobFromDocument(doc, url);
    expect(result).toMatchObject({ source: 'generic', strategy: 'container:main' });
  });
});
