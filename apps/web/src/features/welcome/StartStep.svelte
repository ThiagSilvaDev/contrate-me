<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ClipboardPaste } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import CvFileDrop from '../profile/import/CvFileDrop.svelte';
  import type { AiAccess } from './ai-access.js';

  interface Props {
    /** Reading a CV needs the AI. */
    ai: AiAccess;
    /** The profile already has something, which nothing here erases. */
    hasProfile: boolean;
    onFile: (file: File) => void;
    onPaste: () => void;
    onChooseModel: () => void;
    /** The name and role, for who starts without a CV. */
    children: Snippet;
  }

  let { ai, hasProfile, onFile, onPaste, onChooseModel, children }: Props = $props();
</script>

{#if ai === 'ready'}
  <div class="space-y-3">
    <CvFileDrop title="Trazer meu currículo" onPick={onFile} />
    <Button variant="ghost" class="-ml-2.5" onclick={onPaste}>
      <ClipboardPaste aria-hidden="true" />
      Colar o texto do currículo ou do LinkedIn
    </Button>
    <p class="text-muted-foreground text-sm leading-relaxed text-pretty">
      O arquivo não sai do seu dispositivo: só o texto dele é enviado. E nada entra no perfil antes
      de você revisar.
      {#if hasProfile}O que já está lá continua como está.{/if}
    </p>
  </div>
{:else}
  <div class="space-y-3">
    <p class="text-foreground text-sm leading-relaxed text-pretty">
      {#if ai === 'other-model'}
        Quem lê um currículo pronto é uma IA, e o modelo escolhido não está disponível. Dá para
        escolher outro ou começar com o seu nome agora e importar o currículo depois.
      {:else}
        Quem lê um currículo pronto é uma IA, e ela ainda não está ligada por aqui. Dá para começar
        com o seu nome agora e importar o currículo depois, pelo Perfil mestre.
      {/if}
    </p>
    {#if ai === 'other-model'}
      <Button variant="outline" onclick={onChooseModel}>Escolher outro modelo</Button>
    {/if}
  </div>
{/if}

<section aria-labelledby="welcome-by-hand" class="border-border space-y-4 border-t pt-6">
  <h2 id="welcome-by-hand" class="section-title">
    {#if hasProfile}
      {ai === 'ready' ? 'Ou confira o seu nome' : 'Confira o seu nome'}
    {:else}
      {ai === 'ready' ? 'Ou comece pelo seu nome' : 'Comece pelo seu nome'}
    {/if}
  </h2>
  {@render children()}
</section>
