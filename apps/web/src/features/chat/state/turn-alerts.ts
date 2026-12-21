/** Tells the user that a turn ended while they were looking at something else. */

const APP_TITLE = 'Contrate-me — Currículos sob medida em Word e PDF';

export type TurnOutcome = 'done' | 'failed';

/** The tab's title: what the AI is doing matters more than the app's name. */
export function chatTitle(
  jobTitle: string | null,
  running: boolean,
  unseen: TurnOutcome | null
): string {
  const state = running
    ? 'Trabalhando…'
    : unseen === 'done'
      ? '✓ Pronto'
      : unseen === 'failed'
        ? '! Não terminou'
        : '';
  return [state, jobTitle || 'Nova candidatura', 'Contrate-me'].filter(Boolean).join(' · ');
}

export function resetTitle(): void {
  document.title = APP_TITLE;
}

export function canAskToNotify(): boolean {
  return typeof Notification !== 'undefined' && Notification.permission === 'default';
}

export async function askToNotify(): Promise<boolean> {
  return (await Notification.requestPermission()) === 'granted';
}

/** A system notification, only when allowed and the page is out of sight. */
export function notifyTurnEnded(jobTitle: string, outcome: TurnOutcome): void {
  if (!document.hidden) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const notification = new Notification(
    outcome === 'done' ? 'A IA terminou' : 'A IA não conseguiu terminar',
    { body: jobTitle, tag: 'contrate-me-chat' }
  );
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

/** The application on screen; a turn followed in the background stays quiet about it. */
let onScreen: string | null = null;

export function setOnScreen(applicationId: string | null): void {
  onScreen = applicationId;
}

export function isOnScreen(applicationId: string): boolean {
  return onScreen === applicationId;
}

export const BUDGET_EXCEEDED_CODE = 'BUDGET_EXCEEDED';

export const BUDGET_EXCEEDED_ALERT_MESSAGE =
  'Você atingiu o orçamento mensal de IA. Aumente ou remova o limite em Configurações para continuar.';

export interface TurnAlert {
  message: string;
  retryable: boolean;
  settingsLink?: { href: string; label: string };
}

/** Shapes a chat error into a user-facing alert, mapping BUDGET_EXCEEDED to a non-retryable link to Settings. */
export function describeTurnAlert(input: {
  message: string;
  code?: string;
  retryable?: boolean;
}): TurnAlert {
  if (input.code === BUDGET_EXCEEDED_CODE) {
    return {
      message: input.message || BUDGET_EXCEEDED_ALERT_MESSAGE,
      retryable: false,
      settingsLink: { href: '/settings', label: 'Abrir Configurações' }
    };
  }
  return {
    message: input.message,
    retryable: input.retryable ?? true
  };
}
