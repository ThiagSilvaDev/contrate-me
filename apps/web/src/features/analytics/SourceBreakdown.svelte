<script lang="ts">
  import type { SourceResults } from '@vitfolio/shared';
  import HelpTip from '$lib/components/composed/HelpTip.svelte';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import { formatNumber } from '$lib/format.js';
  import { sourceLabel } from '../applications/presentation.js';
  import { METRIC_HELP, percentText } from './metrics-presentation.js';

  let { rows }: { rows: SourceResults[] } = $props();

  const hasUnknown = $derived(rows.some(({ source }) => source === null));
</script>

<Card.Root class="min-w-0">
  <Card.Header>
    <div class="flex items-center gap-1">
      <h3 class="section-title">Resultado por origem</h3>
      <HelpTip label="Resultado por origem" text={METRIC_HELP.sources} />
    </div>
    <p class="text-muted-foreground text-xs">
      Onde você encontrou as vagas e o que veio de cada uma
    </p>
  </Card.Header>
  <Card.Content>
    {#if rows.length === 0}
      <p class="text-muted-foreground text-sm">Nenhum envio registrado neste período.</p>
    {:else}
      <Table.Root>
        <Table.Caption class="sr-only">Enviadas, respostas e entrevistas por origem</Table.Caption>
        <Table.Header>
          <Table.Row class="hover:bg-transparent">
            <Table.Head class="pl-0 max-sm:text-xs">Origem</Table.Head>
            <Table.Head class="text-right max-sm:px-1 max-sm:text-xs">Enviadas</Table.Head>
            <Table.Head class="text-right max-sm:px-1 max-sm:text-xs">Respostas</Table.Head>
            <Table.Head class="pr-0 text-right max-sm:pl-1 max-sm:text-xs">Entrevistas</Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each rows as row (row.source)}
            <Table.Row class="hover:bg-transparent">
              <Table.Cell class="pl-0 font-medium whitespace-normal">
                {sourceLabel(row.source)}
              </Table.Cell>
              <Table.Cell class="text-right tabular-nums max-sm:px-1"
                >{formatNumber(row.sent)}</Table.Cell
              >
              {#each [row.replies, row.interviews] as rate, index (index)}
                <Table.Cell
                  class={[
                    'text-right tabular-nums max-sm:pl-1',
                    index === 1 ? 'pr-0' : 'max-sm:pr-1'
                  ]}
                >
                  {formatNumber(rate.count)}
                  {#if percentText(rate)}
                    <span class="text-muted-foreground text-xs">({percentText(rate)})</span>
                  {/if}
                </Table.Cell>
              {/each}
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
      {#if hasUnknown}
        <p class="text-muted-foreground mt-3 text-xs">
          Dica: informe a origem no menu de status da candidatura para comparar os canais.
        </p>
      {/if}
    {/if}
  </Card.Content>
</Card.Root>
