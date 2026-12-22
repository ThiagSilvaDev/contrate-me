<script lang="ts">
  import { TriangleExclamationPoint, CircleCheck } from '@lucide/svelte';
  import { appState } from '$lib/app-state.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import type { ProfileReadiness } from '../../../lib/readiness.js';

  interface Props {
    profileReadiness: ProfileReadiness;
    apiKeyConfigured: boolean;
    onNavigate: (path: string) => void;
  }

  let { profileReadiness, apiKeyConfigured, onNavigate }: Props = $props();
</script>

<section
  aria-label="Checklist de preparação"
  class="border-primary/25 from-accent to-card mb-6 rounded-2xl border bg-linear-to-br p-5"
>
  <div class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h3 class="text-foreground text-sm font-semibold">
        Configure o ambiente para começar com precisão
      </h3>
      <p class="text-muted-foreground mt-0.5 text-xs">
        Complete os itens abaixo para analisar vagas e gerar currículos.
      </p>
    </div>
  </div>

  <div class="mt-4 grid gap-3 sm:grid-cols-2">
    <!-- Step 1: Profile -->
    <button
      type="button"
      onclick={() => onNavigate('/profile')}
      class={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
        profileReadiness.isReadyForApplications
          ? 'border-success/25 bg-success/10 hover:bg-success/15'
          : 'border-border bg-card hover:border-primary/25 hover:shadow-xs'
      }`}
    >
      {#if profileReadiness.isReadyForApplications}
        <CircleCheck class="text-success mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {:else}
        <span
          class="bg-primary text-primary-foreground mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
          >1</span
        >
      {/if}
      <div class="min-w-0">
        <p class="text-foreground text-xs font-semibold">Perfil mestre</p>
        <p class="text-muted-foreground mt-0.5 text-[11px]">
          {profileReadiness.isReadyForApplications
            ? `Pronto (${profileReadiness.percent}% preenchido)`
            : `Falta: ${profileReadiness.missingLabels.slice(0, 2).join(', ')}`}
        </p>
      </div>
    </button>

    <!-- Step 2: AI provider key -->
    <button
      type="button"
      onclick={() => onNavigate(appState.apiKeyPath)}
      class={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
        apiKeyConfigured
          ? 'border-success/25 bg-success/10 hover:bg-success/15'
          : 'border-warning/25 bg-warning/10 hover:bg-warning/15'
      }`}
    >
      {#if apiKeyConfigured}
        <CircleCheck class="text-success mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {:else}
        <TriangleExclamationPoint class="text-warning mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {/if}
      <div class="min-w-0">
        <p class="text-foreground text-xs font-semibold">Chave da API de IA</p>
        <p class="text-muted-foreground mt-0.5 text-[11px]">
          {apiKeyConfigured
            ? 'Chave configurada e pronta'
            : session.isAdmin
              ? 'Clique para adicionar a chave'
              : 'Peça a quem administra o app'}
        </p>
      </div>
    </button>
  </div>
</section>
