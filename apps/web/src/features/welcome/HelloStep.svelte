<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js';

  let { onNext }: { onNext: () => void } = $props();

  const HOW_IT_WORKS = [
    'Você conta sua experiência uma vez, no Perfil mestre: a base de onde saem todos os seus currículos.',
    'Achou uma vaga? Cole o texto dela, e a IA adapta o currículo só com o que você contou.',
    'Você revisa, ajusta e baixa em Word ou PDF.'
  ];
</script>

<ol class="panel divide-border divide-y px-5">
  {#each HOW_IT_WORKS as line, index (line)}
    <li class="flex gap-4 py-4">
      <span
        class="font-display text-muted-foreground w-3 shrink-0 text-sm font-bold tabular-nums"
        aria-hidden="true">{index + 1}</span
      >
      <p class="text-foreground text-sm leading-relaxed text-pretty">{line}</p>
    </li>
  {/each}
</ol>
<p class="text-muted-foreground text-sm leading-relaxed text-pretty">
  Quem envia o currículo para a empresa é sempre você. E dá para mudar tudo depois.
</p>
<Button size="lg" class="h-10 px-5" onclick={onNext}>Começar</Button>
