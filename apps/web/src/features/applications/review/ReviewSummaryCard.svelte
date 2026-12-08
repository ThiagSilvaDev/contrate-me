<script lang="ts">
  import { FileText } from '@lucide/svelte';
  import { MAX_PROFILE_SUMMARY_LENGTH, type SummaryProposal } from '@contrate-me/shared';
  import EditableDiffField from './EditableDiffField.svelte';
  import ProposalVersionToggle from './ProposalVersionToggle.svelte';
  import ReviewSection from './ReviewSection.svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';

  interface Props {
    summary: SummaryProposal;
  }

  let { summary = $bindable() }: Props = $props();
</script>

<ReviewSection
  id="review-summary"
  title="Resumo Profissional"
  icon={FileText}
  highlightIds={['summary']}
>
  {#snippet badge()}
    <Badge variant="outline" class="text-muted-foreground font-medium">Obrigatório</Badge>
  {/snippet}
  {#snippet actions()}
    <ProposalVersionToggle
      original={summary.original}
      proposed={summary.proposed}
      bind:decision={summary.decision}
      bind:finalText={summary.finalText}
      ariaLabel="Versão do resumo"
      variant="surface"
    />
  {/snippet}

  <div class="space-y-1.5">
    <EditableDiffField
      original={summary.original}
      proposed={summary.proposed}
      bind:decision={summary.decision}
      bind:finalText={summary.finalText}
      reason={summary.reason}
      rows={2}
      maxlength={MAX_PROFILE_SUMMARY_LENGTH}
      ariaLabel="Texto final do resumo profissional"
    />
  </div>
</ReviewSection>
