import { MIN_CV_TEXT_LENGTH, normalizeCvText } from '@vitfolio/shared';
import { CvFileError } from './cv-file-error.js';

export const MAX_CV_FILE_MB = 10;
/** What the file picker offers; the content of the file is what decides. */
export const CV_FILE_TYPES =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

type FileKind = 'pdf' | 'zip';

const startsWith = (bytes: Uint8Array, signature: readonly number[]): boolean =>
  signature.every((byte, index) => bytes[index] === byte);

function includesText(bytes: Uint8Array, text: string, charBytes = 1): boolean {
  const last = bytes.length - text.length * charBytes;
  for (let start = 0; start <= last; start++) {
    let index = 0;
    while (index < text.length && bytes[start + index * charBytes] === text.charCodeAt(index)) {
      index++;
    }
    if (index === text.length) return true;
  }
  return false;
}

/** Tells the formats apart by their first bytes: names and types are often wrong. */
function fileKind(bytes: Uint8Array): FileKind {
  if (includesText(bytes.subarray(0, 1024), '%PDF-')) return 'pdf';
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    // The container of the old .doc is also how Word stores a .docx with a password.
    throw new CvFileError(includesText(bytes, 'EncryptedPackage', 2) ? 'protected' : 'old-word');
  }
  throw new CvFileError('type');
}

/** Each reader is its own chunk, fetched when someone picks a file of that kind. */
async function loadReader(kind: FileKind) {
  try {
    return kind === 'pdf'
      ? (await import('./read-pdf.js')).readPdf
      : (await import('./read-docx.js')).readDocx;
  } catch {
    throw new CvFileError('reader');
  }
}

/** The bytes of the file, which may have moved or changed since it was picked. */
async function bytesOf(file: Blob): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new CvFileError('unreadable');
  }
}

/** Reads the text of a PDF or DOCX in the browser. The file is not sent anywhere. */
export async function readCvFile(file: Blob, signal: AbortSignal): Promise<string> {
  if (file.size > MAX_CV_FILE_MB * 1024 * 1024) throw new CvFileError('too-big');
  const bytes = await bytesOf(file);
  const kind = fileKind(bytes);
  const read = await loadReader(kind);
  signal.throwIfAborted();
  const text = await read(bytes, signal).then(normalizeCvText, (err: unknown) => {
    signal.throwIfAborted();
    // Such as a document nested so deep that the browser runs out of stack.
    throw err instanceof CvFileError ? err : new CvFileError('corrupt');
  });
  signal.throwIfAborted();
  // A scanned page is a picture: there is little or nothing to read in it.
  if (text.length < MIN_CV_TEXT_LENGTH) throw new CvFileError('no-text');
  return text;
}
