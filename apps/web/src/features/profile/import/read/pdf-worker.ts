import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';

/**
 * The thread that parses the PDF. Vite emits it as a file of the app itself, which the
 * production content security policy allows. Tests replace this module, as Node has no worker.
 */
export function createPdfWorker(): Worker | null {
  return new PdfWorker();
}
