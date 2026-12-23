import { inviteMessage } from '@contrate-me/shared';
import { toast } from '$lib/toast.svelte.js';

export const inviteText = (email: string): string =>
  inviteMessage({ email, appUrl: window.location.origin });

/** Copies the invite, for an admin who sends it by other means. */
export async function copyInvite(email: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(inviteText(email));
    toast.success('Convite copiado.');
  } catch {
    toast.error('Não foi possível copiar o convite.');
  }
}
