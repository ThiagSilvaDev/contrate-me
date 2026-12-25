<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import type { CvImport } from '../state/cv-import.svelte.js';
  import ReviewField from './ReviewField.svelte';
  import { BASIC_LABELS } from './review-sections.js';

  let { flow }: { flow: CvImport } = $props();

  const review = $derived(flow.review);
  const clearError = (key: string) => flow.clearError(key);
</script>

{#if review?.basics.length}
  <section aria-labelledby="cv-import-section-basics" class="space-y-3">
    <h3 id="cv-import-section-basics" class="section-title">Seus dados</h3>
    <div class="panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
      {#each review.basics as basic (basic.key)}
        <div class={basic.field === 'summary' ? 'min-w-0 space-y-2 sm:col-span-2' : 'space-y-2'}>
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
      Para deixar um dado de fora, apague o campo. O que já está no perfil só muda se você marcar.
    </p>
  </section>
{/if}
