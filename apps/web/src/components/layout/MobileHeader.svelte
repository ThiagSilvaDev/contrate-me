<script lang="ts">
  import { Moon, Sun } from '@lucide/svelte';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import { themeStore } from '../../lib/theme.svelte.js';

  let { onNavigate }: { onNavigate: (path: string) => Promise<boolean> } = $props();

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
    aria-label="Contrate-me, ir para o Início"
    class="font-display text-sidebar-accent-foreground hover:text-sidebar-primary flex items-center gap-2.5 text-[1.0625rem] font-bold tracking-[-0.03em] transition-colors duration-150 ease-out"
  >
    <img
      src="/contrate-me-logo.png"
      alt=""
      class="ring-sidebar-primary/30 size-7 shrink-0 rounded-md ring-1"
    />
    Contrate-me
  </button>

  <div class="flex items-center gap-1">
    <button
      type="button"
      onclick={toggleTheme}
      aria-label={themeStore.isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
      class="text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex size-8 items-center justify-center rounded-lg transition-colors duration-150 ease-out"
    >
      {#if themeStore.isDark}
        <Sun class="size-4" aria-hidden="true" />
      {:else}
        <Moon class="size-4" aria-hidden="true" />
      {/if}
    </button>
    <Sidebar.Trigger
      class="text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      aria-label="Abrir ou fechar o menu lateral"
    />
  </div>
</header>
