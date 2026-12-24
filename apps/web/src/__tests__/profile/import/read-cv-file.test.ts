// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { MAX_CV_FILE_MB, readCvFile } from '../../../features/profile/import/read/read-cv-file.js';
import { buildDocx, buildPdf, LIST_ITEM, linksPart, paragraph, wordPart } from './cv-files.js';

// Node has no Worker: pdf.js then parses in the same thread.
vi.mock('../../../features/profile/import/read/pdf-worker.js', () => ({
  createPdfWorker: () => null
}));

const LINES = [
  'Bruno Lima Castro',
  'LinkedIn',
  'EXPERIÊNCIA',
  'Acme Tech - Engenheiro de Software',
  '• Reduziu o tempo de resposta em 40% (de 5 s para 3 s).'
];

/** jsdom's Blob cannot be read as a buffer, so the test gives what the reader uses. */
const file = (bytes: Uint8Array, size = bytes.length) =>
  ({ size, arrayBuffer: async () => bytes.slice().buffer }) as unknown as Blob;
const read = (bytes: Uint8Array, signal = new AbortController().signal) =>
  readCvFile(file(bytes), signal);

describe('readCvFile with a PDF', () => {
  it('reads the lines of every page, and the address behind a link', async () => {
    const text = await read(
      buildPdf([
        { lines: LINES, link: { line: 1, url: 'https://www.linkedin.com/in/bruno-castro/' } },
        { lines: ['FORMAÇÃO', 'UFPE'], link: { line: 1, url: 'javascript:alert(1)' } }
      ])
    );
    expect(text.split('\n').filter(Boolean)).toEqual([
      'Bruno Lima Castro',
      'LinkedIn (https://www.linkedin.com/in/bruno-castro/)',
      ...LINES.slice(2),
      'FORMAÇÃO',
      'UFPE'
    ]);
  });

  it('explains a password, a broken file, a scan and a long document', async () => {
    await expect(read(buildPdf([{ lines: LINES }], { encrypted: true }))).rejects.toMatchObject({
      problem: 'protected'
    });
    await expect(read(strToU8('%PDF-1.4\nnada aqui'))).rejects.toMatchObject({
      problem: 'corrupt'
    });
    await expect(read(buildPdf([{ lines: [] }]))).rejects.toMatchObject({ problem: 'no-text' });
    await expect(
      read(buildPdf(Array.from({ length: 21 }, () => ({ lines: LINES }))))
    ).rejects.toMatchObject({ problem: 'too-many-pages' });
  });

  it('stops when the import is cancelled', async () => {
    const cancelled = new AbortController();
    const reading = read(buildPdf([{ lines: LINES }]), cancelled.signal);
    cancelled.abort();
    await expect(reading).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('readCvFile with a DOCX', () => {
  it('reads paragraphs, lists, tables, text boxes, headers and links', async () => {
    const text = await read(
      buildDocx(
        [
          paragraph('EXPERIÊNCIA PROFISSIONAL'),
          `<w:tbl><w:tr><w:tc>${paragraph('Acme Tech')}</w:tc><w:tc>${paragraph('2019 a 2023')}</w:tc></w:tr></w:tbl>`,
          paragraph('Reduziu o tempo de resposta em 40%.', LIST_ITEM),
          paragraph('Liderou o time.', '<w:pStyle w:val="ListBullet"/>'),
          '<w:p><w:r><w:t>Cargo</w:t><w:tab/><w:t>Local</w:t><w:br/><w:t>Outra linha</w:t></w:r></w:p>',
          '<w:p><w:del><w:r><w:delText>Apagado</w:delText></w:r></w:del><w:moveFrom><w:r><w:t>Movido</w:t></w:r></w:moveFrom><w:hyperlink r:id="rId1"><w:r><w:t>Portfólio</w:t></w:r></w:hyperlink></w:p>',
          '<w:p><w:r><w:instrText> HYPERLINK "https://github.com/brunolc" </w:instrText></w:r><w:r><w:t>GitHub</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>',
          `<w:p><w:r><mc:AlternateContent><mc:Choice><w:txbxContent>${paragraph('Na caixa')}</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>${paragraph('Na caixa')}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p>`
        ].join(''),
        {
          'word/_rels/document.xml.rels': linksPart({ rId1: 'https://brunolc.dev' }),
          'word/header1.xml': wordPart('hdr', paragraph('Bruno Lima Castro')),
          'word/header2.xml': wordPart('hdr', paragraph('Bruno Lima Castro'))
        }
      )
    );
    expect(text.split('\n').filter(Boolean)).toEqual([
      'Bruno Lima Castro',
      'EXPERIÊNCIA PROFISSIONAL',
      'Acme Tech',
      '2019 a 2023',
      '• Reduziu o tempo de resposta em 40%.',
      '• Liderou o time.',
      'Cargo  Local',
      'Outra linha',
      'Portfólio (https://brunolc.dev)',
      'GitHub (https://github.com/brunolc)',
      'Na caixa'
    ]);
  });

  it('refuses a file that unpacks into far more than a CV', async () => {
    const bomb = buildDocx(paragraph('a'.repeat(21 * 1024 * 1024)));
    expect(bomb.length).toBeLessThan(100_000);
    await expect(read(bomb)).rejects.toMatchObject({ problem: 'too-big' });

    const parts = Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => [`word/header${i}.xml`, wordPart('hdr', '')])
    );
    await expect(read(buildDocx('', parts))).rejects.toMatchObject({ problem: 'too-big' });
  });

  it('refuses entities, broken XML and a broken container', async () => {
    const entities = zipSync({
      'word/document.xml': strToU8('<!DOCTYPE a [<!ENTITY b "b">]><a>&b;</a>')
    });
    await expect(read(entities)).rejects.toMatchObject({ problem: 'corrupt' });
    await expect(read(buildDocx('<w:p>'))).rejects.toMatchObject({ problem: 'corrupt' });
    await expect(read(buildDocx(paragraph('a')).slice(0, 80))).rejects.toMatchObject({
      problem: 'corrupt'
    });
  });
});

describe('readCvFile with a file that fails', () => {
  it('never lets an error of the browser through', async () => {
    const overflow = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    await expect(read(buildDocx(paragraph('texto')))).rejects.toMatchObject({ problem: 'corrupt' });
    overflow.mockRestore();
  });

  it('names the problem when the file can no longer be read', async () => {
    const moved = {
      size: 100,
      arrayBuffer: () => Promise.reject(new DOMException('Not readable', 'NotReadableError'))
    } as unknown as Blob;
    await expect(readCvFile(moved, new AbortController().signal)).rejects.toMatchObject({
      problem: 'unreadable'
    });
  });

  it('gives up on a DOCX nested to exhaust the browser', async () => {
    const nest = (tag: string, body: string) =>
      `<w:${tag}>`.repeat(3000) + body + `</w:${tag}>`.repeat(3000);
    const inside = `<w:p>${nest('r', '<w:t>texto</w:t>')}</w:p>`;
    for (const body of [nest('tbl', paragraph('texto')), inside]) {
      const failure = await read(buildDocx(body)).catch((err: unknown) => err);
      expect(failure).toMatchObject({ name: 'CvFileError', problem: 'corrupt' });
    }
  });
});

describe('readCvFile with another file', () => {
  it('tells what to do with each kind', async () => {
    const problemOf = (bytes: Uint8Array) =>
      read(bytes).catch((err: { problem: string }) => err.problem);
    const ole = [0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0];
    const wide = [...'EncryptedPackage'].flatMap((char) => [char.charCodeAt(0), 0]);
    expect(await problemOf(Uint8Array.from(ole))).toBe('old-word');
    expect(await problemOf(Uint8Array.from([...ole, ...wide]))).toBe('protected');
    expect(await problemOf(strToU8('{\\rtf1 Bruno}'))).toBe('type');
    expect(await problemOf(new Uint8Array())).toBe('type');
    expect(await problemOf(zipSync({ 'xl/workbook.xml': strToU8('<a/>') }))).toBe('type');
  });

  it('does not even open a file over the limit', async () => {
    const arrayBuffer = vi.fn();
    const big = { size: MAX_CV_FILE_MB * 1024 * 1024 + 1, arrayBuffer } as unknown as Blob;
    await expect(readCvFile(big, new AbortController().signal)).rejects.toMatchObject({
      problem: 'too-big'
    });
    expect(arrayBuffer).not.toHaveBeenCalled();
  });
});
