<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { FullProfile } from '@vitfolio/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { evaluateProfileReadiness, missingForApplications } from '$lib/readiness.js';
  import { router } from '$lib/router.svelte.js';
  import { profileMentions } from './state/mentions.js';

  interface Props {
    profile: FullProfile | null;
    /** The job requirement to add; without one, the goal is the first application. */
    requirement?: string;
    /** Something was saved since the page opened. */
    saved: boolean;
  }

  let { profile, requirement, saved }: Props = $props();

  const readiness = $derived(evaluateProfileReadiness(profile));
  const requirementText = $derived.by(() => {
    if (!profileMentions(profile, requirement ?? '')) {
      return 'Se você já trabalhou com isso, conte em uma experiência ou em um projeto: o que você fez e com que resultado.';
    }
    return saved
      ? 'Já está no seu perfil. As próximas vagas vão contar com isso.'
      : 'Seu perfil já cita isso. Mostre como você usou em uma experiência ou em um projeto: o que você fez e com que resultado.';
  });
</script>

{#snippet goal(label: string, title: string, text: string, action?: Snippet)}
  <aside
    class="border-primary/25 bg-primary/5 mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border p-4 text-sm"
    aria-label={label}
  >
    <div class="min-w-0 flex-1 basis-64">
      <p class="text-muted-foreground text-xs font-medium">{label}</p>
      <p class="text-foreground mt-0.5 font-semibold wrap-break-word">{title}</p>
      <p class="text-muted-foreground mt-1 text-pretty" role="status">{text}</p>
    </div>
    {@render action?.()}
  </aside>
{/snippet}

{#snippet backToResults()}
  <Button variant="outline" size="sm" onclick={() => void router.navigate('/analytics')}>
    Voltar ao Desempenho
  </Button>
{/snippet}

{#snippet pasteJob()}
  <Button variant="outline" size="sm" onclick={() => void router.navigate('/applications/new')}>
    Colar uma vaga
  </Button>
{/snippet}

{#if requirement}
  {@render goal('Requisito que as vagas pedem', requirement, requirementText, backToResults)}
{:else if readiness.isReadyForApplications}
  {@render goal(
    'Próximo passo',
    'Seu perfil já dá um currículo',
    'Quanto mais você contar aqui, mais a IA tem para usar em cada vaga.',
    pasteJob
  )}
{:else}
  {@render goal(
    'Para criar uma candidatura',
    missingForApplications(readiness),
    'Com isso a IA já consegue comparar uma vaga com a sua experiência.'
  )}
{/if}
