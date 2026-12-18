import { STATUS } from '../copy.js';
import type { ChatTurn } from '../turn.js';

/** Generates the Word and PDF files and posts the card that downloads them. */
export async function generate(turn: ChatTurn): Promise<void> {
  turn.status('generating', STATUS.generating);
  const result = await turn.deps.applications.generate(turn.applicationId, {}, (event) => {
    if (event.stage !== 'completed' && event.stage !== 'error') {
      turn.emit({ type: 'status', stage: 'generating', message: event.message });
    }
  });
  const { application } = result;
  await turn.post({
    role: 'assistant',
    text: result.finalEvent.message,
    cards: [
      {
        kind: 'documents',
        hasDocx: Boolean(application.hasDocx),
        hasPdf: application.hasPdf,
        pageCount: application.pageCount,
        pdfExportError: application.pdfExportError ?? null
      }
    ]
  });
}
