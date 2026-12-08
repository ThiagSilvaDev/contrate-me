<script lang="ts">
  import type { FullProfile } from '@contrate-me/shared';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import { PROFILE_SECTIONS, type ProfileSectionId } from './state/sections.js';

  interface Props {
    profile: FullProfile;
    activeSection: ProfileSectionId;
    onSelectSection: (id: ProfileSectionId) => void;
  }

  let { profile, activeSection, onSelectSection }: Props = $props();
  let tablist = $state<HTMLElement | null>(null);

  // Keep the active tab visible when the list scrolls horizontally on narrow screens.
  $effect(() => {
    tablist
      ?.querySelector<HTMLElement>(`#${activeSection}-tab`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
</script>

<nav
  aria-label="Seções do perfil"
  class="bg-background/90 supports-backdrop-filter:bg-background/75 sticky top-0 z-10 mb-6 backdrop-blur"
>
  <Tabs.Root
    value={activeSection}
    onValueChange={(value) => onSelectSection(value as ProfileSectionId)}
  >
    <Tabs.List
      bind:ref={tablist}
      variant="line"
      aria-label="Seções do perfil"
      class="border-border h-auto w-full [scrollbar-width:none] justify-start gap-1 overflow-x-auto border-b p-0 group-data-horizontal/tabs:h-auto [&::-webkit-scrollbar]:hidden"
    >
      {#each PROFILE_SECTIONS as section (section.id)}
        {@const Icon = section.icon}
        {@const count = section.getCount ? section.getCount(profile) : null}
        <Tabs.Trigger
          value={section.id}
          id={`${section.id}-tab`}
          aria-controls={section.id}
          class="group/trigger text-muted-foreground hover:text-foreground data-active:text-foreground after:bg-primary h-auto flex-none gap-1.5 rounded-t-md rounded-b-none px-3 pt-2.5 pb-3 after:rounded-full group-data-horizontal/tabs:after:inset-x-2 group-data-horizontal/tabs:after:-bottom-px"
        >
          <Icon
            class="text-muted-foreground group-data-[state=active]/trigger:text-primary size-4 shrink-0"
            aria-hidden="true"
          />
          {section.label}
          {#if count !== null}
            <span
              class={[
                'min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold tabular-nums',
                'group-data-[state=active]/trigger:bg-primary/15 group-data-[state=active]/trigger:text-primary',
                count === 0
                  ? 'text-muted-foreground/70 bg-transparent'
                  : 'bg-muted text-muted-foreground'
              ]}
            >
              {count}
              <span class="sr-only">{count === 1 ? 'item' : 'itens'}</span>
            </span>
          {/if}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
  </Tabs.Root>
</nav>
