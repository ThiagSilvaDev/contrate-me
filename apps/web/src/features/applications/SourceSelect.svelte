<script lang="ts">
  import type { ApplicationSource } from '@vitfolio/shared';
  import * as Select from '$lib/components/ui/select/index.js';
  import { cn } from '$lib/utils.js';
  import { NO_SOURCE, SOURCE_OPTIONS, sourceFromValue, sourceLabel } from './presentation.js';

  /** Where the user found the job. Always optional, and only a label: nothing is fetched. */
  interface Props {
    value: ApplicationSource | null;
    /** While the promise it returns is pending, no other choice can be made. */
    onchange: (source: ApplicationSource | null) => void | Promise<void>;
    disabled?: boolean;
    class?: string;
  }

  let { value, onchange, disabled = false, class: className }: Props = $props();

  let saving = $state(false);

  async function choose(next: string) {
    const save = onchange(sourceFromValue(next));
    if (!save) return;
    saving = true;
    try {
      await save;
    } finally {
      saving = false;
    }
  }
</script>

<!-- The value stays the one that was saved: a choice that failed can be made again. -->
<Select.Root
  type="single"
  bind:value={() => value ?? NO_SOURCE, (next) => void choose(next)}
  disabled={disabled || saving}
>
  <Select.Trigger
    size="sm"
    class={cn('text-muted-foreground max-w-full text-xs font-normal', className)}
  >
    <span class="truncate">
      {#if value}
        Origem: {sourceLabel(value)}
      {:else}
        Onde encontrou a vaga? <span class="max-sm:sr-only">(opcional)</span>
      {/if}
    </span>
  </Select.Trigger>
  <Select.Content align="start" collisionPadding={8}>
    {#each SOURCE_OPTIONS as option (option.value)}
      <Select.Item value={option.value} label={option.label} />
    {/each}
  </Select.Content>
</Select.Root>
