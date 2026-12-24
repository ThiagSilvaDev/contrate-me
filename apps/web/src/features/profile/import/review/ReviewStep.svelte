<script lang="ts">
  import { Info, LoaderCircle } from '@lucide/svelte';
  import ErrorAlert from '$lib/components/composed/ErrorAlert.svelte';
  import * as Alert from '$lib/components/ui/alert/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import type { CvImport } from '../state/cv-import.svelte.js';
  import { REVIEW_SECTIONS } from '../state/import-review.js';
  import ReviewField from './ReviewField.svelte';
  import ReviewItemCard from './ReviewItemCard.svelte';
  import { BASIC_LABELS, SECTION_TEXT } from './review-sections.js';
  import SourceTextSheet from './SourceTextSheet.svelte';

  interface Props {
    flow: CvImport;
    onSave: () => void;
    onStartOver: () => void;
    onCancel: () => void;
    cancelLabel: string;
  }

  let { flow, onSave, onStartOver, onCancel, cancelLabel }: Props = $props();

  const errorCount = $derived(Object.keys(flow.errors).length);
  const clearError = (key: string) => flow.clearError(key);
  const listText = (items: string[]) =>
    items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : (items[0] ?? '');
</script>

{#if flow.review && flow.profile}
  {@const review = flow.review}
  {@const missing = REVIEW_SECTIONS.filter((section) => !review[section].length).filter(
    (section) => section !== 'skillCategories' || !review.knownSkills.length
  )}
  <!-- Not a form: Enter in one of the many fields would save the whole import. -->
  <div class="space-y-8">
    <div class="flex flex-wrap items-center gap-2">
      <SourceTextSheet text={flow.sourceText} />
      <Button variant="ghost" size="sm" onclick={onStartOver} disabled={flow.saving}>
        Usar outro currículo
      </Button>
    </div>

    {#if review.leftOut.length || review.unusedLinks.length}
      <Alert.Root>
        <Info aria-hidden="true" />
        <Alert.Title>Vale conferir</Alert.Title>
        <Alert.Description class="space-y-1">
          {#if review.leftOut.length}
            <p class="wrap-anywhere">
              A IA respondeu com itens que não estão no seu currículo, e nós os deixamos de fora:
              {review.leftOut.join(', ')}.
            </p>
          {/if}
          {#if review.unusedLinks.length}
            <p>Estes links do currículo não entraram em nenhum item:</p>
            <ul class="list-disc pl-4">
              {#each review.unusedLinks as link (link)}
                <li class="wrap-anywhere">{link}</li>
              {/each}
            </ul>
          {/if}
        </Alert.Description>
      </Alert.Root>
    {/if}

    {#if review.basics.length}
      <section aria-labelledby="cv-import-section-basics" class="space-y-3">
        <h3 id="cv-import-section-basics" class="section-title">Seus dados</h3>
        <div class="panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
          {#each review.basics as basic (basic.key)}
            <div
              class={basic.field === 'summary' ? 'min-w-0 space-y-2 sm:col-span-2' : 'space-y-2'}
            >
              <ReviewField
                errorKey={`${basic.key}.value`}
                label={BASIC_LABELS[basic.field]}
                multiline={basic.field === 'summary'}
                bind:value={basic.value}
                error={flow.errors[`${basic.key}.value`]}
                warning={basic.unverified ? 'Não achamos isso assim no currículo. Confira.' : ''}
                onEdit={() => {
                  basic.unverified = false;
                  clearError(`${basic.key}.value`);
                }}
              />
              {#if basic.current}
                <label class="text-muted-foreground flex items-start gap-2 text-xs">
                  <Checkbox bind:checked={basic.included} class="mt-px" />
                  <span class="line-clamp-3 wrap-anywhere">
                    Trocar o que está no perfil: “{basic.current}”
                  </span>
                </label>
              {/if}
            </div>
          {/each}
        </div>
        <p class="text-muted-foreground text-xs">
          Para deixar um dado de fora, apague o campo. O que já está no perfil só muda se você
          marcar.
        </p>
      </section>
    {/if}

    {#each REVIEW_SECTIONS as section (section)}
      {#if review[section].length || (section === 'skillCategories' && review.knownSkills.length)}
        <section aria-labelledby={`cv-import-section-${section}`} class="space-y-3">
          <h3 id={`cv-import-section-${section}`} class="section-title">
            {SECTION_TEXT[section].title}
          </h3>
          {#if section === 'skillCategories' && review.knownSkills.length}
            <p class="text-muted-foreground text-xs wrap-anywhere">
              Já estão no perfil: {listText(review.knownSkills)}.
            </p>
          {/if}
          <ul class="space-y-3">
            {#each review[section] as item, index (item.key)}
              <ReviewItemCard
                {section}
                bind:item={review[section][index]!}
                profile={flow.profile}
                errors={flow.errors}
                onClearError={clearError}
              />
            {/each}
          </ul>
        </section>
      {/if}
    {/each}

    {#if missing.length}
      <p class="text-muted-foreground text-sm">
        Não encontramos {listText(missing.map((section) => SECTION_TEXT[section].inline))}. Se você
        tiver, dá para adicionar depois no perfil.
      </p>
    {/if}

    {#if flow.saveError}
      <ErrorAlert title="Nada foi salvo ainda" message={flow.saveError} />
    {/if}

    <div
      class="bg-background/95 border-border sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 border-t px-1 py-3 backdrop-blur"
    >
      <p class="text-muted-foreground min-w-0 text-xs" role="status">
        {#if errorCount}
          <span class="text-danger font-medium">
            {errorCount === 1 ? 'Falta corrigir 1 campo.' : `Falta corrigir ${errorCount} campos.`}
          </span>
        {/if}
        O que já está no seu perfil não é apagado.
      </p>
      <div class="flex items-center gap-2">
        <Button variant="outline" onclick={onCancel} disabled={flow.saving}>{cancelLabel}</Button>
        <Button onclick={onSave} aria-busy={flow.saving}>
          {#if flow.saving}
            <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Salvando…
          {:else}
            Salvar no perfil
          {/if}
        </Button>
      </div>
    </div>
  </div>
{/if}
