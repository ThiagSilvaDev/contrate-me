<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LoaderCircle } from '@lucide/svelte';
  import { MAX_PROFILE_HEADLINE_LENGTH, type FullProfile } from '@vitfolio/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { api, ApiError } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { confirmDialog } from '$lib/confirm.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import { registerUnsavedGuard } from '$lib/unsaved-guard.svelte.js';
  import { toBasicProfileForm } from '../profile/state/mappers.js';

  interface Props {
    profile: FullProfile;
    /** What is typed, kept by the page: it shows on the résumé and survives a look at the import. */
    name: string | undefined;
    role: string | undefined;
    /** The main thing to do on the screen, instead of the import. */
    primary: boolean;
    onSaved: () => void;
  }

  let { profile, name = $bindable(), role = $bindable(), primary, onSaved }: Props = $props();

  /** What the fields open with: what the profile has, or the name of the account. */
  const initial = untrack(() => ({
    name: profile.basics.fullName || (session.user?.name ?? ''),
    role: profile.basics.headline
  }));
  name ??= initial.name;
  role ??= initial.role;
  let nameField = $state<HTMLInputElement | null>(null);
  let nameError = $state('');
  let saveError = $state('');
  let saving = $state(false);
  let saved = false;
  let isGone = false;

  const discardOptions = {
    title: 'Sair sem salvar?',
    message: 'O que você escreveu aqui não vai para o perfil.',
    confirmLabel: 'Sair sem salvar',
    cancelLabel: 'Continuar',
    variant: 'warning' as const
  };
  /** Once the save is on its way, leaving does not call it back. */
  const savingOptions = {
    title: 'Ainda estamos salvando',
    message:
      'Se você sair agora, o que escreveu pode ser salvo mesmo assim. Espere só mais um instante para ter certeza.',
    confirmLabel: 'Sair assim mesmo',
    cancelLabel: 'Esperar',
    variant: 'warning' as const
  };

  /** A field left alone or empty never replaces what is stored. */
  const chosen = (typed: string, opened: string, stored: string) =>
    typed && (typed !== opened || !stored) ? typed : stored;

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (saving) return;
    const typed = { name: (name ?? '').trim(), role: (role ?? '').trim() };
    if (!typed.name) {
      nameError = 'Escreva seu nome para continuar.';
      nameField?.focus();
      return;
    }
    saving = true;
    saveError = '';
    try {
      // Read again: saving sends all the basic data, and another tab may have changed it.
      const { basics } = await appState.loadProfile();
      const fullName = chosen(typed.name, initial.name, basics.fullName);
      const headline = chosen(typed.role, initial.role, basics.headline);
      if (fullName !== basics.fullName || headline !== basics.headline) {
        const input = { ...toBasicProfileForm(basics), fullName, headline };
        appState.setProfile(await api.updateProfile(input));
      }
      saved = true;
    } catch (err) {
      saveError = err instanceof ApiError ? err.message : 'Tente de novo em alguns instantes.';
    } finally {
      saving = false;
    }
    if (isGone) return;
    // The question about leaving has its answer now: go when it is saved, stay to see the error.
    if (confirmDialog.current?.title === savingOptions.title) {
      if (saved) confirmDialog.confirm();
      else confirmDialog.cancel();
    } else if (saved) onSaved();
  }

  onMount(() => {
    const unregister = registerUnsavedGuard({
      // Inside the welcome nothing typed is lost.
      isDirty: (to) =>
        saving ||
        (!saved && to?.name !== 'welcome' && (name !== initial.name || role !== initial.role)),
      confirm: () => (saving ? savingOptions : discardOptions)
    });
    return () => {
      isGone = true;
      unregister();
    };
  });
</script>

<form novalidate class="space-y-5" onsubmit={save}>
  <div class="space-y-4">
    <div class="space-y-2">
      <Label for="welcome-name">Seu nome</Label>
      <Input
        id="welcome-name"
        bind:ref={nameField}
        bind:value={name}
        autocomplete="name"
        maxlength={160}
        class="h-10"
        oninput={() => (nameError = '')}
        aria-invalid={nameError ? 'true' : undefined}
        aria-describedby={nameError ? 'welcome-name-error' : undefined}
      />
      {#if nameError}
        <p id="welcome-name-error" class="text-danger text-sm">{nameError}</p>
      {/if}
    </div>
    <div class="space-y-2">
      <Label for="welcome-role">Cargo que você procura (opcional)</Label>
      <Input
        id="welcome-role"
        bind:value={role}
        autocomplete="organization-title"
        maxlength={MAX_PROFILE_HEADLINE_LENGTH}
        class="h-10"
        aria-describedby="welcome-role-hint"
      />
      <p id="welcome-role-hint" class="text-muted-foreground text-xs">
        Aparece abaixo do seu nome no currículo.
        {#if initial.role}
          Se ficar em branco, o cargo atual continua no perfil. Para apagar, use o Perfil mestre.
        {/if}
      </p>
    </div>
  </div>
  {#if saveError}
    <ErrorAlert title="Não foi possível salvar" message={saveError} />
  {/if}
  <div class="flex flex-wrap items-center gap-2">
    <Button
      type="submit"
      variant={primary ? 'default' : 'outline'}
      size="lg"
      class="h-10 px-5"
      aria-busy={saving}
    >
      {#if saving}
        <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Salvando…
      {:else}
        Salvar e continuar
      {/if}
    </Button>
  </div>
</form>
