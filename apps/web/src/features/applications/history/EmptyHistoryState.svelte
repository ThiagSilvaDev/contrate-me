<script lang="ts">
  import { FilePlusCorner, Sparkles } from '@lucide/svelte';
  import { appState } from '$lib/app-state.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';

  interface Props {
    checkingSetup: boolean;
    profileLoaded: boolean;
    profileReady: boolean;
    apiKeyConfigured: boolean | null;
    onRetrySetup: () => void;
    onNavigate: (path: string) => void;
  }

  let {
    checkingSetup,
    profileLoaded,
    profileReady,
    apiKeyConfigured,
    onRetrySetup,
    onNavigate
  }: Props = $props();

  const setupUnavailable = $derived(!profileLoaded || apiKeyConfigured === null);
  const needsProfile = $derived(!profileReady);
  const needsKey = $derived(apiKeyConfigured === false);

  function handlePrimaryAction() {
    if (setupUnavailable) {
      onRetrySetup();
    } else {
      onNavigate(needsProfile ? '/profile' : needsKey ? appState.apiKeyPath : '/applications/new');
    }
  }
</script>

<Card.Root class="rounded-2xl border-dashed py-14">
  <Card.Content class="px-8 text-center">
    <div
      class="bg-primary/10 text-primary mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
    >
      <Sparkles class="h-6 w-6" aria-hidden="true" />
    </div>
    <h3 class="text-foreground text-base font-semibold">Nenhuma candidatura criada ainda</h3>
    {#if checkingSetup}
      <p role="status" class="text-muted-foreground mt-2 text-sm">
        Verificando a configuração inicial…
      </p>
    {:else}
      <p class="text-muted-foreground mx-auto mt-2 max-w-md text-sm">
        {#if setupUnavailable}
          Não foi possível verificar o perfil e a chave da API.
        {:else if needsProfile}
          Adicione seu nome e cadastre uma experiência ou projeto para começar.
        {:else if needsKey}
          {session.isAdmin
            ? 'Adicione a chave da API do modelo escolhido para analisar vagas e adaptar o currículo.'
            : 'O modelo escolhido está sem chave da API. Escolha outro ou fale com quem administra o app.'}
        {:else}
          Cole a descrição de uma vaga para adaptar seu currículo.
        {/if}
      </p>
      <Button onclick={handlePrimaryAction} class="mt-6 rounded-xl px-4 py-2.5">
        {#if setupUnavailable}
          Tentar novamente
        {:else if needsProfile}
          Completar perfil
        {:else if needsKey}
          {session.isAdmin ? 'Configurar chave da API' : 'Escolher outro modelo'}
        {:else}
          <FilePlusCorner class="size-4" aria-hidden="true" />
          Analisar primeira vaga
        {/if}
      </Button>
    {/if}
  </Card.Content>
</Card.Root>
