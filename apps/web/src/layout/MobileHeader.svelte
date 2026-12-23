<script lang="ts">
  import { Menu, Moon, Sun } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import { themeStore } from '../lib/theme.svelte.js';

  let { onNavigate }: { onNavigate: (path: string) => Promise<boolean> } = $props();

  const sidebar = Sidebar.useSidebar();

  function toggleTheme() {
    themeStore.setPreference(themeStore.isDark ? 'light' : 'dark');
  }
</script>

<!-- Desktop shows the sidebar itself; below its breakpoint this bar opens it as a sheet. -->
<header
  class="border-sidebar-border bg-sidebar text-sidebar-foreground flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4 md:hidden"
>
  <button
    type="button"
    onclick={() => onNavigate('/')}
    class="font-display text-sidebar-accent-foreground hover:text-sidebar-primary flex min-h-10 items-center gap-2.5 text-[1.0625rem] font-bold tracking-[-0.03em] transition-colors duration-150 ease-out"
  >
    <img
      src="/contrate-me-logo.png"
      alt=""
      class="ring-sidebar-primary/30 size-7 shrink-0 rounded-md ring-1"
    />
    Contrate-me<span class="sr-only">, ir para o Início</span>
  </button>

  <div class="-mr-2 flex items-center">
    <Button
      variant="ghost"
      class="text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground dark:hover:bg-sidebar-accent size-10"
      onclick={toggleTheme}
      aria-label={themeStore.isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
    >
      {#if themeStore.isDark}
        <Sun class="size-4.5" aria-hidden="true" />
      {:else}
        <Moon class="size-4.5" aria-hidden="true" />
      {/if}
    </Button>
    <Button
      variant="ghost"
      class="text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground dark:hover:bg-sidebar-accent size-10"
      onclick={() => sidebar.toggle()}
      aria-label="Abrir o menu"
      aria-expanded={sidebar.openMobile}
    >
      <Menu class="size-5" aria-hidden="true" />
    </Button>
  </div>
</header>
