import {
  getDocument,
  PDFWorker,
  VerbosityLevel,
  type PDFPageProxy
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import { appendLink } from './append-link.js';
import { CvFileError } from './cv-file-error.js';
import { createPdfWorker } from './pdf-worker.js';

const MAX_PAGES = 20;
/** Far beyond what an import accepts; stops a document made to exhaust the browser. */
const MAX_TEXT_LENGTH = 300_000;

interface Line {
  text: string;
  /** Where each piece of the line is drawn, to find the ones a link covers. */
  boxes: { x: number; y: number }[];
}

type PdfText = Awaited<ReturnType<PDFPageProxy['getTextContent']>>['items'][number];
interface PdfLink {
  subtype: string;
  url?: string;
  unsafeUrl?: string;
  rect: [number, number, number, number];
}

/** The page's lines in the order the document draws them, which follows columns. */
function toLines(items: PdfText[]): Line[] {
  const lines: Line[] = [{ text: '', boxes: [] }];
  let previousY: number | undefined;
  for (const item of items) {
    if (!('str' in item)) continue;
    const { str, transform, width, height, hasEOL } = item;
    let line = lines.at(-1)!;
    const y = transform[5] as number;
    if (str.trim()) {
      // A gap, or going back up to another column, separates blocks of text.
      const gap = previousY === undefined ? 0 : previousY - y;
      if (!line.text && (gap > height * 2 || gap < -height)) {
        lines.push((line = { text: '', boxes: [] }));
      }
      previousY = y;
      line.boxes.push({ x: (transform[4] as number) + width / 2, y: y + height / 2 });
    }
    // A wide space holds two things apart, such as a job and its dates.
    line.text += str === ' ' && width > height * 2 ? '   ' : str;
    if (hasEOL) lines.push({ text: '', boxes: [] });
  }
  return lines;
}

function addLinks(lines: Line[], links: PdfLink[]): void {
  const pageText = lines.map(({ text }) => text).join('\n');
  const added = new Set<string>();
  const fromLast = [...lines].reverse();
  for (const { subtype, url, unsafeUrl, rect } of links) {
    const address = url ?? unsafeUrl;
    if (subtype !== 'Link' || !address || added.has(address)) continue;
    const [left, bottom, right, top] = rect;
    const line = fromLast.find(({ boxes }) =>
      boxes.some(({ x, y }) => x >= left && x <= right && y >= bottom && y <= top)
    );
    if (!line) continue;
    added.add(address);
    line.text = appendLink(line.text, address, pageText);
  }
}

function toCvFileError(err: unknown): CvFileError {
  if (err instanceof CvFileError) return err;
  const name = err instanceof Error ? err.name : '';
  return new CvFileError(name === 'PasswordException' ? 'protected' : 'corrupt');
}

/** Reads the text of a PDF, page by page, in a worker of its own. */
export async function readPdf(bytes: Uint8Array, signal: AbortSignal): Promise<string> {
  const port = createPdfWorker();
  const worker = port ? new PDFWorker({ port: port as never }) : undefined;
  const task = getDocument({
    data: bytes,
    worker,
    verbosity: VerbosityLevel.ERRORS,
    // Only the text matters: nothing is drawn, so no font or decoder is loaded.
    disableFontFace: true,
    useWasm: false,
    useSystemFonts: false,
    isImageDecoderSupported: false
  });
  /** A worker that does not start, or a cancelled import, would leave the task waiting. */
  const stopped = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    port?.addEventListener('error', () => reject(new CvFileError('reader')), { once: true });
  });
  stopped.catch(() => {});
  try {
    return await Promise.race([readPages(task), stopped]);
  } catch (err) {
    signal.throwIfAborted();
    throw toCvFileError(err);
  } finally {
    void task.destroy().catch(() => {});
    worker?.destroy();
    port?.terminate();
  }
}

async function readPages(task: ReturnType<typeof getDocument>): Promise<string> {
  const document = await task.promise;
  if (document.numPages > MAX_PAGES) throw new CvFileError('too-many-pages');
  const pages: string[] = [];
  let length = 0;
  for (let number = 1; number <= document.numPages && length < MAX_TEXT_LENGTH; number++) {
    const page = await document.getPage(number);
    const [content, links] = await Promise.all([
      page.getTextContent(),
      page.getAnnotations() as Promise<PdfLink[]>
    ]);
    const lines = toLines(content.items);
    addLinks(lines, links);
    const text = lines.map((line) => line.text).join('\n');
    pages.push(text);
    length += text.length;
  }
  return pages.join('\n').slice(0, MAX_TEXT_LENGTH);
}
