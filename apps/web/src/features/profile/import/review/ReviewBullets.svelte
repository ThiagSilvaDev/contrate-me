<script lang="ts">
  import { Plus, X } from '@lucide/svelte';
  import { tick } from 'svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import type { ReviewBullet, ReviewErrors } from '../state/import-review.js';
  import FieldNotes from './FieldNotes.svelte';
  import { bulletWarning, fieldId } from './review-sections.js';

  interface Props {
    itemKey: string;
    bullets: ReviewBullet[];
    errors: ReviewErrors;
    onClearError: (key: string) => void;
  }

  let { itemKey, bullets = $bindable(), errors, onClearError }: Props = $props();

  const bulletKey = (index: number) => `${itemKey}.bullets.${index}`;
  const focusBullet = async (index: number) => {
    await tick();
    document.getElementById(fieldId(bulletKey(index)))?.focus();
  };

  function remove(index: number) {
    // The positions change, so the messages would point to other bullets.
    bullets.forEach((_, position) => onClearError(bulletKey(position)));
    bullets = bullets.filter((_, position) => position !== index);
    if (bullets.length) void focusBullet(Math.min(index, bullets.length - 1));
    else document.getElementById(`${fieldId(itemKey)}-add`)?.focus();
  }

  function add() {
    bullets = [...bullets, { content: '', unverified: [], elsewhere: [] }];
    void focusBullet(bullets.length - 1);
  }
</script>

<div role="group" aria-labelledby={`${fieldId(itemKey)}-bullets`} class="space-y-2">
  <p id={`${fieldId(itemKey)}-bullets`} class="text-muted-foreground text-xs font-medium">
    O que você fez
  </p>
  {#if bullets.length}
    <ul class="space-y-2">
      {#each bullets as bullet, index (bullet)}
        {@const key = bulletKey(index)}
        {@const warning = bulletWarning(bullet)}
        <li class="flex items-start gap-2">
          <div class="min-w-0 flex-1 space-y-1">
            <Textarea
              id={fieldId(key)}
              rows={1}
              autosize
              bind:value={bullet.content}
              oninput={() => {
                bullet.unverified = [];
                bullet.elsewhere = [];
                onClearError(key);
              }}
              aria-label={`Tópico ${index + 1}`}
              aria-invalid={errors[key] ? 'true' : undefined}
              aria-describedby={errors[key] || warning ? `${fieldId(key)}-notes` : undefined}
              class="min-h-0 py-1.5"
            />
            <FieldNotes id={`${fieldId(key)}-notes`} error={errors[key]} {warning} />
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onclick={() => remove(index)}
            aria-label={`Remover tópico ${index + 1}`}
            class="text-muted-foreground hover:text-danger mt-0.5 shrink-0"
          >
            <X class="size-4" aria-hidden="true" />
          </Button>
        </li>
      {/each}
    </ul>
  {/if}
  <Button
    id={`${fieldId(itemKey)}-add`}
    variant="ghost"
    size="sm"
    onclick={add}
    class="text-muted-foreground"
  >
    <Plus class="size-3.5" aria-hidden="true" />
    Adicionar tópico
  </Button>
</div>
