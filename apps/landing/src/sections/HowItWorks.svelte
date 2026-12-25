<script lang="ts">
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import CircleX from '@lucide/svelte/icons/circle-x';
  import Download from '@lucide/svelte/icons/download';
  import Eye from '@lucide/svelte/icons/eye';
  import FileText from '@lucide/svelte/icons/file-text';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import type { Snippet } from 'svelte';
  import { mainJob, person, provenAt, roles } from '../content/example.js';
  import { markTerms } from '../content/marks.js';

  const imported = [
    ['Experiências', roles.length],
    ['Habilidades', person.tools.split(',').length],
    ['Formação', 1],
    ['Idiomas', person.languages.split(',').length]
  ];
  const requirements = mainJob.requirements.map((requirement) => ({
    name: requirement.name,
    company: provenAt(requirement)
  }));
  const proven = requirements.filter(({ company }) => company).length;
  // As in the app, when the job requires all of them (docs/DOMAIN.md §4.2).
  const score = Math.round((100 * proven) / requirements.length);
  /** The summary, with what the person asked to cut. */
  const summary = markTerms(mainJob.summary, ['conferência de', 'relatórios no']);
</script>

<!-- From the second step on, the screens join into one conversation on wide pages. -->
{#snippet step(title: string, text: string, screen: Snippet, place: string)}
  <li
    class="grid gap-x-16 gap-y-7 max-lg:not-first:mt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"
  >
    <div class="max-w-[29rem] lg:pt-10">
      <h3
        class="font-display text-2xl leading-tight font-bold tracking-[-0.02em] sm:text-[1.75rem]"
      >
        {title}
      </h3>
      <p class="text-soft mt-4 text-[1.0625rem] leading-relaxed">{text}</p>
    </div>
    <div
      class={[
        'border-line bg-canvas overflow-hidden text-[0.9375rem] leading-normal max-lg:rounded-2xl max-lg:border',
        place
      ]}
    >
      {@render screen()}
    </div>
  </li>
{/snippet}

{#snippet sent(text: string)}
  <p class="bg-brand ml-auto w-fit max-w-[25rem] rounded-2xl rounded-br-md px-4 py-2.5 text-white">
    {text}
  </p>
{/snippet}

{#snippet importScreen()}
  <div class="p-4 sm:p-8">
    <div class="border-line rounded-xl border bg-white">
      <div class="border-line flex items-center gap-3 border-b px-4 py-4 sm:px-5">
        <span class="bg-mint text-field grid size-11 shrink-0 place-items-center rounded-lg">
          <FileText class="size-5" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <p class="truncate font-semibold">curriculo-ana-souza.pdf</p>
          <p class="text-soft text-sm">O arquivo não sai do seu dispositivo</p>
        </div>
      </div>
      <dl class="grid grid-cols-2 text-sm sm:flex">
        {#each imported as [name, count] (name)}
          <div
            class="border-line px-4 py-4 max-sm:even:border-l max-sm:nth-[n+3]:border-t sm:flex-auto sm:not-first:border-l xl:px-5"
          >
            <dt class="text-soft">{name}</dt>
            <dd class="font-display mt-1 text-2xl font-bold">{count}</dd>
          </div>
        {/each}
      </dl>
    </div>
  </div>
{/snippet}

{#snippet jobScreen()}
  <div
    class="border-line flex items-center justify-between gap-4 border-b bg-white px-5 py-4 sm:px-8"
  >
    <p class="font-semibold">{mainJob.title}</p>
    <p class="text-soft flex items-center gap-1.5 text-sm font-medium">
      <Eye class="size-4" aria-hidden="true" />
      Em revisão
    </p>
  </div>
  <div class="space-y-5 p-4 sm:p-8">
    {@render sent(
      'Assistente financeiro. Rotina de contas a pagar e conferência de notas fiscais. Excel e SAP são obrigatórios.'
    )}
    <p>Li a vaga de {mainJob.title} e comparei com o seu perfil.</p>
    <div class="border-line rounded-xl border bg-white">
      <div class="border-line flex items-center gap-4 border-b px-4 py-3 sm:px-5">
        <p class="font-display text-3xl font-bold tracking-tight">{score}%</p>
        <div>
          <p class="font-semibold">de aderência</p>
          <p class="text-soft text-sm">
            {proven} comprovados,
            <span class="whitespace-nowrap">{requirements.length - proven} sem evidência</span>
          </p>
        </div>
      </div>
      <ul class="space-y-3 px-4 py-4 sm:px-5">
        {#each requirements as { name, company } (name)}
          <li class="flex gap-2.5">
            {#if company}
              <CircleCheck class="text-brand mt-0.5 size-5 shrink-0" aria-hidden="true" />
            {:else}
              <CircleX class="text-refused mt-0.5 size-5 shrink-0" aria-hidden="true" />
            {/if}
            <p class="flex flex-1 justify-between gap-x-4 max-sm:flex-col">
              <span class="font-medium">{name}</span>
              <span class={company ? 'text-soft' : 'text-refused'}>
                {company ? `Comprovado na ${company}` : 'Sem evidência no perfil'}
              </span>
            </p>
          </li>
        {/each}
      </ul>
    </div>
  </div>
{/snippet}

{#snippet questionScreen()}
  <div class="space-y-5 p-4 sm:p-8">
    <p>Antes do rascunho, uma pergunta que pode fortalecer o currículo.</p>
    <div class="border-line rounded-xl border bg-white px-4 py-4 sm:px-5">
      <p class="font-medium">Você já usou SAP? Em qual experiência?</p>
      <p class="text-soft mt-0.5 text-sm">A vaga pede SAP e o perfil não mostra onde você usou.</p>
      <p class="border-edge text-soft mt-3 rounded-lg border px-3 py-2.5">
        Sua resposta (opcional)
      </p>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p class="text-soft min-w-40 flex-1 text-sm">
          Responda só o que for verdade. O que ficar em branco é ignorado.
        </p>
        <span class="border-line bg-canvas rounded-lg border px-3.5 py-2 text-sm font-semibold">
          Seguir sem responder
        </span>
      </div>
    </div>
  </div>
{/snippet}

{#snippet reviewScreen()}
  <div class="space-y-5 p-4 sm:p-8">
    <p>Pronto: escrevi o primeiro rascunho, com 5 ajustes em relação ao seu perfil.</p>
    {@render sent('Deixe o resumo mais direto.')}
    <div class="border-line rounded-xl border bg-white">
      <div class="px-4 py-4 sm:px-5">
        <div class="flex items-center justify-between gap-3">
          <p class="text-soft text-sm font-medium">Resumo</p>
          <span class="text-soft flex items-center gap-1.5 text-sm font-medium">
            <Undo2 class="size-4" aria-hidden="true" />
            Desfazer
          </span>
        </div>
        <p class="mt-2 leading-relaxed">
          {#each summary as part, index (index)}{#if part.marked}<del
                class="text-soft decoration-refused/70">{part.text}</del
              >{:else}{part.text}{/if}{/each}
        </p>
      </div>
      <div class="border-line flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
        <p class="min-w-32 flex-1 font-semibold">
          Currículo gerado <span class="text-soft font-normal">1 página</span>
        </p>
        <div class="flex gap-2">
          {#each ['Word', 'PDF'] as format (format)}
            <span
              class="border-line flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold"
            >
              <Download class="size-4" aria-hidden="true" />
              {format}
            </span>
          {/each}
        </div>
      </div>
    </div>
  </div>
{/snippet}

<section id="como-funciona" class="scroll-mt-4 bg-white py-16 sm:py-28 lg:py-32">
  <div class="container-page">
    <div class="max-w-[44rem]">
      <h2 class="section-title">Uma conversa para cada vaga</h2>
      <p class="lead text-soft mt-5">
        A IA lê, pergunta e escreve. Você decide o que entra no currículo.
      </p>
    </div>
    <ol class="mt-12 sm:mt-16">
      {@render step(
        'Traga o currículo que você já tem',
        'Escolha um PDF ou um Word, ou cole o texto. Ele vira o seu perfil, com experiências, habilidades e formação. Você confere tudo antes de salvar e só faz isso uma vez.',
        importScreen,
        'lg:mb-8 lg:rounded-2xl lg:border'
      )}
      {@render step(
        'Cole o texto da vaga',
        'O Vitfolio separa o que a vaga pede e mostra o que o seu perfil comprova e o que falta. Você sabe onde está forte antes de escrever qualquer linha.',
        jobScreen,
        'lg:rounded-t-2xl lg:border lg:border-b-0'
      )}
      {@render step(
        'Responda só o que for verdade',
        'Se a vaga pede algo que não aparece no seu perfil, o app pergunta. Já fez? Conte onde. Não fez? Siga sem responder, e isso fica fora do currículo.',
        questionScreen,
        'lg:border-x lg:pt-0'
      )}
      {@render step(
        'Peça ajustes e baixe',
        'Diga o que mudar, compare com o texto anterior e desfaça o que não gostar. O arquivo sai em Word e PDF, em uma coluna só e sem tabelas, o que facilita a leitura por pessoas e por sistemas de seleção.',
        reviewScreen,
        'lg:rounded-b-2xl lg:border lg:border-t-0'
      )}
    </ol>
  </div>
</section>
