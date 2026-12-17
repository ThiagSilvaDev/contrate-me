<script lang="ts">
  import { TriangleAlert } from '@lucide/svelte';
  import * as Alert from '$lib/components/ui/alert/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { cn } from '$lib/utils.js';

  interface Props {
    title: string;
    message?: string;
    onRetry?: () => void;
    class?: string;
  }

  let { title, message, onRetry, class: className }: Props = $props();
</script>

<Alert.Root variant="destructive" class={cn('border-danger/25', className)}>
  <TriangleAlert aria-hidden="true" />
  <Alert.Title>{title}</Alert.Title>
  {#if message || onRetry}
    <Alert.Description>
      {#if message}{message}{/if}
      {#if onRetry}
        <div class="mt-2">
          <Button variant="outline" size="sm" onclick={onRetry} class="text-foreground">
            Tentar novamente
          </Button>
        </div>
      {/if}
    </Alert.Description>
  {/if}
</Alert.Root>
