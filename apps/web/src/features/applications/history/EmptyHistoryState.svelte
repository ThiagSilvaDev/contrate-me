<script lang="ts">
  import { Briefcase, Plus } from '@lucide/svelte';
  import { session } from '$lib/session.svelte.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Empty from '$lib/components/ui/empty/index.js';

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
      onNavigate(needsProfile ? '/profile' : needsKey ? '/settings/ai' : '/applications/new');
    }
  }
</script>

<Empty.Root class="border-border bg-card border border-dashed py-14">
  <Empty.Header>
    <Empty.Media variant="icon"><Briefcase aria-hidden="true" /></Empty.Media>
    <Empty.Title><h2>Nenhuma candidatura ainda</h2></Empty.Title>
    {#if checkingSetup}
      <p role="status" class="text-muted-foreground text-sm">Verificando a configuração inicial…</p>
    {:else}
      <Empty.Description>
        {#if setupUnavailable}
          Não foi possível verificar o perfil e a chave da API.
        {:else if needsProfile}
          Adicione seu nome e cadastre uma experiência ou projeto para começar.
        {:else if needsKey}
          {session.isAdmin
            ? 'O modelo escolhido está sem chave da API no servidor. Defina a chave no ambiente ou escolha outro modelo.'
            : 'O modelo escolhido está sem chave da API. Escolha outro ou fale com quem administra o app.'}
        {:else}
          Cole a descrição de uma vaga para adaptar seu currículo.
        {/if}
      </Empty.Description>
    {/if}
  </Empty.Header>
  {#if !checkingSetup}
    <Empty.Content>
      <Button onclick={handlePrimaryAction} size="lg" class="px-4">
        {#if setupUnavailable}
          Tentar novamente
        {:else if needsProfile}
          Completar perfil
        {:else if needsKey}
          Escolher outro modelo
        {:else}
          <Plus aria-hidden="true" />
          Analisar primeira vaga
        {/if}
      </Button>
    </Empty.Content>
  {/if}
</Empty.Root>
