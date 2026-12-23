import { afterEach, expect, it, vi } from 'vitest';
import { privateLogger } from '../../logging.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

let ctx: TestAppContext;

afterEach(async () => {
  await ctx.cleanup();
});

it('logs a failed PDF, which the person sees only as a Word file without its PDF', async () => {
  const lines: string[] = [];
  const logger = privateLogger({ write: (line) => void lines.push(line) });
  ctx = await createTestApp({ logger });
  await populateTestProfile(ctx.app);
  const created = await ctx.app.inject({
    method: 'POST',
    url: '/api/applications',
    payload: { rawJobText: 'Vaga para Engenheiro Full-Stack Sênior em TypeScript e Docker.' }
  });
  const { id } = created.json<{ id: string }>();
  await propose(ctx.applications, id);
  vi.mocked(ctx.pdfExporter).mockRejectedValue(new Error('curriculo.docx: Marina Oliveira'));

  await ctx.app.inject({
    method: 'POST',
    url: `/api/applications/${id}/chat`,
    payload: { model: 'deepseek-flash', reasoning: 'off', command: 'generate' }
  });
  const failure = lines.find((line) => line.includes('PDF export failed'));
  expect(JSON.parse(failure!)).toMatchObject({ level: 'error', err: { type: 'Error' } });
  expect(lines.join('')).not.toContain('Marina');
});
