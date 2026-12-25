<script lang="ts">
  import { onMount } from 'svelte';
  import { ArrowLeft, LoaderCircle } from '@lucide/svelte';
  import { NOT_INVITED_CODE, SIGN_IN_CODE_LENGTH } from '@vitfolio/shared';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import * as InputOTP from '$lib/components/ui/input-otp/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Separator } from '$lib/components/ui/separator/index.js';
  import { api } from '$lib/api/index.js';
  import { SESSION_EXPIRED } from '$lib/session.svelte.js';
  import { codeSentTo, rememberCodeSent } from '$lib/sign-in-code.js';
  import { safeReturnPath } from '$lib/sign-in-return.js';

  const params = new URLSearchParams(window.location.search);
  const next = safeReturnPath(params.get('next'), window.location.origin);

  /** Why the browser was sent here, when it was not the person who came. */
  function arrivalError(code: string | null): string {
    if (!code) return '';
    if (code === NOT_INVITED_CODE) {
      return 'Este e-mail não tem convite. Fale com quem administra o app.';
    }
    if (code === SESSION_EXPIRED) return 'Sua sessão terminou. Entre de novo para continuar.';
    return 'Não foi possível entrar com o Google. Tente de novo ou use um código por e-mail.';
  }

  const waitingFor = codeSentTo();
  let step = $state<'email' | 'code'>(waitingFor ? 'code' : 'email');
  let email = $state(waitingFor ?? '');
  let emailError = $state('');
  let code = $state('');
  let codeError = $state('');
  let busy = $state(false);
  let googleEnabled = $state(false);
  let error = $state(arrivalError(params.get('error')));
  let notice = $state('');

  /** Where the person types in the step on screen. */
  function field() {
    const id = step === 'email' ? 'login-email' : 'login-code';
    return document.getElementById(id) as HTMLInputElement | null;
  }

  /** Runs one request at a time, showing why it failed. */
  async function run(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    notice = '';
    try {
      await task();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Não foi possível entrar. Tente de novo.';
    } finally {
      busy = false;
    }
  }

  function sendCode(event?: SubmitEvent) {
    event?.preventDefault();
    const again = step === 'code';
    if (!again && !field()?.validity.valid) {
      emailError = email.trim()
        ? 'Este e-mail parece incompleto. Confira se não faltou nada.'
        : 'Digite seu e-mail para receber o código.';
      field()?.focus();
      return;
    }
    void run(async () => {
      await api.sendSignInCode(email.trim());
      rememberCodeSent(email.trim());
      code = '';
      codeError = '';
      step = 'code';
      if (again) notice = 'Pedimos um novo código. O anterior não vale mais.';
    });
  }

  function verify(event?: SubmitEvent) {
    event?.preventDefault();
    if (code.length !== SIGN_IN_CODE_LENGTH) {
      codeError = `Digite os ${SIGN_IN_CODE_LENGTH} números do código.`;
      field()?.focus();
      return;
    }
    void run(async () => {
      try {
        await api.signInWithCode(email.trim(), code);
      } catch (err) {
        code = '';
        throw err;
      }
      rememberCodeSent(null);
      // A fresh load starts the app with only this person's data.
      window.location.replace(next);
      await new Promise(() => {});
    });
  }

  function withGoogle() {
    void run(async () => {
      const { url } = await api.startGoogleSignIn(next);
      window.location.assign(url);
    });
  }

  function changeEmail() {
    rememberCodeSent(null);
    step = 'email';
    code = '';
    codeError = '';
    error = '';
    notice = '';
  }

  // Puts the cursor where the person types next, also after a refused code.
  $effect(() => {
    if (!busy) field()?.focus();
  });

  onMount(() => {
    // Without the options the code still works.
    void api
      .getSignInOptions()
      .then(({ google }) => (googleEnabled = google))
      .catch(() => {});
  });
</script>

<svelte:head>
  <title>Entrar · Vitfolio</title>
</svelte:head>

