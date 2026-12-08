<script lang="ts">
  import { ExternalLink as ExternalLinkIcon } from '@lucide/svelte';
  import { cn } from '$lib/utils.js';
  import { displayUrl, externalHref } from './profile-display.js';

  interface Props {
    url: string;
    label?: string;
    icon?: typeof ExternalLinkIcon;
    class?: string;
  }

  let { url, label, icon: Icon = ExternalLinkIcon, class: className }: Props = $props();
  const href = $derived(externalHref(url));
</script>

{#if href}
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class={cn(
      'text-muted-foreground hover:text-primary inline-flex max-w-full min-w-0 items-center gap-1 text-xs underline-offset-2 transition hover:underline',
      className
    )}
  >
    <Icon class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="truncate">{label ?? displayUrl(url)}</span>
    <span class="sr-only">(abre em nova aba)</span>
  </a>
{:else if url.trim()}
  <span
    class={cn('text-muted-foreground inline-flex min-w-0 items-center gap-1 text-xs', className)}
  >
    <Icon class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="truncate">{url}</span>
  </span>
{/if}
