import { handleRequest, sendSelection } from './background/handlers.js';
import { parseExtensionRequest, type FailureResponse } from './messages.js';

const CONTEXT_MENU_ID = 'contrate-me-send-selection';

function registerContextMenu(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: 'Enviar seleção para o Contrate-me',
      contexts: ['selection']
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  void sendSelection(info, tab).catch((err: unknown) => {
    console.error('Contrate-me: sending the selection failed', err);
  });
});

chrome.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
  // Only this extension's own pages talk to the worker.
  if (sender.id !== chrome.runtime.id) return false;

  const request = parseExtensionRequest(rawMessage);
  if (!request) {
    console.warn('Contrate-me: ignored malformed message', rawMessage);
    sendResponse({ ok: false, error: 'Mensagem inválida.' } satisfies FailureResponse);
    return false;
  }

  void handleRequest(request)
    .catch((err: unknown): FailureResponse => {
      console.error(`Contrate-me: ${request.type} failed`, err);
      return { ok: false, error: 'Erro inesperado na extensão. Tente novamente.' };
    })
    .then(sendResponse);
  return true;
});
