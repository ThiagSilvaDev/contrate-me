<script lang="ts">
  import type {
    ApplicationSource,
    ApplicationSummary,
    ApplicationTrackingStatus
  } from '@vitfolio/shared';
  import { formatShortDate } from '$lib/format.js';
  import ApplicationStatusMenu from '../ApplicationStatusMenu.svelte';
  import MatchMeter from '../MatchMeter.svelte';
  import { sourceLabel } from '../presentation.js';
  import ApplicationActions from './ApplicationActions.svelte';
  import { formatRelativeTime } from './application-status.js';

  interface Props {
    variant: 'preparation' | 'sent';
    item: ApplicationSummary;
    onOpen: (id: string) => void;
    onTrack: (id: string, status: ApplicationTrackingStatus) => Promise<void>;
    onSource: (id: string, source: ApplicationSource | null) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
  }

  let { variant, item, onOpen, onTrack, onSource, onDelete }: Props = $props();

  const date = $derived(variant === 'sent' ? item.tracking.submittedAt : item.updatedAt);
</script>

<!-- An application on a phone, where the table's columns do not fit. -->
<li class="space-y-3 p-4">
  <div class="flex items-start gap-2">
    <div class="min-w-0 flex-1">
      <button
        type="button"
        onclick={() => onOpen(item.id)}
        class="text-foreground hover:text-primary min-h-6 w-full text-left text-[0.9375rem] leading-snug font-semibold wrap-break-word"
      >
        {item.jobTitle}
      </button>
      <p class="text-muted-foreground mt-0.5 text-xs wrap-break-word">
        {#if item.companyName}{item.companyName} ·{/if}
        {#if item.source}{sourceLabel(item.source)} ·{/if}
        {#if date}
          {variant === 'sent' ? 'Enviada' : 'Atualizada'}
          <time datetime={date} title={formatShortDate(date)}>{formatRelativeTime(date)}</time>
        {:else}
          Data não registrada
        {/if}
      </p>
    </div>
    {#if variant === 'sent'}
      <ApplicationActions {variant} {item} {onOpen} {onTrack} {onDelete} class="-mt-2 -mr-2" />
    {/if}
  </div>
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <ApplicationStatusMenu
      {item}
      onTrack={(status) => onTrack(item.id, status)}
      onSource={(source) => onSource(item.id, source)}
    />
    <MatchMeter score={item.matchScore} />
  </div>
  {#if variant === 'preparation'}
    <ApplicationActions {variant} {item} {onOpen} {onTrack} {onDelete} />
  {/if}
</li>
