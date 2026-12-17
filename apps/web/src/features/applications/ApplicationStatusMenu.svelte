<script lang="ts">
  import {
    Award,
    Ban,
    ChevronDown,
    CircleCheck,
    CircleX,
    Clock,
    Eye,
    MessageCircle,
    Pencil,
    Search,
    Send,
    TriangleAlert,
    Users
  } from '@lucide/svelte';
  import {
    applicationStage,
    type ApplicationStage,
    type ApplicationSummary,
    type ApplicationTrackingStatus
  } from '@contrate-me/shared';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { confirmDialog } from '../../lib/confirm.svelte.js';
  import { statusMenuModel, trackingChangeLoss } from './history/application-status.js';
  import { STAGE_PRESENTATION } from './presentation.js';

  interface Props {
    item: Pick<ApplicationSummary, 'status' | 'tracking' | 'hasPdf' | 'hasDocx'>;
    onTrack: (status: ApplicationTrackingStatus) => Promise<void>;
    /** Without the stage's color, where a list does not need it to be told apart. */
    quiet?: boolean;
    /** The files no longer match the résumé, so it is not ready to send. */
    outdated?: boolean;
    /** Only the icon on narrow screens; the name stays for screen readers. */
    compact?: boolean;
  }

  let { item, onTrack, quiet = false, outdated = false, compact = false }: Props = $props();

  const stageIcons: Record<ApplicationStage, typeof Pencil> = {
    draft: Pencil,
    analyzed: Search,
    reviewing: Eye,
    failed: TriangleAlert,
    ready: CircleCheck,
    submitted: Send,
    responded: MessageCircle,
    interview: Users,
    offer: Award,
    rejected: CircleX,
    no_response: Clock,
    withdrawn: Ban
  };
  let busy = $state(false);

  const stage = $derived(applicationStage(item));
  const presentation = $derived(STAGE_PRESENTATION[stage]);
  const needsFiles = $derived(outdated && stage === 'ready');
  const label = $derived(needsFiles ? 'Arquivos desatualizados' : presentation.label);
  const Icon = $derived(needsFiles ? TriangleAlert : stageIcons[stage]);
  const model = $derived(statusMenuModel(item));
  const labelClass = $derived(
    `inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${needsFiles ? 'text-warning' : quiet ? 'text-muted-foreground' : presentation.tone.text}`
  );

  async function choose(target: ApplicationTrackingStatus) {
    if (busy) return;
    const lost = trackingChangeLoss(item.tracking, target);
    if (lost.length) {
      const destination = target === 'untracked' ? 'ready' : target;
      const confirmed = await confirmDialog.ask({
        title: `Voltar para "${STAGE_PRESENTATION[destination].label}"`,
        message: `Isso remove o registro de: ${lost.join(', ')}. Esta ação não pode ser desfeita.`,
        confirmLabel: 'Continuar',
        variant: 'warning'
      });
      if (!confirmed) return;
    }
    busy = true;
    try {
      await onTrack(target);
    } finally {
      busy = false;
    }
  }
</script>

{#if model.interactive}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger
      class="hover:bg-muted -mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 disabled:opacity-60"
      disabled={busy}
      aria-label={`Status: ${label}. Alterar status`}
    >
      <span class={labelClass}>
        <Icon class="size-4 shrink-0" aria-hidden="true" />
        <span class={compact ? 'sr-only sm:not-sr-only' : undefined}>{label}</span>
      </span>
      <ChevronDown class="text-muted-foreground size-3.5" aria-hidden="true" />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="start" class="w-auto min-w-52">
      {#each model.groups as group, index (group.id)}
        {#if index > 0}
          <DropdownMenu.Separator />
        {/if}
        <DropdownMenu.Group>
          <DropdownMenu.GroupHeading>{group.label}</DropdownMenu.GroupHeading>
          <DropdownMenu.RadioGroup
            value={group.current ?? ''}
            onValueChange={(value) => {
              if (value && value !== group.current) void choose(value as ApplicationTrackingStatus);
            }}
          >
            {#each group.options as option (option.value)}
              <DropdownMenu.RadioItem
                value={option.value}
                disabled={option.disabled}
                title={option.disabledReason}
                closeOnSelect
              >
                {option.label}
              </DropdownMenu.RadioItem>
            {/each}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Group>
      {/each}
      {#if model.canReset}
        <DropdownMenu.Separator />
        <DropdownMenu.Item onSelect={() => void choose('untracked')}>
          Voltar para pronta
        </DropdownMenu.Item>
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{:else}
  <span class={labelClass}>
    <Icon class="size-4 shrink-0" aria-hidden="true" />
    <span class={compact ? 'sr-only sm:not-sr-only' : undefined}>{label}</span>
  </span>
{/if}
