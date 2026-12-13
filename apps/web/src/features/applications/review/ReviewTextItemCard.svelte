<script lang="ts">
  import type { FileText } from '@lucide/svelte';
  import { lintResumeText, resolveProposalText, type SummaryProposal } from '@contrate-me/shared';
  import EditableDiffField from './EditableDiffField.svelte';
  import ProposalVersionToggle from './ProposalVersionToggle.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import WritingLintHints from './WritingLintHints.svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';

  /** A required text item (summary or headline) reviewed against its AI proposal. */
  interface Props {
    item: SummaryProposal;
    /** DOM id of the section; the plan item id is the highlight target. */
    id: string;
    itemId: string;
    /** Which writing lint rules apply to the resolved text. */
    lintKind: 'headline' | 'summary';
    title: string;
    icon: typeof FileText;
    /** Accessible name of the version toggle. */
    versionLabel: string;
    /** Accessible name of the final-text field. */
    fieldLabel: string;
    maxlength: number;
    rows?: number;
  }

  let {
    item = $bindable(),
    id,
    itemId,
    lintKind,
    title,
    icon,
    versionLabel,
    fieldLabel,
    maxlength,
    rows = 2
  }: Props = $props();

  const warnings = $derived(
    item.included ? lintResumeText(resolveProposalText(item), { itemId, kind: lintKind }) : []
  );
</script>

<ReviewSection {id} {title} {icon} highlightIds={[itemId]}>
  {#snippet badge()}
    <Badge variant="outline" class="text-muted-foreground font-medium">Obrigatório</Badge>
  {/snippet}
  {#snippet actions()}
    <ProposalVersionToggle
      original={item.original}
      proposed={item.proposed}
      bind:decision={item.decision}
      bind:finalText={item.finalText}
      ariaLabel={versionLabel}
      variant="surface"
    />
  {/snippet}

  <div class="space-y-1.5">
    <EditableDiffField
      original={item.original}
      proposed={item.proposed}
      bind:decision={item.decision}
      bind:finalText={item.finalText}
      reason={item.reason}
      {rows}
      {maxlength}
      ariaLabel={fieldLabel}
    />
    <WritingLintHints {warnings} />
  </div>
</ReviewSection>
