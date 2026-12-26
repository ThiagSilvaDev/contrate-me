<script lang="ts">
  import { Info } from '@lucide/svelte';
  import * as Alert from '$lib/components/ui/alert/index.js';
  import type { ImportReview } from '../state/import-review.js';

  let { review }: { review: ImportReview } = $props();
</script>

{#if review.leftOut.length || review.unusedLinks.length}
  <Alert.Root>
    <Info aria-hidden="true" />
    <Alert.Title>Vale conferir</Alert.Title>
    <Alert.Description class="space-y-1">
      {#if review.leftOut.length}
        <p class="wrap-anywhere">
          A IA respondeu com itens que não estão no seu currículo, e nós os deixamos de fora:
          {review.leftOut.join(', ')}.
        </p>
      {/if}
      {#if review.unusedLinks.length}
        <p>Estes links do currículo não entraram em nenhum item:</p>
        <ul class="list-disc pl-4">
          {#each review.unusedLinks as link (link)}
            <li class="wrap-anywhere">{link}</li>
          {/each}
        </ul>
      {/if}
    </Alert.Description>
  </Alert.Root>
{/if}
