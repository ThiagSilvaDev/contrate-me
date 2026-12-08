import { extractJobFromDocument } from './extractors/index.js';

export const extractedJob = extractJobFromDocument(
  document,
  window.location.href,
  window.getSelection()?.toString() ?? ''
);
