<script lang="ts" module>
  /** A shortcut under a sidebar entry: a list of applications or a profile section. */
  export interface SidebarSubItem {
    key: string;
    label: string;
    count: number | null;
    active: boolean;
    path: string;
  }
</script>

<script lang="ts">
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';

  interface Props {
    label: string;
    items: SidebarSubItem[];
    onSelect: (path: string) => void;
  }

  let { label, items, onSelect }: Props = $props();
</script>

<Sidebar.MenuSub
  aria-label={label}
  class="border-sidebar-border/90 mt-0.5 mr-0 ml-[1.125rem] gap-0.5 border-l py-0.5 pr-0 pl-2.5"
>
  {#each items as sub (sub.key)}
    <Sidebar.MenuSubItem>
      <Sidebar.MenuSubButton
        isActive={sub.active}
        class="text-sidebar-foreground/70 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground h-7.5 w-full rounded-md px-2.5 text-[0.8125rem] transition-[background-color,color] duration-150 ease-out data-active:font-medium"
      >
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            aria-current={sub.active ? 'page' : undefined}
            onclick={() => onSelect(sub.path)}
          >
            <span class="min-w-0 flex-1 truncate text-left">{sub.label}</span>
            {#if sub.count !== null}
              <span
                class="ms-auto shrink-0 text-[0.8125rem] font-medium tabular-nums {sub.active
                  ? 'text-sidebar-primary'
                  : sub.count === 0
                    ? 'text-sidebar-foreground/35'
                    : 'text-sidebar-foreground/70'}"
              >
                {sub.count}
              </span>
            {/if}
          </button>
        {/snippet}
      </Sidebar.MenuSubButton>
    </Sidebar.MenuSubItem>
  {/each}
</Sidebar.MenuSub>
