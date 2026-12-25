<script lang="ts">
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import CircleX from '@lucide/svelte/icons/circle-x';
  import X from '@lucide/svelte/icons/x';
  import { itemTexts, mainJob } from '../content/example.js';
  import Marked from '../parts/Marked.svelte';

  const accepted = itemTexts(mainJob, 'escritorio');
  const refused = itemTexts(mainJob, 'relatorio');
  /** What both texts of the accepted change say. */
  const shared = ['40 lojas', 'contas a pagar', 'atendimento a fornecedores'];
</script>

{#snippet connector(refused: boolean)}
  <div
    class={[
      'flex items-center max-lg:h-12 max-lg:flex-col max-lg:justify-self-start max-lg:pl-1 lg:mt-9 lg:h-6',
      refused ? 'text-refused' : 'text-brand'
    ]}
    aria-hidden="true"
  >
    <span
      class={[
        'border-current max-lg:flex-1 max-lg:border-l-2 lg:flex-1 lg:border-t-2',
        refused && 'border-dashed'
      ]}
    ></span>
    {#if refused}
      <X class="size-6 lg:-ml-1" strokeWidth={2.5} />
    {:else}
      <ArrowDown class="-mt-2.5 size-5 lg:hidden" strokeWidth={2.5} />
      <ArrowRight class="-ml-3 size-5 max-lg:hidden" strokeWidth={2.5} />
    {/if}
  </div>
{/snippet}

<section class="bg-canvas pt-14 pb-16 sm:pt-24 sm:pb-28 lg:pt-28 lg:pb-32">
  <div class="container-page">
    <div class="max-w-[44rem]">
      <h2 class="section-title">Cada mudança mostra de onde veio</h2>
      <p class="lead text-soft mt-5">
        Toda frase reescrita aponta para um item do seu perfil. Se ela traz um número ou uma
        ferramenta que não está lá, o Vitfolio recusa a frase e deixa o texto como estava.
      </p>
    </div>

    <div class="border-line divide-line mt-12 divide-y rounded-2xl border bg-white sm:mt-16">
      <div
        class="grid gap-x-8 gap-y-3 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] lg:p-12"
      >
        <div>
          <p class="text-soft text-sm font-medium">No seu perfil</p>
          <p class="font-resume mt-3 text-xl leading-[1.35] sm:text-2xl sm:leading-[1.35]">
            <Marked text={accepted.own} terms={shared} />
          </p>
        </div>
        {@render connector(false)}
        <div>
          <p class="text-soft text-sm font-medium">No currículo para {mainJob.title}</p>
          <p class="font-resume mt-3 text-xl leading-[1.35] sm:text-2xl sm:leading-[1.35]">
            <Marked text={accepted.written} terms={shared} />
          </p>
          <p class="text-brand mt-5 flex gap-2 text-[0.9375rem] font-medium">
            <CircleCheck class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            Aceita. Tudo o que a frase diz está no perfil.
          </p>
        </div>
      </div>

      <div
        class="grid gap-x-8 gap-y-3 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] lg:p-12"
      >
        <div>
          <p class="text-soft text-sm font-medium">No seu perfil</p>
          <p class="font-resume mt-3 text-xl leading-[1.35] sm:text-2xl sm:leading-[1.35]">
            {refused.own}
          </p>
        </div>
        {@render connector(true)}
        <div>
          <p class="text-soft text-sm font-medium">O que a IA propôs</p>
          <p class="font-resume mt-3 text-xl leading-[1.35] sm:text-2xl sm:leading-[1.35]">
            {refused.own.slice(0, -1)}<del class="text-refused decoration-2"
              >, reduzindo o tempo de análise em 35%</del
            >.
          </p>
          <p class="text-refused mt-5 flex gap-2 text-[0.9375rem] font-medium">
            <CircleX class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            Recusada. Número sem fonte no perfil: 35%.
          </p>
        </div>
      </div>
    </div>
  </div>
</section>
