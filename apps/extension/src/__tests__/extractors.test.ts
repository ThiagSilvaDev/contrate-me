import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { canonicalLinkedInUrl, extractJobFromDocument } from '../extractors/index.js';
import { normalizeBaseUrl } from '../config.js';

function createDoc(html: string, url: string): Document {
  return new JSDOM(html, { url }).window.document;
}

describe('extension extractors', () => {
  it('prioritizes user text selection when it meets minimum length', () => {
    const doc = createDoc(
      '<html><head><title>Vaga Especial</title></head><body>Nada</body></html>',
      'https://example.com/vaga'
    );
    const selection =
      'Buscamos pessoa desenvolvedora TypeScript com experiência em Node.js, Fastify e SQLite.';

    const result = extractJobFromDocument(doc, 'https://example.com/vaga', selection);

    expect(result).toMatchObject({
      source: 'selection',
      sourceLabel: 'Seleção',
      url: 'https://example.com/vaga',
      title: 'Vaga Especial',
      rawJobText: selection
    });
  });

  it('extracts logged-in LinkedIn split-pane job and canonicalizes URL', () => {
    const url = 'https://www.linkedin.com/jobs/search/?currentJobId=4492647173&keywords=TypeScript';
    const doc = createDoc(
      `
      <html>
        <body>
          <div class="job-details-jobs-unified-top-card__job-title"><h1>Engenheira de Software Sênior</h1></div>
          <div class="job-details-jobs-unified-top-card__company-name"><a href="#">Acme Brasil</a></div>
          <div class="jobs-description__content">
            <div class="jobs-box__html-content">
              <p>Atue no desenvolvimento de APIs em TypeScript, Node.js, PostgreSQL e mensageria.</p>
              <ul>
                <li>Experiência com testes automatizados e observabilidade</li>
                <li>Trabalho colaborativo com times de produto</li>
              </ul>
            </div>
          </div>
        </body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);

    expect(result.source).toBe('linkedin');
    expect(result.url).toBe('https://www.linkedin.com/jobs/view/4492647173/');
    expect(result.title).toBe('Engenheira de Software Sênior');
    expect(result.company).toBe('Acme Brasil');
    expect(result.rawJobText).toContain('Cargo: Engenheira de Software Sênior');
    expect(result.rawJobText).toContain('Empresa: Acme Brasil');
    expect(result.rawJobText).toContain('TypeScript, Node.js, PostgreSQL');
  });

  it('isolates only the selected job description on obfuscated LinkedIn split-pane search pages', () => {
    const url =
      'https://www.linkedin.com/jobs/search-results/?currentJobId=4492647173&keywords=estagio';
    const doc = createDoc(
      `
      <html>
        <body>
          <aside class="messaging-overlay"><h1>Maria Samara</h1></aside>
          <main>
            <div class="obf-sidebar">
              <p>Vagas com base nas suas preferências</p>
              <p>66 resultados</p>
              <p>Estagiário em Desenvolvimento de Software - Mottu</p>
              <p>LinkedIn Corporation © 2026</p>
            </div>
            <div class="obf-detail">
              <div class="obf-header">
                <p>Estagiário em Desenvolvimento de Software</p>
                <p>4DF Connect • São Paulo, São Paulo, Brasil (Híbrido)</p>
              </div>
              <section class="obf-about">
                <h2>Sobre a vaga</h2>
                <p>Estamos em busca de um(a) Estagiário(a) em Desenvolvimento de Software com interesse em JavaScript e TypeScript para compor nosso time de tecnologia.</p>
                <p>Requisitos: conhecimento em JavaScript, TypeScript e vontade de trabalhar em equipe.… mais</p>
              </section>
              <section class="obf-upsell">
                <h2>Pesquise vagas mais rápido com Premium</h2>
                <p>Ative o Premium por R$ 0</p>
              </section>
              <section class="obf-company">
                <h2>Sobre a empresa</h2>
                <p>4DF Connect - 9.940 seguidores</p>
              </section>
            </div>
          </main>
        </body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);

    expect(result.source).toBe('linkedin');
    expect(result.title).toBe('Estagiário em Desenvolvimento de Software');
    expect(result.company).toBe('4DF Connect');
    expect(result.rawJobText).toContain('JavaScript e TypeScript');
    expect(result.rawJobText).not.toContain('66 resultados');
    expect(result.rawJobText).not.toContain('Mottu');
    expect(result.rawJobText).not.toContain('Pesquise vagas mais rápido com Premium');
    expect(result.rawJobText).not.toContain('9.940 seguidores');
    expect(result.rawJobText).not.toContain('Maria Samara');
    expect(result.rawJobText).not.toMatch(/…\s*mais$/);
  });

  it('extracts LinkedIn SDUI detail column with expandable-text-box and stable links', () => {
    const url =
      'https://www.linkedin.com/jobs/search-results/?currentJobId=4474295956&keywords=estagio';
    const doc = createDoc(
      `
      <html>
        <body>
          <aside><h1>Maria Samara</h1></aside>
          <div data-testid="lazy-column">
            <div>
              <p><a href="https://www.linkedin.com/company/brasoftware/life/">Brasoftware</a></p>
              <p><a href="https://www.linkedin.com/jobs/view/4474295956/?trackingId=abc">Estágio em Desenvolvimento de Soluções</a></p>
            </div>
            <div>
              <h2>Sobre a vaga</h2>
              <p>
                <span data-testid="expandable-text-box">
                  <strong>Venha fazer parte do Time Brasoftware!</strong><br><br>
                  Somos especialistas em transformação digital e desenvolvimento de aplicações e automações com C#, Python, Git e Azure.
                  <button data-testid="expandable-text-button"><span>… mais</span></button>
                </span>
              </p>
            </div>
            <div id="JobDetails_AboutTheCompany_4474295956">
              <h2>Sobre a empresa</h2>
              <span data-testid="expandable-text-box">Somos uma empresa 100% brasileira fundada em 1987.</span>
            </div>
          </div>
        </body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);
    expect(result).toMatchObject({
      source: 'linkedin',
      url: 'https://www.linkedin.com/jobs/view/4474295956/',
      title: 'Estágio em Desenvolvimento de Soluções',
      company: 'Brasoftware'
    });
    expect(result.rawJobText).toContain('Cargo: Estágio em Desenvolvimento de Soluções');
    expect(result.rawJobText).toContain('Empresa: Brasoftware');
    expect(result.rawJobText).toContain('Venha fazer parte do Time Brasoftware!');
    expect(result.rawJobText).not.toContain('Maria Samara');
    expect(result.rawJobText).not.toContain('… mais');
    expect(result.rawJobText).not.toContain('fundada em 1987');
  });

  it('keeps a posting’s own "Sobre a empresa" section inside a LinkedIn description element', () => {
    const url = 'https://www.linkedin.com/jobs/view/123456/';
    const doc = createDoc(
      `
      <html>
        <body>
          <h1 class="top-card-layout__title">Pessoa Desenvolvedora Backend</h1>
          <div class="show-more-less-html__markup">
            <p>Estamos contratando pessoa desenvolvedora para o time de plataforma.</p>
            <p>Sobre a empresa</p>
            <p>Somos uma fintech com 200 pessoas.</p>
            <p>Requisitos</p>
            <ul><li>TypeScript avançado</li><li>PostgreSQL</li></ul>
          </div>
        </body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);
    expect(result.source).toBe('linkedin');
    expect(result.rawJobText).toContain('Somos uma fintech com 200 pessoas.');
    expect(result.rawJobText).toContain('TypeScript avançado');
  });

  it('reads SDUI title and company from the selected job column, not the results list', () => {
    const url = 'https://www.linkedin.com/jobs/search-results/?currentJobId=999&keywords=dev';
    const doc = createDoc(
      `
      <html>
        <body>
          <div data-testid="lazy-column">
            <div>
              <p><a href="https://www.linkedin.com/company/empresa-lista/">Empresa da Lista</a></p>
              <p><a href="https://www.linkedin.com/jobs/view/111/">Outra Vaga</a></p>
            </div>
          </div>
          <div data-testid="lazy-column">
            <div>
              <p><a href="https://www.linkedin.com/company/empresa-certa/">Empresa Certa</a></p>
              <p><a href="https://www.linkedin.com/jobs/view/999/">Vaga Certa</a></p>
            </div>
            <div>
              <h2>Sobre a vaga</h2>
              <span data-testid="expandable-text-box">
                Descrição completa da vaga certa com TypeScript e Node.js no backend.
              </span>
            </div>
          </div>
        </body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);
    expect(result).toMatchObject({
      source: 'linkedin',
      title: 'Vaga Certa',
      company: 'Empresa Certa'
    });
    expect(result.rawJobText).not.toContain('Empresa da Lista');
  });

  it('extracts Gupy, Greenhouse, Workday, and Indeed job postings', () => {
    const gupyUrl = 'https://empresa.gupy.io/jobs/987654';
    const gupyDoc = createDoc(
      `
      <html><body>
        <h1 data-testid="job-title">Pessoa Desenvolvedora Full-Stack</h1>
        <span data-testid="company-name">Tech Gupy</span>
        <section data-testid="job-description">
          <p>Desenvolvimento de aplicações web com Svelte, TypeScript, Node.js e bancos relacionais em produção.</p>
        </section>
      </body></html>
      `,
      gupyUrl
    );
    const gupy = extractJobFromDocument(gupyDoc, gupyUrl);
    expect(gupy).toMatchObject({
      source: 'gupy',
      title: 'Pessoa Desenvolvedora Full-Stack',
      company: 'Tech Gupy'
    });
    expect(gupy.rawJobText).toContain('Svelte, TypeScript');

    const workdayUrl = 'https://corp.wd5.myworkdayjobs.com/en-US/careers/job/Backend-Dev_R123';
    const workdayDoc = createDoc(
      `
      <html><body>
        <h2 data-automation-id="jobPostingHeader">Backend Engineer</h2>
        <div data-automation-id="jobPostingDescription">
          <p>Build reliable backend services with TypeScript, Go, Docker, and Kubernetes for global customers.</p>
        </div>
      </body></html>
      `,
      workdayUrl
    );
    const workday = extractJobFromDocument(workdayDoc, workdayUrl);
    expect(workday).toMatchObject({
      source: 'workday',
      title: 'Backend Engineer'
    });
    expect(workday.rawJobText).toContain('Kubernetes');
  });

  it('extracts schema.org JobPosting JSON-LD when no portal rule matches', () => {
    const url = 'https://careers.acme.dev/roles/staff-backend';
    const doc = createDoc(
      `
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "JobPosting",
              "title": "Staff Backend Engineer",
              "hiringOrganization": { "name": "Acme Dev" },
              "description": "<p>Lead architecture of distributed systems using TypeScript, Fastify, PostgreSQL, and Redis.</p>"
            }
          </script>
        </head>
        <body><div id="app"></div></body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);
    expect(result).toMatchObject({
      source: 'json-ld',
      title: 'Staff Backend Engineer',
      company: 'Acme Dev'
    });
    expect(result.rawJobText).toContain('distributed systems');
  });

  it('falls back to generic main content extraction', () => {
    const url = 'https://startup.example.com/vagas/frontend';
    const doc = createDoc(
      `
      <html>
        <body>
          <nav>Menu Home Sobre Contato</nav>
          <main>
            <h1>Frontend Engineer</h1>
            <p>Construa interfaces rápidas com Svelte 5, TypeScript e Tailwind CSS para milhares de usuários.</p>
          </main>
          <footer>Copyright 2026</footer>
        </body>
      </html>
      `,
      url
    );

    const result = extractJobFromDocument(doc, url);
    expect(result.source).toBe('generic');
    expect(result.title).toBe('Frontend Engineer');
    expect(result.rawJobText).toContain('Svelte 5, TypeScript');
    expect(result.rawJobText).not.toContain('Copyright 2026');
  });

  it('normalizes LinkedIn URLs and extension base URLs safely', () => {
    expect(
      canonicalLinkedInUrl(
        'https://br.linkedin.com/jobs/collections/recommended/?currentJobId=12345'
      )
    ).toBe('https://br.linkedin.com/jobs/view/12345/');
    expect(normalizeBaseUrl('http://127.0.0.1:3001///', 'http://127.0.0.1:3001')).toBe(
      'http://127.0.0.1:3001'
    );
    expect(normalizeBaseUrl('javascript:alert(1)', 'http://127.0.0.1:3001')).toBe(
      'http://127.0.0.1:3001'
    );
  });
});
