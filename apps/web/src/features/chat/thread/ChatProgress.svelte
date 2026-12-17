<script lang="ts">
  import { Bell, Check } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { PIPELINE_STEPS } from '../state/chat-model.js';
  import { formatSeconds } from '../state/stage-timing.js';
  import { askToNotify, canAskToNotify } from '../state/turn-alerts.js';

  interface Props {
    /** What the AI is doing now. */
    text: string;
    /** Position in the way to a draft; null for a turn with a single step. */
    step: number | null;
    /** When the current stage began (epoch ms). */
    startedAt: number;
    /** Seconds this stage took last time, when known. */
    expected: number | null;
  }

  let { text, step, startedAt, expected }: Props = $props();

  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  let offerNotice = $state(canAskToNotify());
  let noticeOn = $state(false);

  async function turnNoticeOn() {
    noticeOn = await askToNotify();
    offerNotice = false;
  }

  const elapsed = $derived(Math.max(0, Math.floor((now - startedAt) / 1000)));
  /** Short waits need no clock. */
  const timing = $derived(
    elapsed < 4
      ? ''
      : expected && elapsed <= expected
        ? `${formatSeconds(elapsed)} de cerca de ${formatSeconds(expected)}`
        : formatSeconds(elapsed)
  );
</script>

<div class="mt-8 text-sm" data-chat-progress>
  <!-- Announced once per stage; the clock below would repeat it every second. -->
  <p class="sr-only" role="status">
    {step === null ? text : `Etapa ${step + 1} de ${PIPELINE_STEPS.length}: ${text}`}
  </p>
  {#if step === null}
    <p class="flex flex-wrap items-baseline gap-x-3" aria-hidden="true">
      <span class="text-shimmer text-[15px] leading-7">{text}</span>
      <span class="text-muted-foreground text-xs tabular-nums">{timing}</span>
    </p>
  {:else}
    <div aria-hidden="true">
      <p class="text-muted-foreground mb-3 text-xs tabular-nums">
        Etapa {step + 1} de {PIPELINE_STEPS.length}
      </p>
      <ol class="space-y-2.5">
        {#each PIPELINE_STEPS as label, index (label)}
          <li class="flex items-baseline gap-2.5">
            <span class="flex size-4 shrink-0 translate-y-0.5 items-center justify-center">
              {#if index < step}
                <Check class="text-success size-4" />
              {:else}
                <span
                  class={[
                    'size-2 rounded-full',
                    index === step ? 'bg-primary' : 'border-muted-foreground/50 border'
                  ]}
                ></span>
              {/if}
            </span>
            {#if index === step}
              <span class="text-foreground font-medium">{label}</span>
              <span class="text-shimmer">{text}</span>
              <span class="text-muted-foreground text-xs tabular-nums">{timing}</span>
            {:else}
              <span class={index < step ? 'text-foreground' : 'text-muted-foreground'}>{label}</span
              >
            {/if}
          </li>
        {/each}
      </ol>
    </div>
  {/if}
  <!-- Only for waits long enough to leave; the turn goes on without the page. -->
  {#if noticeOn}
    <p class="text-muted-foreground mt-3 text-xs" role="status">
      Combinado: eu aviso quando terminar.
    </p>
  {:else if offerNotice && elapsed >= 4}
    <Button
      variant="ghost"
      size="sm"
      class="text-muted-foreground mt-2 -ml-2 px-2 text-xs"
      onclick={() => void turnNoticeOn()}
    >
      <Bell class="size-3.5" aria-hidden="true" />
      Avisar quando terminar
    </Button>
  {/if}
</div>
