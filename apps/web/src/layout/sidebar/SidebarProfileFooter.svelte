<script lang="ts">
  import { ChevronsUpDown, LogOut, Settings } from '@lucide/svelte';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import { appState } from '$lib/app-state.svelte.js';

  let { onNavigate }: { onNavigate: (path: string) => void } = $props();

  const profileName = $derived(appState.profile?.basics.fullName.trim() || 'Perfil local');
  const profileEmail = $derived(appState.profile?.basics.email.trim() || '');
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
  const profileSubtitle = $derived(appState.profile?.basics.headline.trim() || profileEmail || '');
  const missingApiKey = $derived(appState.apiKeyConfigured === false);

  /**
   * Intentional no-op placeholder for the "Sair" (Log out) menu item.
   * Do NOT remove this handler or its button: it will be wired to real
   * authentication / session logout when multi-user auth is added later.
   */
  function handleLogout() {
    // Intentionally empty until authentication is implemented.
  }
</script>

<Sidebar.Footer class="border-sidebar-border/90 border-t p-2.5">
  <DropdownMenu.Root>
    <DropdownMenu.Trigger
      aria-label={`Menu da conta: ${profileName}`}
      class="hover:bg-sidebar-accent/80 data-open:bg-sidebar-accent group/profile flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150 ease-out"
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
      <ChevronsUpDown
        class="text-sidebar-foreground/55 group-hover/profile:text-sidebar-accent-foreground size-4 shrink-0 transition-colors duration-150 ease-out"
        aria-hidden="true"
      />
    </DropdownMenu.Trigger>

    <DropdownMenu.Content
      side="top"
      align="start"
      sideOffset={8}
      class="border-border bg-popover text-popover-foreground min-w-56 rounded-xl border p-1.5 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.22)] ring-0 dark:shadow-[0_12px_36px_-10px_rgba(0,0,0,0.65)]"
    >
      <div class="px-2.5 py-2">
        <p class="text-popover-foreground truncate text-sm leading-tight font-medium">
          {profileName}
        </p>
        {#if profileEmail || profileSubtitle}
          <p class="text-muted-foreground mt-0.5 truncate text-xs">
            {profileEmail || profileSubtitle}
          </p>
        {/if}
      </div>

      <DropdownMenu.Separator class="my-1" />

      <DropdownMenu.Item
        class="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm"
        onSelect={() => onNavigate('/settings')}
      >
        <Settings class="text-muted-foreground size-4" aria-hidden="true" />
        <span class="flex-1">Configurações</span>
        {#if missingApiKey}
          <span
            class="bg-warning size-1.5 shrink-0 rounded-full"
            title="Chave de API pendente"
            aria-hidden="true"
          ></span>
        {/if}
      </DropdownMenu.Item>

      <DropdownMenu.Separator class="my-1" />

      <!--
        DO NOT REMOVE: Intentional placeholder logout action.
        It currently performs no action and will be connected to real
        authentication/logout logic in a future release.
      -->
      <DropdownMenu.Item
        class="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm"
        onSelect={handleLogout}
      >
        <LogOut class="text-muted-foreground size-4" aria-hidden="true" />
        <span>Sair</span>
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</Sidebar.Footer>
