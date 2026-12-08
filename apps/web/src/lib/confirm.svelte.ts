export type ConfirmVariant = 'danger' | 'warning' | 'primary';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
}

interface PendingConfirm extends Required<ConfirmOptions> {
  resolve: (confirmed: boolean) => void;
}

class ConfirmStore {
  current = $state<PendingConfirm | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    if (this.current) {
      this.current.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      this.current = {
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Excluir',
        cancelLabel: options.cancelLabel ?? 'Cancelar',
        variant: options.variant ?? 'danger',
        resolve
      };
    });
  }

  confirm(): void {
    const pending = this.current;
    if (!pending) return;
    this.current = null;
    pending.resolve(true);
  }

  cancel(): void {
    const pending = this.current;
    if (!pending) return;
    this.current = null;
    pending.resolve(false);
  }
}

export const confirmDialog = new ConfirmStore();
