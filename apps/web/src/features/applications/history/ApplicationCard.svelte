<script lang="ts">
  import { nextActions, type ApplicationSource, type ApplicationSummary } from '@vitfolio/shared';
  import { formatShortDate } from '$lib/format.js';
  import ApplicationStatusMenu from '../ApplicationStatusMenu.svelte';
  import MatchMeter from '../MatchMeter.svelte';
  import { sourceLabel } from '../presentation.js';
  import { trackingDetail } from '../tracking/next-actions.js';
  import type { TrackingController } from '../tracking/tracking.svelte.js';
  import ApplicationActions from './ApplicationActions.svelte';
  import { formatRelativeTime } from './application-status.js';

  interface Props {
    variant: 'preparation' | 'sent';
    item: ApplicationSummary;
    tracking: TrackingController;
    onOpen: (id: string) => void;
    onSource: (id: string, source: ApplicationSource | null) => Promise<void>;
    onDelete: (item: ApplicationSummary) => void;
  }

  let { variant, item, tracking, onOpen, onSource, onDelete }: Props = $props();

  const date = $derived(variant === 'sent' ? item.tracking.submittedAt : item.updatedAt);
  const detail = $derived(trackingDetail(item, new Date()));
  /** With a button of its own, the row of actions goes below; the menu alone fits at the top. */
  const hasAction = $derived(
    variant === 'preparation' || nextActions([item], new Date()).length > 0
  );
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
          Não enviada
        {/if}
      </p>
    </div>
    {#if !hasAction}
      <ApplicationActions {item} {tracking} {onOpen} {onDelete} class="-mt-2 -mr-2" />
    {/if}
  </div>
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <div>
      <ApplicationStatusMenu
        {item}
        onTrack={(status) => tracking.choose(item, status)}
        onSource={(source) => onSource(item.id, source)}
      />
      {#if detail}
        <p class="text-muted-foreground text-xs">{detail}</p>
      {/if}
    </div>
    <MatchMeter score={item.matchScore} />
  </div>
  {#if hasAction}
    <ApplicationActions {item} {tracking} {onOpen} {onDelete} />
  {/if}
</li>
