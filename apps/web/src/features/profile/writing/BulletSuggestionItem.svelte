<script lang="ts">
  import { MAX_BULLET_CONTENT_LENGTH } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import type { PendingSuggestion } from './state/bullet-writer.svelte.js';

  interface Props {
    suggestion: PendingSuggestion;
    /** Tells the buttons of one suggestion from the others for screen readers. */
    position: number;
    onUse: () => void;
    onDiscard: () => void;
  }

  let { suggestion, position, onUse, onDiscard }: Props = $props();

  const uid = $props.id();
  let field = $state<HTMLTextAreaElement | null>(null);

  function use() {
    onUse();
    if (suggestion.error) field?.focus();
  }
</script>

<li class="border-border bg-card space-y-3 rounded-xl border p-4 text-sm">
  <div class={['grid gap-3', suggestion.original && 'sm:grid-cols-2']}>
    {#if suggestion.original}
      <div class="min-w-0 space-y-1.5">
        <p class="text-muted-foreground text-xs leading-none font-medium">Como está hoje</p>
        <p class="text-muted-foreground wrap-break-word">{suggestion.original}</p>
      </div>
    {/if}
    <div class="min-w-0 space-y-1.5">
      <Label for={`${uid}-text`} class="text-xs">
        {suggestion.original ? 'Sugestão' : 'Tópico novo'}
      </Label>
      <Textarea
        id={`${uid}-text`}
        bind:ref={field}
        bind:value={suggestion.text}
        rows={2}
        autosize
        maxlength={MAX_BULLET_CONTENT_LENGTH}
        class="min-h-0"
        aria-invalid={suggestion.error ? 'true' : undefined}
        aria-describedby={[suggestion.error && `${uid}-error`, suggestion.reason && `${uid}-reason`]
          .filter(Boolean)
          .join(' ') || undefined}
        oninput={() => (suggestion.error = '')}
      />
      {#if suggestion.error}
        <p id={`${uid}-error`} class="text-danger text-xs" role="alert">{suggestion.error}</p>
      {/if}
    </div>
  </div>
  <div class="flex flex-wrap items-center justify-end gap-2">
    {#if suggestion.reason}
      <p id={`${uid}-reason`} class="text-muted-foreground min-w-48 flex-1 text-xs">
        {suggestion.reason}
      </p>
    {/if}
    <Button size="sm" variant="ghost" onclick={onDiscard}>
      Descartar <span class="sr-only">sugestão {position}</span>
    </Button>
    <Button size="sm" variant="outline" onclick={use}>
      Usar <span class="sr-only">sugestão {position}</span>
    </Button>
  </div>
</li>
