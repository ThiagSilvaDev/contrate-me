<script lang="ts">
  import { TriangleExclamationPoint } from '@lucide/svelte';

  interface Props {
    profileReady: boolean;
    apiKeyConfigured: boolean | null;
    onGoToProfile: () => void;
    onGoToSettings: () => void;
  }

  let { profileReady, apiKeyConfigured, onGoToProfile, onGoToSettings }: Props = $props();
</script>

{#if !profileReady || apiKeyConfigured === false}
  <div
    class="border-warning/25 bg-warning/10 text-warning flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-xs"
  >
    <div class="flex items-start gap-2.5">
      <TriangleExclamationPoint class="text-warning mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        <p class="font-semibold">Atenção antes de continuar</p>
        <p class="text-warning mt-0.5">
          {#if !profileReady && apiKeyConfigured === false}
            Seu Perfil Mestre ainda está incompleto e a chave da DeepSeek API não foi configurada.
          {:else if !profileReady}
            Seu Perfil Mestre precisa ao menos do nome completo e de uma experiência ou projeto para
            gerar propostas precisas.
          {:else}
            Nenhuma chave DEEPSEEK_API_KEY configurada — configure-a antes de analisar a vaga.
          {/if}
        </p>
      </div>
    </div>

    <div class="flex items-center gap-2">
      {#if !profileReady}
        <button
          type="button"
          onclick={onGoToProfile}
          class="border-warning/25 bg-card text-warning hover:bg-warning/15 rounded-xl border px-3 py-1.5 font-semibold transition"
        >
          Completar Perfil
        </button>
      {/if}
      {#if apiKeyConfigured === false}
        <button
          type="button"
          onclick={onGoToSettings}
          class="border-warning/25 bg-card text-warning hover:bg-warning/15 rounded-xl border px-3 py-1.5 font-semibold transition"
        >
          Configurar API Key
        </button>
      {/if}
    </div>
  </div>
{/if}
