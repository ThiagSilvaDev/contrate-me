import { toast as sonnerToast } from 'svelte-sonner';

export interface ToastMessage {
  id: string | number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

class ToastStore {
  push(text: string, kind: ToastMessage['kind'] = 'info', durationMs = 4000): string | number {
    if (kind === 'success') {
      return sonnerToast.success(text, { duration: durationMs });
    }
    if (kind === 'error') {
      return sonnerToast.error(text, { duration: durationMs });
    }
    return sonnerToast.info(text, { duration: durationMs });
  }

  /** A message that stays longer and leads somewhere, with a second line when it needs one. */
  withAction(
    text: string,
    kind: ToastMessage['kind'],
    action: { label: string; onClick: () => void },
    description?: string
  ): string | number {
    return sonnerToast[kind](text, { duration: 10_000, action, description });
  }

  success(text: string): string | number {
    return this.push(text, 'success', 4000);
  }

  error(text: string): string | number {
    return this.push(text, 'error', 6000);
  }

  dismiss(id?: string | number): void {
    sonnerToast.dismiss(id);
  }
}

export const toast = new ToastStore();
