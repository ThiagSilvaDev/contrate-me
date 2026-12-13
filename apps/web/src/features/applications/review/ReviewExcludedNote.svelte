<script lang="ts">
  import { EyeOff } from '@lucide/svelte';

  interface Props {
    bulletCount: number;
  }

  let { bulletCount }: Props = $props();
</script>

<p class="text-muted-foreground mt-1 flex items-center gap-1.5 text-[11px]">
  <EyeOff class="size-3" aria-hidden="true" />
  Não aparece no currículo desta vaga. Ative a chave para incluir com {bulletCount}
  {bulletCount === 1 ? 'bullet' : 'bullets'}.
</p>
