<script lang="ts" generics="T extends object">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { ChevronDown, Pencil } from '@lucide/svelte';
  import { splitCsv } from '../../profile/state/mappers.js';
  import { sameReviewValue } from './review-draft.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Input } from '$lib/components/ui/input/index.js';

  interface Props {
    title: string;
    original: T;
    edits?: Partial<T>;
    fields: readonly {
      key: keyof T;
      label: string;
      max?: number;
      required?: boolean;
      type?: 'checkbox' | 'list';
    }[];
    onchange: (next: Partial<T> | undefined) => void;
  }

  let { title, original, edits, fields, onchange }: Props = $props();

  let listDraft = $state('');

  function update(key: keyof T, value: unknown) {
    const next: Partial<T> = { ...edits };
    if (sameReviewValue(value, original[key])) {
      delete next[key];
    } else {
      // Each field supplies the value type of its key.
      Object.assign(next, { [key]: value });
    }
    onchange(Object.keys(next).length ? next : undefined);
  }
</script>

<Collapsible.Root class="group">
  <Collapsible.Trigger
    class="hover:text-primary flex min-h-9 w-full cursor-pointer items-center gap-2 py-2 text-left text-sm font-medium transition"
  >
    <Pencil class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
    <span class="min-w-0 flex-1 wrap-break-word">{title}</span>
    {#if edits}
      <span class="text-primary shrink-0 text-xs">Editado</span>
    {/if}
    <ChevronDown
      class="text-muted-foreground size-3.5 shrink-0 group-data-[state=open]:rotate-180"
      aria-hidden="true"
    />
  </Collapsible.Trigger>
  <Collapsible.Content>
    <div class="grid gap-3 pt-1 pb-3 pl-5.5 sm:grid-cols-2">
      {#each fields as field (field.key)}
        {@const current = edits?.[field.key] ?? original[field.key]}
        {#if field.type === 'checkbox'}
          <label class="flex items-center gap-2 text-sm">
            <Checkbox
              checked={Boolean(current)}
              onCheckedChange={(checked) => update(field.key, checked)}
            />
            {field.label}
          </label>
        {:else if field.type === 'list'}
          <label class="text-muted-foreground grid gap-1 text-xs font-medium">
            {field.label}
            <Input
              value={sameReviewValue(splitCsv(listDraft), current)
                ? listDraft
                : Array.isArray(current)
                  ? current.join(', ')
                  : ''}
              oninput={(event) => {
                listDraft = event.currentTarget.value;
                update(field.key, splitCsv(listDraft));
              }}
              class="text-foreground h-8"
            />
          </label>
        {:else}
          <label class="text-muted-foreground grid gap-1 text-xs font-medium">
            {field.label}
            <Input
              value={typeof current === 'string' ? current : ''}
              required={field.required}
              maxlength={field.max}
              aria-invalid={field.required && !String(current ?? '').trim() ? true : undefined}
              oninput={(event) => update(field.key, event.currentTarget.value)}
              class="text-foreground h-8"
            />
          </label>
        {/if}
      {/each}
      {#if edits}
        <button
          type="button"
          class="text-primary w-fit text-xs font-semibold hover:underline sm:col-span-2"
          onclick={() => onchange(undefined)}>Restaurar dados do perfil</button
        >
      {/if}
    </div>
  </Collapsible.Content>
</Collapsible.Root>
