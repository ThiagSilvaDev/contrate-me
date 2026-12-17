<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import { appState } from '$lib/app-state.svelte.js';

  let { onclick }: { onclick: () => void } = $props();

  const profileName = $derived(appState.profile?.basics.fullName.trim() || 'Perfil local');
  const profileInitials = $derived.by(() => {
    const raw = appState.profile?.basics.fullName.trim();
    if (!raw) return 'PL';
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  });
  const profileIncomplete = $derived(
    appState.profileLoaded && appState.profileReadiness.percent < 100
  );
  const profileSubtitle = $derived(
    appState.profile?.basics.headline.trim() || appState.profile?.basics.email.trim() || ''
  );
</script>

<Sidebar.Footer class="border-sidebar-border/90 border-t p-2.5">
  <button
    type="button"
    {onclick}
    class="hover:bg-sidebar-accent/80 group/profile flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150 ease-out"
  >
    <span
      class="bg-sidebar-primary/18 text-sidebar-primary ring-sidebar-primary/35 flex size-8 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-semibold ring-1"
      aria-hidden="true"
    >
      {profileInitials}
    </span>
    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="text-sidebar-accent-foreground truncate text-sm leading-tight font-semibold">
        {profileName}
      </span>
      {#if profileIncomplete}
        <span
          class="text-sidebar-foreground/70 flex items-center gap-2 text-[0.8125rem] leading-tight"
        >
          <Progress
            value={appState.profileReadiness.percent}
            class="bg-sidebar-foreground/15 h-1.5 flex-1 [&>[data-slot=progress-indicator]]:bg-amber-400"
            aria-label="Currículo base completo"
          />
          <span class="font-medium text-amber-300 tabular-nums"
            >{appState.profileReadiness.percent}%</span
          >
        </span>
      {:else if profileSubtitle}
        <span class="text-sidebar-foreground/65 truncate text-[0.8125rem] leading-snug">
          {profileSubtitle}
        </span>
      {/if}
    </span>
    <ChevronRight
      class="text-sidebar-foreground/55 group-hover/profile:text-sidebar-accent-foreground size-4 shrink-0 transition-[transform,color] duration-150 ease-out group-hover/profile:translate-x-0.5"
      aria-hidden="true"
    />
  </button>
</Sidebar.Footer>
