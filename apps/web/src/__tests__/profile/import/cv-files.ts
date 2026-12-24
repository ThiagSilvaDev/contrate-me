import { strToU8, zipSync, type Zippable } from 'fflate';

/** Small PDF and DOCX files built by hand, so no binary fixture is kept in the repository. */

export interface PdfPage {
  lines: string[];
  /** An address over the given line. */
  link?: { line: number; url: string };
}

/** A PDF with one line of text under another; `encrypted` asks for a password to open. */
export function buildPdf(pages: PdfPage[], { encrypted = false } = {}): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body);
  const pageId = (index: number) => 4 + index * 3;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`
  );
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  pages.forEach(({ lines, link }, index) => {
    const y = (line: number) => 780 - line * 16;
    const text = lines
      .map(
        (line, i) =>
          `BT /F1 11 Tf 40 ${y(i)} Td (${line.replace(/•/g, '\x95').replace(/[\\()]/g, '\\$&')}) Tj ET`
      )
      .join('\n');
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId(index) + 1} 0 R /Annots [${pageId(index) + 2} 0 R] >>`
    );
    add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    add(
      link
        ? `<< /Type /Annot /Subtype /Link /Rect [38 ${y(link.line) - 4} 400 ${y(link.line) + 12}] /A << /S /URI /URI (${link.url}) >> >>`
        : '<< /Type /Annot /Subtype /Square /Rect [0 0 1 1] >>'
    );
  });
  if (encrypted) {
    const key = 'ab'.repeat(32);
    add(`<< /Filter /Standard /V 1 /R 2 /Length 40 /P -4 /O <${key}> /U <${key}> >>`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /ID [<00> <00>]`;
  pdf += `${encrypted ? ` /Encrypt ${objects.length} 0 R` : ''} >>\nstartxref\n${start}\n%%EOF`;
  return Uint8Array.from(pdf, (char) => char.charCodeAt(0));
}

const NAMESPACES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';

export const wordPart = (root: string, body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><w:${root} ${NAMESPACES}>${body}</w:${root}>`;

export const paragraph = (text: string, properties = '') =>
  `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

export const LIST_ITEM = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';

/** A DOCX with the given body and, when needed, other parts by path. */
export function buildDocx(body: string, parts: Record<string, string> = {}): Uint8Array {
  const files: Zippable = { '[Content_Types].xml': strToU8('<Types/>') };
  files['word/document.xml'] = strToU8(wordPart('document', `<w:body>${body}</w:body>`));
  for (const [path, content] of Object.entries(parts)) files[path] = strToU8(content);
  return zipSync(files);
}

export const linksPart = (links: Record<string, string>) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Object.entries(
    links
  )
    .map(([id, url]) => `<Relationship Id="${id}" Target="${url}" TargetMode="External"/>`)
    .join('')}</Relationships>`;
