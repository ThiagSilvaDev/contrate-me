import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export type PdfExporter = (docx: Buffer) => Promise<{ buffer: Buffer; pageCount: number | null }>;

export const exportResumePdf: PdfExporter = async (docx) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-pdf-'));
  const input = path.join(dir, 'curriculo.docx');
  const output = path.join(dir, 'curriculo.pdf');
  const profileUrl = pathToFileURL(path.join(dir, 'profile')).href;
  try {
    await fs.writeFile(input, docx);
    await run(
      'soffice',
      [
        `-env:UserInstallation=${profileUrl}`,
        '--headless',
        '--norestore',
        '--convert-to',
        'pdf:writer_pdf_Export',
        '--outdir',
        dir,
        input
      ],
      { timeout: 20_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 }
    );
    const buffer = await fs.readFile(output);
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('Arquivo PDF inválido.');
    }
    const { stdout } = await run('pdfinfo', [output], {
      timeout: 3000,
      env: { ...process.env, LC_ALL: 'C' }
    }).catch(() => ({ stdout: '' }));
    const pageCount = stdout.match(/^Pages:\s+(\d+)\s*$/m)?.[1];
    return { buffer, pageCount: pageCount ? Number(pageCount) : null };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
};

export async function pdfExportHealth(): Promise<{ ok: boolean; version?: string }> {
  try {
    const { stdout } = await run('soffice', ['--version'], { timeout: 2000 });
    return { ok: true, version: stdout.trim() };
  } catch {
    return { ok: false };
  }
}
