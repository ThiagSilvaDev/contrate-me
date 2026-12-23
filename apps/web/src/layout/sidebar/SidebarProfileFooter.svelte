<script lang="ts">
  import { ChevronsUpDown, LogOut, Settings } from '@lucide/svelte';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import * as Sidebar from '$lib/components/ui/sidebar/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { router } from '$lib/router.svelte.js';
  import { session } from '$lib/session.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  let { onNavigate }: { onNavigate: (path: string) => void } = $props();

  /** The account signed in; the résumé may use another address. */
  const accountEmail = $derived(session.user?.email ?? '');
  const profileName = $derived(
    appState.profile?.basics.fullName.trim() || session.user?.name || accountEmail
  );
  const profileInitials = $derived.by(() => {
    const parts = profileName.split(/\s+/).filter(Boolean);
    if (parts.length < 2) return profileName.slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  });
  const profileIncomplete = $derived(
    appState.profileLoaded && appState.profileReadiness.percent < 100
  );
  const profileSubtitle = $derived(appState.profile?.basics.headline.trim() || accountEmail);
  const missingApiKey = $derived(appState.apiKeyConfigured === false);

  let signingOut = $state(false);

  async function signOut() {
    if (signingOut || !(await router.canLeave())) return;
    signingOut = true;
    try {
      await session.signOut();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível sair. Tente de novo.');
      signingOut = false;
    }
  }
</script>

<Sidebar.Footer class="border-sidebar-border/90 border-t p-2.5">
  <DropdownMenu.Root>
    <DropdownMenu.Trigger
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
          <span class="sr-only">Menu da conta:</span>
          {profileName}
        </span>
        {#if profileIncomplete}
          <span
            class="text-sidebar-foreground/70 flex items-center gap-2 text-[0.8125rem] leading-tight"
          >
            <Progress
              value={appState.profileReadiness.percent}
              class="bg-sidebar-foreground/15 h-1.5 flex-1 [&>[data-slot=progress-indicator]]:bg-amber-400"
              aria-label="Perfil mestre preenchido"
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
        {#if accountEmail !== profileName}
          <p class="text-muted-foreground mt-0.5 truncate text-xs">{accountEmail}</p>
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

      <DropdownMenu.Item
        class="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm"
        disabled={signingOut}
        onSelect={() => void signOut()}
      >
        <LogOut class="text-muted-foreground size-4" aria-hidden="true" />
        <span>Sair</span>
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</Sidebar.Footer>
