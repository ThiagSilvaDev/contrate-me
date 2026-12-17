import { describe, expect, it, vi } from 'vitest';
import { MAX_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  canonicalLinkedInJobUrl,
  isPrivateOrReservedIp,
  JobScraperService
} from '../../services/scraper/index.js';

describe('JobScraperService', () => {
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];

  it('extracts the description for the exact LinkedIn posting in the URL without Python', async () => {
    const description = 'Implemente APIs em TypeScript e PostgreSQL. '.repeat(1000).trim();
    const html = `
      <html>
        <body>
          <h1 class="top-card-layout__title">Desenvolvedor Backend</h1>
          <a class="topcard__org-name-link">Empresa Brasil</a>
          <div class="show-more-less-html__markup"><p>${description}</p></div>
        </body>
      </html>
    `;
    const fetchImpl = vi.fn(async () => new Response(html));
    const scraper = new JobScraperService({ dnsLookup: publicDns, fetchImpl });

    const result = await scraper.scrapeUrl(
      'https://br.linkedin.com/jobs/view/desenvolvedor-backend-1234567890/?trackingId=42'
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://br.linkedin.com/jobs/view/1234567890/',
      expect.any(Object)
    );
    expect(result).toEqual({
      ok: true,
      source: 'linkedin',
      title: 'Desenvolvedor Backend',
      company: 'Empresa Brasil',
      text: `Cargo: Desenvolvedor Backend\n\nEmpresa: Empresa Brasil\n\n${description}`.slice(
        0,
        MAX_JOB_TEXT_LENGTH
      )
    });
  });

  it('canonicalizes LinkedIn search-results and collections URLs using currentJobId', async () => {
    const description = 'Desenvolva sistemas web em TypeScript, Node.js e SQLite. '
      .repeat(12)
      .trim();
    const html = `
      <html>
        <body>
          <h1 class="top-card-layout__title">Estágio em Desenvolvimento</h1>
          <a class="topcard__org-name-link">Empresa Exemplo</a>
          <div class="show-more-less-html__markup">${description}</div>
        </body>
      </html>
    `;
    const fetchImpl = vi.fn(async () => new Response(html));
    const scraper = new JobScraperService({ dnsLookup: publicDns, fetchImpl });

    const searchUrl =
      'https://www.linkedin.com/jobs/search-results/?currentJobId=4492647173&keywords=Software&geoId=90009574';
    const result = await scraper.scrapeUrl(searchUrl);

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://www.linkedin.com/jobs/view/4492647173/',
      expect.any(Object)
    );
    expect(result).toMatchObject({
      ok: true,
      source: 'linkedin',
      title: 'Estágio em Desenvolvimento',
      company: 'Empresa Exemplo'
    });

    expect(
      canonicalLinkedInJobUrl(
        new URL('https://br.linkedin.com/jobs/collections/recommended/?currentJobId=987654321')
      )
    ).toBe('https://br.linkedin.com/jobs/view/987654321/');
    expect(
      canonicalLinkedInJobUrl(new URL('https://www.linkedin.com/jobs/search-results/?keywords=dev'))
    ).toBeUndefined();
    expect(
      canonicalLinkedInJobUrl(
        new URL('https://www.linkedin.com/jobs/search-results/?currentJobId=../admin')
      )
    ).toBeUndefined();
    expect(
      canonicalLinkedInJobUrl(
        new URL('https://linkedin.com.example.org/jobs/search-results/?currentJobId=4492647173')
      )
    ).toBeUndefined();
  });

  it.each([
    'https://www.linkedin.com/jobs/view/1234567890',
    'https://linkedin.com.example.org/jobs/view/1234567890'
  ])('keeps JSON-LD extraction available for %s', async (url) => {
    const description = 'Desenvolva APIs REST com TypeScript e Fastify. '.repeat(12);
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting',
      description
    })}</script>`;
    const scraper = new JobScraperService({
      dnsLookup: publicDns,
      fetchImpl: async () => new Response(html)
    });

    expect(await scraper.scrapeUrl(url)).toMatchObject({ ok: true, source: 'json-ld' });
  });

  it('does not falsely flag pages that only mention captcha inside script tags', async () => {
    const html = `
      <html>
        <head>
          <script src="https://www.google.com/recaptcha/api.js">/* captcha loader */</script>
        </head>
        <body>
          <main>
            <article>
              <h1>Pessoa Desenvolvedora Backend</h1>
              <p>${'Experiência com Node.js, TypeScript, PostgreSQL, Docker e testes automatizados. '.repeat(10)}</p>
            </article>
          </main>
        </body>
      </html>
    `;
    const scraper = new JobScraperService({
      dnsLookup: publicDns,
      fetchImpl: async () => new Response(html, { headers: { 'content-type': 'text/html' } })
    });

    const result = await scraper.scrapeUrl('https://jobs.example.com/vaga/captcha-script');
    expect(result.ok).toBe(true);
  });

  it('ignores unsupported binary Content-Type responses', async () => {
    const playwrightFetch = vi.fn(async () => {
      throw new Error('no browser');
    });
    const scraper = new JobScraperService({
      dnsLookup: publicDns,
      fetchImpl: async () =>
        new Response('%PDF-1.4 binary payload', {
          status: 200,
          headers: { 'content-type': 'application/pdf' }
        }),
      playwrightFetch
    });

    const result = await scraper.scrapeUrl('https://jobs.example.com/vaga.pdf');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('MANUAL_PASTE_REQUIRED');
  });

  it('blocks private and loopback IPs against SSRF', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

    const scraper = new JobScraperService();
    const res1 = await scraper.scrapeUrl('http://127.0.0.1:8081/health');
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.code).toBe('BLOCKED_PRIVATE_HOST');

    const res2 = await scraper.scrapeUrl('http://localhost:3001/api/health');
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.code).toBe('BLOCKED_PRIVATE_HOST');
  });

  it('extracts JobPosting structured data from JSON-LD', async () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "JobPosting",
              "title": "Engenheiro Backend TypeScript",
              "hiringOrganization": { "name": "TechBrasil" },
              "description": "<p>Buscamos pessoa engenheira backend com experiência sólida em Node.js, TypeScript, Fastify, PostgreSQL, Docker e sistemas distribuídos. Você vai arquitetar APIs de alta disponibilidade, colaborar com times de produto, manter testes automatizados, configurar observabilidade e liderar revisões técnicas de código em produção com foco em escala e confiabilidade.</p>"
            }
          </script>
        </head>
        <body><div id="root"></div></body>
      </html>
    `;

    const scraper = new JobScraperService({
      dnsLookup: publicDns,
      fetchImpl: async () => new Response(html, { status: 200 })
    });

    const result = await scraper.scrapeUrl('https://jobs.example.com/vaga/123');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe('json-ld');
      expect(result.title).toBe('Engenheiro Backend TypeScript');
      expect(result.company).toBe('TechBrasil');
      expect(result.text).toContain('Node.js');
    }
  });

  it('falls back to Playwright for JS SPA pages when HTTP returns an empty shell', async () => {
    const spaShell = '<html><body><div id="app">Loading...</div></body></html>';
    const renderedSpa = `
      <html>
        <body>
          <main>
            <article>
              <h1>Pessoa Desenvolvedora Full-Stack Pleno</h1>
              <p>Estamos contratando desenvolvedora full-stack para atuar com TypeScript, Svelte, Node.js, SQLite, PostgreSQL e Docker. Entre as responsabilidades estão desenvolver interfaces responsivas, criar APIs REST e SSE escaláveis, manter pipelines de CI/CD, realizar code reviews e garantir alta qualidade de entrega para milhares de usuários ativos todos os dias.</p>
              <p>Requisitos obrigatórios: experiência com TypeScript, bancos relacionais, Git, Docker e testes automatizados. Diferenciais: conhecimento em LaTeX, observabilidade e arquiteturas distribuídas.</p>
            </article>
          </main>
        </body>
      </html>
    `;

    const scraper = new JobScraperService({
      dnsLookup: publicDns,
      fetchImpl: async () => new Response(spaShell, { status: 200 }),
      playwrightFetch: async () => renderedSpa
    });

    const result = await scraper.scrapeUrl('https://careers.example.com/spa-role');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe('playwright');
      expect(result.text).toContain('TypeScript');
    }
  });

  it('returns MANUAL_PASTE_REQUIRED cleanly on authwalls / 403 blocks', async () => {
    const scraper = new JobScraperService({
      dnsLookup: publicDns,
      fetchImpl: async () => new Response('Forbidden', { status: 403 })
    });

    const result = await scraper.scrapeUrl('https://www.linkedin.com/jobs/view/1234567890');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('MANUAL_PASTE_REQUIRED');
    }
  });
});
