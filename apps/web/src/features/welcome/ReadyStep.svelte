<script lang="ts">
  import { Check } from '@lucide/svelte';
  import type { FullProfile } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { filledBasics } from '$lib/readiness.js';
  import { profileCounts, type NextStep } from './welcome-text.js';

  interface Props {
    profile: FullProfile;
    next: NextStep;
    /** Whether the AI can improve a text now. */
    canUseAi: boolean;
    onOpen: (path: string) => void;
    onBack: () => void;
  }

  let { profile, next, canUseAi, onOpen, onBack }: Props = $props();

  const saved = $derived([...filledBasics(profile), ...profileCounts(profile)]);
</script>

<section aria-labelledby="welcome-saved" class="panel p-5">
  <h2 id="welcome-saved" class="section-title">O que já está no seu Perfil mestre</h2>
  <ul class="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
    {#each saved as item (item)}
      <li class="flex items-center gap-2.5">
        <Check class="text-success size-4 shrink-0" aria-hidden="true" />
        {item}
      </li>
    {/each}
  </ul>
  {#if profile.experiences.length && canUseAi}
    <p class="text-muted-foreground border-border mt-4 border-t pt-4 text-sm text-pretty">
      Quer textos mais fortes? Ao editar uma experiência no perfil, use “Melhorar com IA”.
    </p>
  {/if}
</section>

<div class="flex flex-wrap items-center gap-2">
  <Button size="lg" class="h-10 px-5" onclick={() => onOpen(next.path)}>{next.action}</Button>
  <Button variant="outline" size="lg" class="h-10 px-4" onclick={() => onOpen('/')}>
    Ir para o Início
  </Button>
</div>
<Button variant="ghost" class="-ml-2.5" onclick={onBack}>Voltar</Button>
