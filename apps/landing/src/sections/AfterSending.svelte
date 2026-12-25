<script lang="ts">
  import Eye from '@lucide/svelte/icons/eye';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Send from '@lucide/svelte/icons/send';

  const actions = [
    {
      icon: MessageCircle,
      job: 'Assistente administrativo',
      state: 'Envio registrado há 15 dias, sem resposta',
      action: 'Fazer follow-up'
    },
    {
      icon: Send,
      job: 'Assistente financeiro',
      state: 'Pronta e parada há 4 dias, sem envio registrado',
      action: 'Marcar como enviada'
    },
    {
      icon: Eye,
      job: 'Assistente de atendimento',
      state: 'Rascunho parado há 2 dias',
      action: 'Revisar currículo'
    }
  ];
</script>

<section class="bg-night py-16 text-white sm:py-28 lg:py-32">
  <div
    class="container-page grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center"
  >
    <div class="max-w-[30rem]">
      <h2 class="section-title">Depois de enviar, saiba qual é o próximo passo</h2>
      <p class="lead text-night-soft mt-5">
        Registre envios, respostas e entrevistas. O Vitfolio mostra qual candidatura precisa de você
        agora e o que mais falta no seu perfil nas vagas que você analisou.
      </p>
    </div>
    <div class="space-y-4 text-[0.9375rem] leading-normal">
      <div class="bg-night-card border-night-line rounded-xl border">
        <p class="border-night-line border-b px-5 py-3.5 font-semibold">Próximas ações</p>
        <ul class="divide-night-line divide-y">
          {#each actions as { icon: Icon, job, state, action } (job)}
            <li class="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
              <span
                class="bg-night-line grid size-10 shrink-0 place-items-center rounded-lg max-sm:hidden"
              >
                <Icon class="size-[1.125rem]" aria-hidden="true" />
              </span>
              <div class="min-w-0 flex-1 basis-56">
                <p class="font-medium">{job}</p>
                <p class="text-night-soft text-sm">{state}</p>
              </div>
              <span class="border-night-line rounded-lg border px-3 py-1.5 text-sm font-semibold">
                {action}
              </span>
            </li>
          {/each}
        </ul>
      </div>
      <div class="bg-night-card border-night-line rounded-xl border px-5 py-4">
        <p class="font-semibold">Requisitos que mais faltam</p>
        <p class="text-night-soft mt-1 text-sm">SAP aparece em 3 de 5 vagas</p>
        <div class="bg-night-line mt-3 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
          <span class="bg-bright w-3/5 rounded-full"></span>
        </div>
      </div>
    </div>
  </div>
</section>
