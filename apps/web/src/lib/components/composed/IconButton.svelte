<script lang="ts">
  import { mergeProps } from 'bits-ui';
  import type { ComponentProps } from 'svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Tooltip from '$lib/components/ui/tooltip/index.js';

  type Props = Omit<ComponentProps<typeof Button>, 'title'> & {
    /** Tooltip text. It is also the accessible name unless `aria-label` is more specific. */
    label: string;
  };

  let { label, 'aria-label': ariaLabel, children, ...restProps }: Props = $props();
</script>

<Tooltip.Root>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button {...mergeProps(props, restProps)} aria-label={ariaLabel ?? label}>
        {@render children?.()}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>{label}</Tooltip.Content>
</Tooltip.Root>
