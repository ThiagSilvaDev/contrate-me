import type {
  AdminSettings,
  CreateInviteInput,
  Invite,
  InviteResult,
  UpdateAdminSettingsInput,
  UserLimit,
  UserRole
} from '@contrate-me/shared';
import { api } from '$lib/api/index.js';
import { appState } from '$lib/app-state.svelte.js';
import { confirmDialog } from '$lib/confirm.svelte.js';
import { session } from '$lib/session.svelte.js';
import { toast } from '$lib/toast.svelte.js';

/** State and actions of the admin page. */
export class AdminPanel {
  settings = $state<AdminSettings | null>(null);
  invites = $state<Invite[] | null>(null);
  loadError = $state('');
  /** One change at a time: each answer replaces the whole list. */
  saving = $state(false);

  people = $derived(this.withStatus('active'));
  pending = $derived(this.withStatus('pending'));
  removed = $derived(this.withStatus('removed'));

  private withStatus(status: Invite['status']): Invite[] {
    return (this.invites ?? []).filter((person) => person.status === status);
  }

  async load(): Promise<void> {
    this.loadError = '';
    try {
      const [settings, invites] = await Promise.all([api.getAdminSettings(), api.listInvites()]);
      this.settings = settings;
      this.invites = invites;
    } catch (err) {
      this.loadError = err instanceof Error ? err.message : 'Não foi possível carregar.';
    }
  }

  /** Runs a change and returns its answer, or null when it failed or another one is running. */
  private async run<T>(task: () => Promise<T>): Promise<T | null> {
    if (this.saving) return null;
    this.saving = true;
    try {
      return await task();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar.');
      return null;
    } finally {
      this.saving = false;
    }
  }

  private async changeList(task: () => Promise<Invite[]>, success: string): Promise<boolean> {
    const invites = await this.run(task);
    if (!invites) return false;
    this.invites = invites;
    toast.success(success);
    return true;
  }

  /** The admin's own limit and the available models may depend on what changed. */
  private refreshOwnSettings(): void {
    void api
      .getSettings()
      .then((own) => appState.setSettings(own))
      .catch(() => {});
  }

  async saveSettings(input: UpdateAdminSettingsInput, success: string): Promise<boolean> {
    const settings = await this.run(() => api.updateAdminSettings(input));
    if (!settings) return false;
    this.settings = settings;
    toast.success(success);
    this.refreshOwnSettings();
    return true;
  }

  /** The caller shows the result, because a failed email needs an answer from the admin. */
  async invite(input: CreateInviteInput): Promise<InviteResult | null> {
    const result = await this.run(() => api.createInvite(input));
    if (result) this.invites = result.invites;
    return result;
  }

  async resend(person: Invite): Promise<void> {
    const result = await this.run(() => api.resendInvite(person.id));
    if (!result) return;
    this.invites = result.invites;
    if (result.emailSent) toast.success(`Convite reenviado para ${person.email}.`);
    else toast.error('Não foi possível enviar o e-mail. Copie o convite e envie você mesmo.');
  }

  async setLimit(person: Invite, limit: UserLimit): Promise<boolean> {
    const saved = await this.changeList(
      () => api.updateInvite(person.id, { limit }),
      'Limite atualizado.'
    );
    if (saved && person.email === session.user?.email) this.refreshOwnSettings();
    return saved;
  }

  async setRole(person: Invite, role: UserRole): Promise<void> {
    if (role === 'admin') {
      const confirmed = await confirmDialog.ask({
        title: 'Tornar admin?',
        message: `${person.email} poderá convidar e remover pessoas, excluir os dados de quem saiu e mudar chaves, limites e orçamento.`,
        confirmLabel: 'Tornar admin',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    await this.changeList(() => api.updateInvite(person.id, { role }), 'Papel atualizado.');
  }

  async removeAccess(person: Invite): Promise<void> {
    const confirmed = await confirmDialog.ask({
      title: 'Remover acesso?',
      message: `${person.email} sai do app agora, em todos os dispositivos. Os dados ficam guardados até você excluí-los e voltam com um novo convite.`,
      confirmLabel: 'Remover acesso'
    });
    if (confirmed) await this.changeList(() => api.removeInvite(person.id), 'Acesso removido.');
  }

  async cancelInvite(person: Invite): Promise<void> {
    const confirmed = await confirmDialog.ask({
      title: 'Cancelar convite?',
      message: `${person.email} não poderá mais entrar no app.`,
      confirmLabel: 'Cancelar convite',
      cancelLabel: 'Manter'
    });
    if (confirmed) await this.changeList(() => api.removeInvite(person.id), 'Convite cancelado.');
  }

  async deleteData(person: Invite): Promise<void> {
    const confirmed = await confirmDialog.ask({
      title: 'Excluir todos os dados?',
      message: `O perfil, as candidaturas, as conversas e os arquivos de ${person.email} serão apagados para sempre. O gasto com IA continua no total do app, sem identificar a pessoa.`,
      confirmLabel: 'Excluir para sempre'
    });
    if (confirmed) await this.changeList(() => api.deletePerson(person.id), 'Dados excluídos.');
  }
}