<main class="bg-background text-foreground flex min-h-full items-center justify-center p-4">
  <div class="w-full max-w-sm">
    <div class="mb-6 flex flex-col items-center gap-3 text-center">
      <img src="/vitfolio-logo.png" alt="" class="size-12 rounded-xl" />
      <div>
        <h1 class="font-display text-2xl font-bold tracking-[-0.03em]">Vitfolio</h1>
        <p class="text-muted-foreground mt-1 text-sm">Currículos sob medida para cada vaga</p>
      </div>
    </div>

    <Card.Root class="rounded-2xl">
      <Card.Content class="space-y-5 px-6 py-2">
        {#if error}
          <ErrorAlert title={error} />
        {/if}

        {#if step === 'email'}
          <form onsubmit={sendCode} novalidate class="space-y-4">
            <div class="space-y-2">
              <Label for="login-email">E-mail</Label>
              <Input
                id="login-email"
                type="email"
                name="email"
                autocomplete="email"
                required
                maxlength={254}
                placeholder="voce@exemplo.com"
                bind:value={email}
                disabled={busy}
                class="h-10"
                oninput={() => (emailError = '')}
                aria-invalid={emailError ? 'true' : undefined}
                aria-describedby={emailError ? 'login-email-error' : undefined}
              />
              {#if emailError}
                <p id="login-email-error" role="alert" class="text-danger text-sm">{emailError}</p>
              {/if}
            </div>
            <Button type="submit" class="h-10 w-full" disabled={busy}>
              {#if busy}<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />{/if}
              Receber código por e-mail
            </Button>
          </form>

          {#if googleEnabled}
            <div class="flex items-center gap-3" aria-hidden="true">
              <Separator class="flex-1" />
              <span class="text-muted-foreground text-xs">ou</span>
              <Separator class="flex-1" />
            </div>
            <Button variant="outline" class="h-10 w-full" disabled={busy} onclick={withGoogle}>
              <svg viewBox="0 0 24 24" class="size-4" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.2-4 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.7c1.8 0 3.3.6 4.6 1.8L20 3.1A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-5 6.7-5Z"
                />
              </svg>
              Entrar com Google
            </Button>
          {/if}

          <p class="text-muted-foreground text-center text-xs">
            O acesso é só para quem recebeu um convite.
          </p>
        {:else}
          <form onsubmit={verify} novalidate class="space-y-4">
            <div>
              <h2 class="text-base font-semibold">Digite o código</h2>
              <p class="text-muted-foreground mt-1 text-sm">
                Se <span class="text-foreground font-medium break-all">{email.trim()}</span> tiver
                convite, o código de {SIGN_IN_CODE_LENGTH} números chega em instantes. Ele vale por 5
                minutos.
              </p>
            </div>
            <!-- The room it keeps for a password manager would push the card sideways. -->
            <InputOTP.Root
              inputId="login-code"
              maxlength={SIGN_IN_CODE_LENGTH}
              bind:value={code}
              onValueChange={() => (codeError = '')}
              onComplete={() => verify()}
              disabled={busy}
              pattern="^\d+$"
              inputmode="numeric"
              autocomplete="one-time-code"
              pushPasswordManagerStrategy="none"
              aria-label="Código de acesso"
              aria-invalid={codeError ? 'true' : undefined}
              aria-describedby={codeError ? 'login-code-error' : undefined}
              class="justify-center"
            >
              {#snippet children({ cells })}
                <InputOTP.Group>
                  {#each cells as cell, index (index)}
                    <InputOTP.Slot
                      {cell}
                      class="size-11 text-lg"
                      aria-invalid={codeError ? 'true' : undefined}
                    />
                  {/each}
                </InputOTP.Group>
              {/snippet}
            </InputOTP.Root>
            {#if codeError}
              <p id="login-code-error" role="alert" class="text-danger text-center text-sm">
                {codeError}
              </p>
            {/if}
            <Button type="submit" class="h-10 w-full" disabled={busy}>
              {#if busy}<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />{/if}
              Entrar
            </Button>
          </form>

          <p class="text-muted-foreground min-h-4 text-center text-xs" role="status">{notice}</p>

          <div class="flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onclick={changeEmail} disabled={busy}>
              <ArrowLeft class="size-3.5" aria-hidden="true" />
              Trocar e-mail
            </Button>
            <Button variant="ghost" size="sm" onclick={() => sendCode()} disabled={busy}>
              Enviar outro código
            </Button>
          </div>
        {/if}
      </Card.Content>
    </Card.Root>
  </div>
</main>
