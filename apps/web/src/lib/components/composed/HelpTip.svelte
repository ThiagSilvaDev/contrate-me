<script lang="ts">
  import { CircleQuestionMark } from '@lucide/svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import * as Popover from '$lib/components/ui/popover/index.js';
  import { cn } from '$lib/utils.js';

  /** What a number means. It opens on a tap or a click, because touch screens have no hover. */
  interface Props {
    /** What is explained, for screen readers: "Entenda: Respostas". */
    label: string;
    text: string;
  }

  let { label, text }: Props = $props();
</script>

<Popover.Root>
  <Popover.Trigger
    class={cn(
      buttonVariants({ variant: 'ghost', size: 'icon-xs' }),
      'text-muted-foreground font-normal pointer-coarse:-my-2 pointer-coarse:size-10'
    )}
    aria-label={`Entenda: ${label}`}
  >
    <CircleQuestionMark class="size-3.5" aria-hidden="true" />
  </Popover.Trigger>
  <Popover.Content class="w-64 text-[13px] leading-relaxed font-normal" collisionPadding={12}>
    {text}
  </Popover.Content>
</Popover.Root>
