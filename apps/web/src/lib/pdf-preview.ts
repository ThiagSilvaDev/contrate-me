const PDF_PREVIEW_HASH = 'navpanes=0&pagemode=none&view=FitH';

export function buildPdfPreviewUrl(baseUrl: string): string {
  const [urlWithoutHash] = baseUrl.split('#', 1);
  return `${urlWithoutHash}#${PDF_PREVIEW_HASH}`;
}
