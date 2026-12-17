<script lang="ts">
  import { untrack } from 'svelte';
  import type { FullProfile, TailoringPlan } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { planItemGroups, type PlanItemGroup } from './plan-items.js';

  /** Shows and hides résumé items by hand; everything picked becomes one version. */
  interface Props {
    open: boolean;
    plan: TailoringPlan;
    profile: FullProfile;
    busy: boolean;
    onSave: (visibility: { itemId: string; included: boolean }[]) => void;
  }

  let { open = $bindable(), plan, profile, busy, onSave }: Props = $props();

  const uid = $props.id();
  let groups = $state<PlanItemGroup[]>([]);
  let picked = $state<Record<string, boolean>>({});

  // Every opening starts from the current résumé.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      groups = planItemGroups(plan, profile);
      picked = Object.fromEntries(
        groups.flatMap(({ items }) => items.map(({ id, included }) => [id, included]))
      );
    });
  });

  const changes = $derived(
    groups
      .flatMap(({ items }) => items)
      .filter(({ id, included }) => picked[id] !== included)
      .map(({ id }) => ({ itemId: id, included: Boolean(picked[id]) }))
  );
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-2xl"
  >
    <Dialog.Header class="pr-8">
      <Dialog.Title>O que aparece no currículo</Dialog.Title>
      <Dialog.Description>
        Desmarque para ocultar só neste currículo. O Perfil mestre não muda.
      </Dialog.Description>
    </Dialog.Header>
    <div class="min-h-0 space-y-5 overflow-y-auto p-0.5">
      {#each groups as group, index (group.title)}
        <section aria-labelledby={`${uid}-${index}`}>
          <h3 id={`${uid}-${index}`} class="text-foreground mb-1 text-sm font-semibold">
            {group.title}
          </h3>
          <ul>
            {#each group.items as item (item.id)}
              <li class={item.nested ? 'pl-6' : undefined}>
                <label
                  class="hover:bg-muted/60 flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-sm"
                >
                  <Checkbox
                    class="mt-0.5"
                    bind:checked={
                      () => Boolean(picked[item.id]), (checked) => (picked[item.id] = checked)
                    }
                  />
                  <span
                    class={[
                      'line-clamp-2 min-w-0',
                      picked[item.id] ? 'text-foreground' : 'text-muted-foreground',
                      !item.nested && 'font-medium'
                    ]}
                  >
                    {item.label}
                  </span>
                </label>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Cancelar</Button>
      <Button
        disabled={busy || !changes.length}
        onclick={() => {
          open = false;
          onSave(changes);
        }}
      >
        Salvar seleção
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
