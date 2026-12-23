import fs from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyedMutex } from '../../lib/keyed-mutex.js';
import * as applicationRepo from '../../repositories/application-repository.js';
import { DocumentService } from '../../services/document-service.js';
import { createApplication } from '../chat-helpers.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

let ctx: TestAppContext;
let id: string;

beforeEach(async () => {
  ctx = await createTestApp();
  id = await createApplication(ctx.app);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await ctx.cleanup();
});

const storedFiles = () => fs.readdir(ctx.tempArtifactsDir);
const generate = () => ctx.applications.generate(id, {});
const download = (format: 'docx' | 'pdf', query = '') =>
  ctx.app.inject({ method: 'GET', url: `/api/applications/${id}/download/${format}${query}` });

/** Makes the database refuse every later change of an application. */
async function refuseApplicationUpdates(): Promise<void> {
  await ctx.db.$executeRawUnsafe(
    `CREATE FUNCTION refuse_updates() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'no updates'; END $$`
  );
  await ctx.db.$executeRawUnsafe(
    `CREATE TRIGGER refuse_updates BEFORE UPDATE ON applications
      FOR EACH ROW EXECUTE FUNCTION refuse_updates()`
  );
}

describe('What a résumé needs before it is generated', () => {
  it('asks for an approved plan', async () => {
    await populateTestProfile(ctx.app);
    await expect(generate()).rejects.toMatchObject({
      statusCode: 400,
      message: 'Aprove um plano de revisão antes de gerar o currículo.'
    });
    expect(ctx.pdfExporter).not.toHaveBeenCalled();
  });

  it('asks for the name of the person, instead of printing a résumé without one', async () => {
    await propose(ctx.applications, id);
    await expect(generate()).rejects.toMatchObject({
      statusCode: 400,
      message: 'Preencha seu nome no Perfil mestre antes de gerar o currículo.'
    });
    expect(await storedFiles()).toEqual([]);
  });

  it('answers 404 for an application that does not exist', async () => {
    await expect(ctx.applications.generate('missing', {})).rejects.toMatchObject({
      statusCode: 404
    });
  });
});

describe('Files of a generation that fails half way', () => {
  beforeEach(async () => {
    await populateTestProfile(ctx.app);
    await propose(ctx.applications, id);
  });

  it('removes the Word file when the PDF cannot be written', async () => {
    const writeFile = fs.writeFile.bind(fs);
    vi.spyOn(fs, 'writeFile').mockImplementation(async (file, ...rest) => {
      if (String(file).endsWith('.pdf')) throw new Error('disk full');
      return writeFile(file, ...rest);
    });
    await expect(generate()).rejects.toThrow('disk full');
    expect(await storedFiles()).toEqual([]);
    expect(await ctx.applications.getById(id)).toMatchObject({ hasDocx: false, hasPdf: false });
  });

  it('removes both files when the application was deleted meanwhile', async () => {
    vi.mocked(ctx.pdfExporter).mockImplementation(async () => {
      await applicationRepo.deleteById(ctx.db, ctx.userId, id);
      return { buffer: Buffer.from('%PDF-1.4'), pageCount: 1 };
    });
    await expect(generate()).rejects.toMatchObject({ statusCode: 404 });
    expect(await storedFiles()).toEqual([]);
  });

  it('keeps the documents of the generation before', async () => {
    vi.mocked(ctx.pdfExporter).mockResolvedValue({
      buffer: Buffer.from('%PDF-first'),
      pageCount: 1
    });
    await generate();
    const files = await storedFiles();
    expect(files).toHaveLength(2);

    await refuseApplicationUpdates();
    vi.mocked(ctx.pdfExporter).mockResolvedValue({
      buffer: Buffer.from('%PDF-second'),
      pageCount: 1
    });
    await expect(generate()).rejects.toThrow('no updates');
    expect((await storedFiles()).sort()).toEqual(files.sort());
    expect((await download('pdf')).body).toBe('%PDF-first');
    expect((await download('docx')).statusCode).toBe(200);
  });
});

describe('Generating without LibreOffice', () => {
  it('delivers the Word file alone, laid out by the page estimate', async () => {
    await populateTestProfile(ctx.app);
    await propose(ctx.applications, id);
    const wordOnly = new DocumentService({
      db: ctx.db,
      userId: ctx.userId,
      config: ctx.config,
      artifactLocks: new KeyedMutex<string>()
    });
    const { application, finalEvent } = await wordOnly.generate(id, {});
    expect(application).toMatchObject({
      hasDocx: true,
      hasPdf: false,
      pageCount: null,
      densityPreset: 'normal',
      pdfExportError: expect.stringContaining('ficou indisponível')
    });
    expect(finalEvent).toMatchObject({ stage: 'completed', message: 'Currículo Word pronto.' });
  });
});

describe('Downloads', () => {
  it('answers 404 until the documents exist', async () => {
    const word = await download('docx');
    expect([word.statusCode, word.json().error]).toEqual([
      404,
      'Documento Word ainda não foi gerado.'
    ]);
    const pdf = await download('pdf');
    expect([pdf.statusCode, pdf.json().error]).toEqual([404, 'PDF ainda não foi gerado.']);
  });

  it('names the files after the company and the job, for this person only', async () => {
    await populateTestProfile(ctx.app);
    await propose(ctx.applications, id);
    await generate();

    const word = await download('docx');
    expect(word.headers).toMatchObject({
      'content-disposition': 'attachment; filename="empresa-teste-engenheiro-full-stack.docx"',
      'cache-control': 'no-store'
    });
    expect(strFromU8(unzipSync(word.rawPayload)['word/document.xml']!)).toContain(
      'Marina Oliveira'
    );
    expect((await download('pdf')).headers).toMatchObject({
      'content-disposition': 'attachment; filename="empresa-teste-engenheiro-full-stack.pdf"',
      'cache-control': 'no-store'
    });
    // The preview shows the same file in the page instead of downloading it.
    expect((await download('pdf', '?inline=1')).headers['content-disposition']).toMatch(/^inline;/);

    await applicationRepo.updateById(ctx.db, ctx.userId, id, { companyName: '' });
    expect((await download('docx')).headers['content-disposition']).toContain(
      '"vaga-engenheiro-full-stack.docx"'
    );
  });

  it('says so when a file is gone from the disk', async () => {
    await populateTestProfile(ctx.app);
    await propose(ctx.applications, id);
    await generate();
    await fs.rm(ctx.tempArtifactsDir, { recursive: true });

    expect((await download('docx')).statusCode).toBe(404);
    const pdf = await download('pdf');
    expect([pdf.statusCode, pdf.json().error]).toEqual([
      404,
      'Arquivo PDF não encontrado em disco.'
    ]);
  });
});
