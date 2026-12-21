import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { extractJobFromDocument } from '../extractors/index.js';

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
});
