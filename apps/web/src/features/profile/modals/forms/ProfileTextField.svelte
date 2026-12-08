<script lang="ts">
  import type { LucideIcon } from '@lucide/svelte';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';

  interface Props {
    id: string;
    label: string;
    icon: LucideIcon;
    value: string;
    placeholder?: string;
    disabled?: boolean;
    maxlength?: number;
  }

  let {
    id,
    label,
    icon: Icon,
    value = $bindable(),
    placeholder,
    disabled,
    maxlength
  }: Props = $props();
</script>

<div class="min-w-0 space-y-1">
  <Label for={id} class="text-muted-foreground gap-1.5 text-xs">
    <Icon class="size-3.5" aria-hidden="true" />
    {label}
  </Label>
  <Input {id} bind:value {placeholder} {disabled} {maxlength} class="h-9 rounded-xl" />
</div>
