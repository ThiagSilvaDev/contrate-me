<script lang="ts">
  import { Toaster as Sonner, type ToasterProps as SonnerProps } from 'svelte-sonner';
  import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
  import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
  import OctagonXIcon from '@lucide/svelte/icons/octagon-x';
  import InfoIcon from '@lucide/svelte/icons/info';
  import TriangleExclamationPointIcon from '@lucide/svelte/icons/triangle-exclamation-point';
  import { themeStore } from '$lib/theme.svelte.js';

  let { ...restProps }: SonnerProps = $props();
</script>

<Sonner
  theme={themeStore.resolved}
  class="toaster group"
  style="font-family: inherit; --normal-bg: var(--color-popover); --normal-text: var(--color-popover-foreground); --normal-border: var(--color-border);"
  toastOptions={{
    classes: {
      toast: 'cn-toast'
    }
  }}
  {...restProps}
>
  {#snippet loadingIcon()}
    <LoaderCircleIcon class="size-4 animate-spin" />
  {/snippet}
  {#snippet successIcon()}
    <CircleCheckIcon class="size-4" />
  {/snippet}
  {#snippet errorIcon()}
    <OctagonXIcon class="size-4" />
  {/snippet}
  {#snippet infoIcon()}
    <InfoIcon class="size-4" />
  {/snippet}
  {#snippet warningIcon()}
    <TriangleExclamationPointIcon class="size-4" />
  {/snippet}
</Sonner>
