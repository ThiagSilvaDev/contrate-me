import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createPdfExporter,
  pdfExportHealth,
  type PdfExporter
} from '../../services/documents/pdf-export.js';

/**
 * How the exporter deals with a LibreOffice that misbehaves. A shell script stands for it,
 * so these run without it; `documents.test.ts` converts with the real one.
 */
describe('createPdfExporter with a stand-in for LibreOffice', () => {
  let dir: string;
  let profileDir: string;
  let log: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-soffice-'));
    profileDir = path.join(dir, 'profile');
    log = path.join(dir, 'log');
    await fs.writeFile(log, '');
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  /** Writes the stand-in. In `body`, `$out` is the output folder and `$log` a file to note things in. */
  async function standIn(body: string): Promise<string> {
    const command = path.join(dir, 'soffice');
    const script = ['#!/bin/sh', `log='${log}'`, 'out="$7"', body].join('\n');
    await fs.writeFile(command, script, { mode: 0o755 });
    return command;
  }

  const exporterWith = async (body: string): Promise<PdfExporter> =>
    createPdfExporter({ profileDir, command: await standIn(body) });
  const noted = async () => (await fs.readFile(log, 'utf8')).trim().split('\n');

  it('converts the Word file it was given, without a page count when none can be read', async () => {
    const convert = await exporterWith('{ printf "%%PDF-1.4 "; cat "$8"; } > "$out/curriculo.pdf"');
    const pdf = await convert(Buffer.from('word bytes'));
    expect(pdf.buffer.toString()).toBe('%PDF-1.4 word bytes');
    expect(pdf.pageCount).toBeNull();
  });

  it('refuses an output that is not a PDF', async () => {
    const convert = await exporterWith('echo "<html>" > "$out/curriculo.pdf"');
    await expect(convert(Buffer.from('word'))).rejects.toThrow('Arquivo PDF inválido.');
  });

  it('fails when LibreOffice ends well but writes nothing', async () => {
    const convert = await exporterWith('exit 0');
    await expect(convert(Buffer.from('word'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('clears the lock of a crashed run, so the next conversion works', async () => {
    const lock = path.join(profileDir, '.lock');
    const convert = await exporterWith(
      [
        `if [ -e '${lock}' ]; then echo "profile locked" >&2; exit 81; fi`,
        `if [ ! -s "$log" ]; then echo crashed > "$log"; touch '${lock}'; echo boom >&2; exit 1; fi`,
        'printf "%%PDF-1.4" > "$out/curriculo.pdf"'
      ].join('\n')
    );
    await expect(convert(Buffer.from('word'))).rejects.toThrow('exited with code 1: boom');
    await expect(convert(Buffer.from('word'))).resolves.toMatchObject({ pageCount: null });
  });

  it('leaves no copy of the résumé in the temporary folder, whatever happens', async () => {
    const works = await exporterWith(
      'echo "$out" >> "$log"; printf "%%PDF-1.4" > "$out/curriculo.pdf"'
    );
    await works(Buffer.from('word'));
    const fails = await exporterWith('echo "$out" >> "$log"; exit 1');
    await expect(fails(Buffer.from('word'))).rejects.toThrow();

    const folders = await noted();
    expect(folders).toHaveLength(2);
    for (const folder of folders) {
      await expect(fs.access(folder)).rejects.toMatchObject({ code: 'ENOENT' });
    }
  });

  it('runs one conversion at a time, since they share a LibreOffice profile', async () => {
    const convert = await exporterWith(
      'echo start >> "$log"; sleep 0.1; printf "%%PDF-1.4" > "$out/curriculo.pdf"; echo end >> "$log"'
    );
    await Promise.all([convert(Buffer.from('a')), convert(Buffer.from('b'))]);
    expect(await noted()).toEqual(['start', 'end', 'start', 'end']);
  });

  it('stops a conversion that takes too long', async () => {
    const convert = createPdfExporter({
      profileDir,
      command: await standIn('sleep 30'),
      timeoutMs: 100
    });
    await expect(convert(Buffer.from('word'))).rejects.toThrow('timed out after 100 ms');
  });

  it('reports whether LibreOffice is there', async () => {
    const command = await standIn('echo "LibreOffice 26.2.1"');
    expect(await pdfExportHealth(command)).toEqual({ ok: true, version: 'LibreOffice 26.2.1' });
    expect(await pdfExportHealth(path.join(dir, 'missing'))).toEqual({ ok: false });
  });
});
