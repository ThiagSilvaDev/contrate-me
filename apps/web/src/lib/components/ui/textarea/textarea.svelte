<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import { autosize as autosizeAction } from '$lib/autosize.js';
  import { cn, type WithElementRef, type WithoutChildren } from '$lib/utils.js';

  type Props = WithoutChildren<WithElementRef<HTMLTextareaAttributes>> & {
    autosize?: boolean;
  };

  let {
    ref = $bindable(null),
    value = $bindable(),
    autosize = false,
    class: className,
    'data-slot': dataSlot = 'textarea',
    ...restProps
  }: Props = $props();

  function maybeAutosize(node: HTMLTextAreaElement, params: { enabled: boolean; value: unknown }) {
    let instance = params.enabled ? autosizeAction(node, String(params.value ?? '')) : null;
    return {
      update(next: { enabled: boolean; value: unknown }) {
        if (next.enabled && !instance) {
          instance = autosizeAction(node, String(next.value ?? ''));
        } else if (!next.enabled && instance) {
          instance.destroy();
          instance = null;
        } else if (next.enabled && instance) {
          instance.update(String(next.value ?? ''));
        }
      },
      destroy() {
        instance?.destroy();
      }
    };
  }
</script>

<textarea
  bind:this={ref}
  data-slot={dataSlot}
  use:maybeAutosize={{ enabled: autosize, value }}
  class={cn(
    'border-input bg-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40 flex min-h-16 w-full rounded-xl border px-3 py-2 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
    autosize && 'resize-none overflow-hidden',
    className
  )}
  bind:value
  {...restProps}
></textarea>
