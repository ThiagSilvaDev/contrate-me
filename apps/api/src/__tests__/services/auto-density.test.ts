import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GenerateApplicationInput } from '../../services/application-service.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

const JOB_TEXT =
  'Vaga para Engenheiro Full-Stack Sênior em TypeScript, Node.js e Docker com foco em APIs confiáveis e escaláveis.';

describe('Automatic résumé layout', () => {
  let ctx: TestAppContext;
  let id: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await populateTestProfile(ctx.app);
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/applications',
      payload: { rawJobText: JOB_TEXT }
    });
    id = created.json().id;
    await propose(ctx.applications, id);
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const generate = (payload: GenerateApplicationInput = {}) =>
    ctx.applications.generate(id, payload);

  it('keeps the Normal layout when the PDF fits on one page', async () => {
    vi.mocked(ctx.pdfExporter).mockResolvedValue({ buffer: Buffer.from('%PDF'), pageCount: 1 });
    const res = await generate();
    expect(res.application).toMatchObject({ densityPreset: 'normal', pageCount: 1 });
    expect(ctx.pdfExporter).toHaveBeenCalledTimes(1);
  });

  it('switches to Compacto as soon as the Normal PDF passes one page', async () => {
    vi.mocked(ctx.pdfExporter)
      .mockResolvedValueOnce({ buffer: Buffer.from('%PDF-normal'), pageCount: 2 })
      .mockResolvedValueOnce({ buffer: Buffer.from('%PDF-compact'), pageCount: 1 });
    const res = await generate();
    expect(res.application).toMatchObject({ densityPreset: 'compact', pageCount: 1 });
    expect(ctx.pdfExporter).toHaveBeenCalledTimes(2);
    const pdf = await ctx.app.inject({
      method: 'GET',
      url: `/api/applications/${id}/download/pdf`
    });
    expect(pdf.body).toBe('%PDF-compact');

    // Each generation decides again: a shorter résumé goes back to Normal.
    vi.mocked(ctx.pdfExporter).mockResolvedValueOnce({ buffer: Buffer.from('%PDF'), pageCount: 1 });
    expect((await generate()).application.densityPreset).toBe('normal');
  });

  it('reports each stage of the export', async () => {
    vi.mocked(ctx.pdfExporter).mockResolvedValue({ buffer: Buffer.from('%PDF'), pageCount: 1 });
    const stages: string[] = [];
    const { finalEvent } = await ctx.applications.generate(id, {}, ({ stage }) =>
      stages.push(stage)
    );
    expect(stages).toEqual(['preparing', 'rendering', 'compiling']);
    expect(finalEvent.stage).toBe('completed');
  });

  it('respects a layout the request names', async () => {
    vi.mocked(ctx.pdfExporter).mockResolvedValue({ buffer: Buffer.from('%PDF'), pageCount: 2 });
    const res = await generate({ densityPreset: 'normal' });
    expect(res.application).toMatchObject({ densityPreset: 'normal', pageCount: 2 });
    expect(ctx.pdfExporter).toHaveBeenCalledTimes(1);
  });

  it('falls back to the page estimate when the PDF export fails', async () => {
    vi.mocked(ctx.pdfExporter).mockRejectedValue(new Error('LibreOffice ausente'));
    const short = await generate();
    expect(short.application).toMatchObject({
      hasDocx: true,
      hasPdf: false,
      densityPreset: 'normal'
    });

    // A résumé estimated above one page in Normal switches to Compacto without a page count.
    const plan = (await ctx.applications.getById(id)).tailoringPlan!;
    await ctx.applications.saveTailoringPlan(id, {
      ...plan,
      summary: {
        ...plan.summary,
        decision: 'edited',
        finalText: 'Experiência com APIs. '.repeat(250)
      }
    });
    const long = await generate();
    expect(long.application).toMatchObject({ hasPdf: false, densityPreset: 'compact' });
  });
});
