<script lang="ts" generics="T extends { content: string }">
  import { Plus, Trash } from '@lucide/svelte';
  import { MAX_BULLET_CONTENT_LENGTH } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { confirmDialog } from '../../../lib/confirm.svelte.js';
  import BulletWritingHelper from '../writing/BulletWritingHelper.svelte';
  import type { WritingContext } from '../writing/state/bullet-writer.svelte.js';

  interface Props {
    bullets: T[];
    onAdd?: () => void;
    label?: string;
    addLabel?: string;
    contentPlaceholder?: string;
    minBullets?: number;
    spacingClass?: string;
    readonly?: boolean;
    /** The record these bullets describe; with it, the AI can help to write them. */
    writing?: WritingContext;
  }

  let {
    bullets = $bindable<T[]>(),
    onAdd,
    label,
    addLabel = 'Adicionar tópico',
    contentPlaceholder = '',
    minBullets = 0,
    spacingClass = 'mt-4 space-y-2',
    readonly = false,
    writing
  }: Props = $props();

  async function removeBullet(bullet: T) {
    const confirmed = await confirmDialog.ask({
      title: 'Remover tópico',
      message: 'Tem certeza que deseja remover este tópico?',
      confirmLabel: 'Remover'
    });
    if (!confirmed) return;
    bullets = bullets.filter((item) => item !== bullet);
  }

  const isBlank = ({ content }: T) => !content.trim();

  /** Fills a blank row, such as the one a new record starts with, before adding another. */
  function addText(text: string) {
    if (!bullets.some(isBlank)) onAdd?.();
    const blank = bullets.find(isBlank);
    if (blank) blank.content = text;
  }
</script>

<div class={spacingClass}>
  {#if label || writing}
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-muted-foreground text-xs font-semibold">{label}</span>
      {#if writing && !readonly}
        <BulletWritingHelper context={writing} {bullets} onAdd={addText} />
      {/if}
    </div>
  {/if}

  {#each bullets as bullet (bullet)}
    <div class="flex items-start gap-2">
      <span aria-hidden="true" class="bg-muted-foreground mt-3.5 h-1.5 w-1.5 shrink-0 rounded-full"
      ></span>
      <div class="flex-1">
        <Textarea
          rows={2}
          maxlength={MAX_BULLET_CONTENT_LENGTH}
          bind:value={bullet.content}
          autosize
          disabled={readonly}
          placeholder={contentPlaceholder || undefined}
          class="min-h-0 py-1.5 disabled:cursor-default"
        />
      </div>
      {#if !readonly && bullets.length > minBullets}
        <Button
          variant="ghost"
          size="icon-sm"
          onclick={() => removeBullet(bullet)}
          aria-label="Remover tópico"
          class="text-muted-foreground hover:bg-danger/15 hover:text-danger shrink-0"
        >
          <Trash class="size-4" />
        </Button>
      {/if}
    </div>
  {/each}

  {#if !readonly && onAdd}
    <div class="flex items-center gap-2">
      <span aria-hidden="true" class="w-1.5 shrink-0"></span>
      <Button
        variant="outline"
        size="sm"
        onclick={onAdd}
        class="border-border bg-muted/40 text-muted-foreground hover:border-primary/50 hover:bg-primary/5 hover:text-primary flex-1 rounded-xl border-dashed text-xs font-medium"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        {addLabel}
      </Button>
      {#if bullets.length > minBullets}
        <span aria-hidden="true" class="w-8 shrink-0"></span>
      {/if}
    </div>
  {/if}
</div>
