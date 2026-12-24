import { strFromU8, unzipSync } from 'fflate';
import { appendLink } from './append-link.js';
import { CvFileError } from './cv-file-error.js';

/*
 * A DOCX is a ZIP of XML files. Only the parts with text are unpacked, within limits: a few
 * kilobytes can be made to unpack into gigabytes.
 */
const MAX_PARTS = 40;
const MAX_PACKED_BYTES = 2 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;
/** Far more than tables inside tables need; a deeper document would exhaust the stack. */
const MAX_DEPTH = 500;

const TEXT_PART = /^word\/(?:document\d*|header\d+|footer\d+)\.xml$/;
const LINKS_PART = /^word\/_rels\/(?:document\d*|header\d+|footer\d+)\.xml\.rels$/;

function unpack(bytes: Uint8Array): Record<string, Uint8Array> {
  let parts = 0;
  let packed = 0;
  let unpacked = 0;
  try {
    return unzipSync(bytes, {
      filter: ({ name, size, originalSize }) => {
        if (!TEXT_PART.test(name) && !LINKS_PART.test(name)) return false;
        parts += 1;
        packed += size;
        unpacked += originalSize;
        if (parts > MAX_PARTS || packed > MAX_PACKED_BYTES || unpacked > MAX_UNPACKED_BYTES) {
          throw new CvFileError('too-big');
        }
        return true;
      }
    });
  } catch (err) {
    throw err instanceof CvFileError ? err : new CvFileError('corrupt');
  }
}

function parseXml(bytes: Uint8Array): Document {
  const xml = strFromU8(bytes);
  // Word writes no document type; one could define entities that expand without end.
  if (/<!DOCTYPE/i.test(xml)) throw new CvFileError('corrupt');
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) throw new CvFileError('corrupt');
  return document;
}

/** The address each link ID of a part stands for. */
function readLinks(bytes: Uint8Array | undefined): Map<string, string> {
  if (!bytes) return new Map();
  return new Map(
    [...parseXml(bytes).getElementsByTagName('Relationship')]
      .filter((link) => link.getAttribute('TargetMode') === 'External')
      .map((link) => [link.getAttribute('Id') ?? '', link.getAttribute('Target') ?? ''])
  );
}

/** Copies Word keeps next to the text: earlier versions, and pictures for old programs. */
const SKIPPED = new Set(['Fallback', 'del', 'moveFrom', 'pPr', 'rPr', 'instrText']);
const BULLET_STYLE = /^(?:List ?Bullet|Commarcadores|Lista ?com ?marcadores)/i;

const child = (node: Element, name: string): Element | undefined =>
  [...node.children].find(({ localName }) => localName === name);
const attribute = (node: Element | undefined, name: string): string =>
  [...(node?.attributes ?? [])].find(({ localName }) => localName === name)?.value ?? '';

function isListItem(paragraph: Element): boolean {
  const properties = child(paragraph, 'pPr');
  const numbering = properties && child(properties, 'numPr');
  if (numbering) return attribute(child(numbering, 'numId'), 'val') !== '0';
  const style = properties && child(properties, 'pStyle');
  return BULLET_STYLE.test(attribute(style, 'val'));
}

function readPart(root: Element, links: Map<string, string>): string[] {
  const lines: string[] = [];
  const checkDepth = (depth: number): void => {
    if (depth > MAX_DEPTH) throw new CvFileError('corrupt');
  };

  function readParagraph(paragraph: Element, depth: number): void {
    let text = '';
    /** Text boxes sit inside a paragraph and hold paragraphs of their own. */
    const boxes: Element[] = [];
    let fieldUrl = '';
    const visit = (node: Element, level: number): void => {
      checkDepth(level);
      const { localName } = node;
      if (localName === 'instrText') {
        fieldUrl = /HYPERLINK\s+"([^"]+)"/.exec(node.textContent ?? '')?.[1] ?? fieldUrl;
      }
      if (SKIPPED.has(localName)) return;
      if (localName === 'txbxContent') boxes.push(node);
      else if (localName === 't') text += node.textContent ?? '';
      else if (localName === 'tab') text += '   ';
      else if (localName === 'br' || localName === 'cr') text += '\n';
      else if (localName === 'noBreakHyphen') text += '-';
      else {
        for (const inner of node.children) visit(inner, level + 1);
        if (localName === 'hyperlink') {
          text = appendLink(text, links.get(attribute(node, 'id')) ?? '');
        } else if (localName === 'fldChar' && attribute(node, 'fldCharType') === 'end') {
          text = appendLink(text, fieldUrl);
          fieldUrl = '';
        }
      }
    };
    for (const node of paragraph.children) visit(node, depth + 1);
    lines.push(text.trim() && isListItem(paragraph) ? `• ${text.trim()}` : text);
    boxes.forEach((box) => readBlocks(box, depth + 1));
  }

  function readBlocks(parent: Element, depth: number): void {
    checkDepth(depth);
    for (const node of parent.children) {
      if (node.localName === 'p') readParagraph(node, depth + 1);
      else if (!SKIPPED.has(node.localName)) readBlocks(node, depth + 1);
    }
  }

  readBlocks(root, 0);
  return lines;
}

/** Reads the text of a DOCX: the headers, the document and the footers. */
export async function readDocx(bytes: Uint8Array): Promise<string> {
  const files = unpack(bytes);
  const names = Object.keys(files).filter((name) => TEXT_PART.test(name));
  // Other programs use the same container, for spreadsheets or slides.
  if (!names.some((name) => name.startsWith('word/document'))) throw new CvFileError('type');
  const read = (kind: string): string[] =>
    names
      .filter((name) => name.startsWith(`word/${kind}`))
      .map((name) => {
        const links = readLinks(files[name.replace(/^word\/(.+)$/, 'word/_rels/$1.rels')]);
        return readPart(parseXml(files[name]!).documentElement, links).join('\n');
      });
  // Each kind of page has its header, usually with the same text.
  return [...new Set(read('header')), ...read('document'), ...new Set(read('footer'))].join('\n');
}
