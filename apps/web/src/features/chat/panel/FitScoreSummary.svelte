<script lang="ts">
  import { fitMatchScore, type FitAssessment } from '@contrate-me/shared';
  import * as Popover from '$lib/components/ui/popover/index.js';
  import { getMatchPresentation } from '../../applications/presentation.js';

  interface Props {
    fit: FitAssessment;
    titleId?: string;
    /** There are answers the résumé uses but the Master Profile does not have yet. */
    answersOutsideProfile?: boolean;
  }

  let { fit, titleId = 'chat-fit-title', answersOutsideProfile = false }: Props = $props();

  const RING_RADIUS = 25;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  /** Null when the job has nothing to assess: that is not a 0% match. */
  const score = $derived.by(() => {
    const value = fitMatchScore(fit);
    return value === null ? null : Math.min(100, Math.max(0, Math.round(value)));
  });

  const breakdown = $derived.by(() => {
    const count = (status: FitAssessment['requirements'][number]['status']) =>
      fit.requirements.filter((requirement) => requirement.status === status).length;
    const total = fit.requirements.length;
    const partial = count('partial');
    const missing = count('missing');
    return [
      `${count('supported')} de ${total} ${total === 1 ? 'requisito comprovado' : 'requisitos comprovados'}`,
      partial ? `${partial} ${partial === 1 ? 'parcial' : 'parciais'}` : '',
      missing ? `${missing} sem evidência` : ''
    ]
      .filter(Boolean)
      .join(' · ');
  });

  const strategy = $derived(fit.strategySummary.trim());
</script>

<div class="border-border rounded-lg border p-3.5" data-fit-score-summary>
  {#if score === null}
    <h3 id={titleId} class="text-foreground text-sm font-semibold">Sem requisitos para avaliar</h3>
    <p class="text-muted-foreground mt-1 text-[13px] leading-relaxed">
      A vaga não traz requisitos para comparar com o seu perfil. Se faltou um trecho do texto, use
      “Editar vaga”.
    </p>
  {:else}
    <div class="flex items-center gap-3.5">
      <div
        class="relative flex size-[60px] shrink-0 items-center justify-center"
        role="img"
        aria-label={`Aderência de ${score}%`}
      >
        <svg class="size-full -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
          <circle
            cx="30"
            cy="30"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            stroke-width="4"
            class="text-border"
          />
          {#if score > 0}
            <circle
              cx="30"
              cy="30"
              r={RING_RADIUS}
              fill="none"
              stroke="currentColor"
              stroke-width="4"
              stroke-linecap="round"
              stroke-dasharray={RING_CIRCUMFERENCE}
              stroke-dashoffset={RING_CIRCUMFERENCE * (1 - score / 100)}
              class="text-foreground transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
            />
          {/if}
        </svg>
        <span
          class="text-foreground absolute inset-0 flex items-center justify-center text-[15px] leading-none font-semibold tabular-nums"
          aria-hidden="true">{score}%</span
        >
      </div>

      <div class="min-w-0 flex-1">
        <h3 id={titleId} class="text-foreground text-sm font-semibold">
          {getMatchPresentation(score).label}
        </h3>
        <p class="text-muted-foreground mt-0.5 text-[13px] tabular-nums">{breakdown}</p>
        <Popover.Root>
          <Popover.Trigger
            class="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex min-h-6 items-center rounded-sm text-xs underline underline-offset-2 outline-none focus-visible:ring-2"
          >
            Como a aderência é calculada
          </Popover.Trigger>
          <Popover.Content align="start" class="w-72 text-[13px] leading-relaxed">
            Requisitos obrigatórios têm peso 3 e desejáveis, peso 1. Evidência parcial vale metade.
            Só contam evidências do seu Perfil mestre.
          </Popover.Content>
        </Popover.Root>
      </div>
    </div>
  {/if}

  {#if answersOutsideProfile}
    <p class="text-foreground mt-3 text-[13px] leading-relaxed">
      Suas respostas já entram neste currículo. Para contarem na aderência, adicione-as ao Perfil
      mestre e refaça o diagnóstico.
    </p>
  {/if}

  {#if strategy}
    <p class="text-muted-foreground mt-3 text-[13px] leading-relaxed">
      <span class="text-foreground font-medium">Estratégia:</span>
      {strategy}
    </p>
  {/if}
</div>
