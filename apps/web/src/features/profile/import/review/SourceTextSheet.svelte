<script lang="ts">
  import { FileText } from '@lucide/svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import * as Sheet from '$lib/components/ui/sheet/index.js';

  let { text }: { text: string } = $props();
</script>

<Sheet.Root>
  <Sheet.Trigger type="button" class={buttonVariants({ variant: 'outline', size: 'sm' })}>
    <FileText class="size-3.5" aria-hidden="true" />
    Ver texto do currículo
  </Sheet.Trigger>
  <Sheet.Content class="data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
    <Sheet.Header>
      <Sheet.Title>Texto do currículo</Sheet.Title>
      <Sheet.Description>
        É o que lemos do seu currículo. Ele não fica guardado depois da importação.
      </Sheet.Description>
    </Sheet.Header>
    <!-- Focusable, so the keyboard can scroll it. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      role="region"
      aria-label="Texto do currículo"
      tabindex="0"
      class="min-h-0 flex-1 overflow-y-auto px-4 pb-6 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap"
    >
      {text}
    </div>
  </Sheet.Content>
</Sheet.Root>
