<script lang="ts">
  import { LoaderCircle } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';

  interface Props {
    /** The page's chunk could not be fetched. */
    failed: boolean;
    onRetry: () => void;
  }

  let { failed, onRetry }: Props = $props();
</script>

{#if failed}
  <div class="mx-auto max-w-xl p-6">
    <ErrorAlert
      title="Não foi possível carregar esta página."
      message="Confira a conexão com o servidor e tente de novo."
      {onRetry}
    />
  </div>
{:else}
  <div
    class="text-muted-foreground flex h-full min-h-40 items-center justify-center gap-2 text-sm"
    role="status"
    aria-live="polite"
  >
    <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
    Carregando…
  </div>
{/if}
