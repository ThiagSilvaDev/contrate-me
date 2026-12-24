<script lang="ts">
  import { CircleAlert } from '@lucide/svelte';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import FieldNotes from './FieldNotes.svelte';
  import { fieldId } from './review-sections.js';

  interface Props {
    /** Key of the field in the list of errors. */
    errorKey: string;
    label: string;
    value: string;
    error?: string;
    /** What the person should check, such as a value that is not in the CV as it is. */
    warning?: string;
    required?: boolean;
    placeholder?: string;
    multiline?: boolean;
    disabled?: boolean;
    /** The person changed the value. */
    onEdit: () => void;
  }

  let {
    errorKey,
    label,
    value = $bindable(),
    error,
    warning,
    required = false,
    placeholder,
    multiline = false,
    disabled = false,
    onEdit
  }: Props = $props();

  const id = $derived(fieldId(errorKey));
  const described = $derived(error || warning ? `${id}-notes` : undefined);
</script>

<div class="min-w-0 space-y-1">
  <Label for={id} class="text-muted-foreground gap-1 text-xs">
    {label}
    {#if required}<span class="font-normal">(obrigatório)</span>{/if}
    {#if error}<CircleAlert class="text-danger size-3.5" aria-hidden="true" />{/if}
  </Label>
  {#if multiline}
    <Textarea
      {id}
      bind:value
      autosize
      rows={3}
      {placeholder}
      {disabled}
      oninput={onEdit}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={described}
    />
  {:else}
    <Input
      {id}
      bind:value
      {placeholder}
      {disabled}
      oninput={onEdit}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={described}
      class="h-9 rounded-xl"
    />
  {/if}
  <FieldNotes id={`${id}-notes`} {error} {warning} />
</div>
