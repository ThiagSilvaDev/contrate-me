<script lang="ts">
  import { LoaderCircle } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';

  interface Props {
    /** The page's chunk, or who is signed in, could not be fetched. */
    failed: boolean;
  }

  let { failed }: Props = $props();
</script>

{#if failed}
  <!-- Trying again reloads the app: after an update, the files this version asks for are gone. -->
  <div class="mx-auto max-w-xl p-6">
    <ErrorAlert
      title="Não foi possível carregar esta página."
      message="Confira a conexão com o servidor e tente de novo."
      onRetry={() => window.location.reload()}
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
