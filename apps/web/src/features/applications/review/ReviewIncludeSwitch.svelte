<script lang="ts">
  import { Switch } from '$lib/components/ui/switch/index.js';

  interface Props {
    id: string;
    included: boolean;
    /** Record name used in the accessible label, e.g. "Backend Dev" or "Projeto Pulse". */
    name: string;
  }

  let { id, included = $bindable(), name }: Props = $props();
</script>

<label
  for={id}
  class={[
    'flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold',
    included ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
  ]}
>
  <Switch {id} size="sm" bind:checked={included} aria-label={`Incluir ${name} no currículo`} />
  {included ? 'No currículo' : 'Fora do currículo'}
</label>
