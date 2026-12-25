<script lang="ts">
  import { Check } from '@lucide/svelte';
  import type { ApplicationAnalytics } from '@vitfolio/shared';
  import HelpTip from '$lib/components/composed/HelpTip.svelte';
  import { Badge } from '$lib/components/ui/badge/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { formatNumber } from '$lib/format.js';
  import { router } from '$lib/router.svelte.js';
  import { profileMentions } from '../profile/state/mentions.js';
  import { profilePath } from '../profile/state/section-slugs.js';
  import { METRIC_HELP } from './metrics-presentation.js';

  interface Props {
    /** Gaps in the order the API ranks them. */
    gaps: ApplicationAnalytics['requirements'];
    assessed: number;
  }

  let { gaps, assessed }: Props = $props();

  let showOneOff = $state(false);
  const hasOneOff = $derived(gaps.some((row) => row.gaps === 1));
  const rows = $derived(gaps.filter((row) => showOneOff || row.gaps > 1));

  function detail(row: Props['gaps'][number]): string {
    const total = `Aparece em ${formatNumber(row.gaps)} de ${formatNumber(assessed)} ${assessed === 1 ? 'vaga' : 'vagas'}`;
    // The badge already says it when every job asks for it as a must-have.
    const required =
      row.required > 0 && row.required < row.gaps
        ? `obrigatório em ${formatNumber(row.required)}`
        : '';
    const partial = row.partial === row.gaps ? 'seu perfil comprova em parte' : '';
    return [total, required, partial].filter(Boolean).join(' · ');
  }
</script>

<Card.Root class="min-w-0">
  <Card.Header>
    <div class="flex items-center gap-1">
      <h3 class="section-title">Requisitos que mais faltam</h3>
      <HelpTip label="Requisitos que mais faltam" text={METRIC_HELP.gaps} />
    </div>
    <p class="text-muted-foreground text-xs">
      Tem experiência com algum deles? Conte no perfil e ela passa a valer nas próximas vagas.
    </p>
  </Card.Header>
  <Card.Content>
    {#if hasOneOff}
      <label class="text-muted-foreground mb-2 flex w-fit items-center gap-2 text-sm">
        <Checkbox bind:checked={showOneOff} />
        Incluir requisitos de uma única vaga
      </label>
    {/if}
    {#if assessed === 0}
      <p class="text-muted-foreground py-2 text-sm">
        Os requisitos aparecem aqui depois do primeiro diagnóstico de vaga.
      </p>
    {:else if rows.length === 0}
      <p class="text-muted-foreground py-2 text-sm">
        {gaps.length
          ? 'Nenhum requisito em falta se repetiu até agora.'
          : 'Nenhum requisito em falta. Seu perfil comprova o que as vagas pedem.'}
      </p>
    {:else}
      <ul class="divide-border max-h-96 divide-y overflow-y-auto pr-1">
        {#each rows as row (row.label)}
          <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div class="min-w-0 flex-1 basis-48">
              <p class="text-sm font-medium wrap-break-word">
                {row.label}
                <Badge variant={row.required ? 'secondary' : 'outline'} class="ml-1">
                  {row.required ? 'Obrigatório' : 'Desejável'}
                </Badge>
              </p>
              <p class="text-muted-foreground mt-0.5 text-xs">{detail(row)}</p>
            </div>
            {#if !row.partial && profileMentions(appState.profile, row.label)}
              <!-- Added since those jobs were compared, which are not compared again. -->
              <p class="text-success flex items-center gap-1.5 text-[13px] font-medium">
                <Check class="size-4" aria-hidden="true" />
                Já está no seu perfil
              </p>
            {:else}
              <Button
                variant="outline"
                size="sm"
                onclick={() => router.navigate(profilePath('section-experiences', row.label))}
              >
                Adicionar ao perfil
                <span class="sr-only">: {row.label}</span>
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </Card.Content>
</Card.Root>
