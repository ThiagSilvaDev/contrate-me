<script lang="ts">
  import { onMount } from 'svelte';
  import { ArrowRight, CircleCheck } from '@lucide/svelte';
  import type { ApplicationSummary } from '@contrate-me/shared';
  import PageHeader from '../components/layout/PageHeader.svelte';
  import ErrorAlert from '../components/ui/ErrorAlert.svelte';
  import { setPendingChatStart } from '../features/chat/chat-launch.js';
  import { formatRelativeTime } from '../features/applications/history/application-status.js';
  import { monthlyOutcomes, nextActions } from '../features/applications/history/next-actions.js';
  import { api } from '$lib/api/index.js';
  import { appState } from '$lib/app-state.svelte.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { router } from '$lib/router.svelte.js';
  import { toast } from '$lib/toast.svelte.js';

  let loading = $state(true);
  let loadFailed = $state(false);
  let busyIds = $state<string[]>([]);
  let active = false;
  let followUpOpen = $state(false);
  let quickStart = $state('');
  let followUpMessage = $state('');
  let followUpPath = $state('');
  let followUpJobUrl = $state<string | null>(null);

  const queue = $derived(nextActions(appState.applications).filter(({ items }) => items.length));
  const results = $derived(monthlyOutcomes(appState.applications));
  const onboarding = $derived([
    {
      label: 'Preencha seu perfil',
      path: '/profile',
      done: appState.profileReadiness.isReadyForApplications
    },
    {
      label: 'Configure a chave da API',
      path: '/settings',
      done: appState.apiKeyConfigured === true
    },
    { label: 'Crie a primeira candidatura', path: '/applications/new', done: false }
  ]);

  async function load() {
    loading = true;
    loadFailed = false;
    try {
      await appState.loadApplications();
    } catch {
      loadFailed = true;
    } finally {
      loading = false;
    }
  }

  async function runAction(
    item: ApplicationSummary,
    action: ReturnType<typeof nextActions>[number]['action']
  ) {
    const path = `/applications/${encodeURIComponent(item.id)}`;
    if (action === 'review') {
      await router.navigate(path);
      return;
    }
    if (action === 'follow-up') {
      followUpMessage = `Olá! Enviei minha candidatura para a vaga de ${item.jobTitle} e gostaria de saber se há novidades sobre o processo seletivo. Continuo com interesse na oportunidade e fico à disposição para conversar. Obrigado pela atenção!`;
      followUpPath = path;
      followUpJobUrl = item.jobUrl && /^https?:\/\//i.test(item.jobUrl) ? item.jobUrl : null;
      followUpOpen = true;
      return;
    }
    if (busyIds.includes(item.id)) return;
    busyIds = [...busyIds, item.id];
    try {
      if (action === 'submit') {
        await appState.updateApplicationTracking(item.id, 'submitted');
        toast.success('Candidatura marcada como enviada.');
      } else {
        await api.proposeTailoring(item.id, {
          model: item.modelUsed,
          reasoning: item.reasoningUsed
        });
        void appState.loadApplications(true).catch(() => {});
        if (active) await router.navigate(path);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível concluir a ação.');
    } finally {
      busyIds = busyIds.filter((id) => id !== item.id);
    }
  }

  async function copyFollowUp() {
    try {
      await navigator.clipboard.writeText(followUpMessage);
      toast.success('Mensagem copiada.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto para copiar manualmente.');
    }
  }

  const ACTION_TONE: Record<
    ReturnType<typeof nextActions>[number]['action'],
    { bar: string; button: string }
  > = {
    review: {
      bar: 'bg-primary',
      button: 'border-primary/35 text-primary hover:bg-primary/10 hover:text-primary'
    },
    generate: {
      bar: 'bg-info',
      button: 'border-info/35 text-info hover:bg-info/10 hover:text-info'
    },
    submit: {
      bar: 'bg-success',
      button: 'border-success/35 bg-success/10 text-success hover:bg-success/18 hover:text-success'
    },
    'follow-up': {
      bar: 'bg-highlight',
      button: 'border-highlight/35 text-highlight hover:bg-highlight/10 hover:text-highlight'
    }
  };

  onMount(() => {
    active = true;
    void load();
    return () => {
      active = false;
    };
  });
</script>

<div class="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <PageHeader
    title="Início"
    description="Cole uma vaga para adaptar seu currículo ou avance nas candidaturas em andamento."
  />

  <form
    class="panel space-y-3 p-4"
    aria-label="Nova candidatura"
    onsubmit={(event) => {
      event.preventDefault();
      if (!quickStart.trim()) return;
      setPendingChatStart(quickStart);
      void router.navigate('/applications/new');
    }}
  >
    <label for="quick-start" class="text-foreground text-sm font-semibold">Nova candidatura</label>
    <Textarea
      id="quick-start"
      bind:value={quickStart}
      rows={3}
      autosize
      placeholder="Cole o link ou o texto da vaga. A conversa com a IA começa a partir daqui."
      class="max-h-60"
    />
    <div class="flex justify-end">
      <Button type="submit" disabled={!quickStart.trim()}>Começar conversa</Button>
    </div>
  </form>

  {#if loading}
    <p role="status" class="text-muted-foreground text-sm">Carregando candidaturas…</p>
  {:else if loadFailed}
    <ErrorAlert title="Não foi possível carregar as candidaturas." onRetry={load} />
  {:else if appState.applications.length}
    <section
      aria-labelledby="next-actions"
      class="border-border bg-card overflow-hidden rounded-2xl border shadow-xs"
    >
      <div class="flex items-center justify-between px-5 py-3.5">
        <h2
          id="next-actions"
          class="font-display text-foreground text-base font-bold tracking-[-0.015em]"
        >
          Próximas ações
        </h2>
      </div>
      {#if queue.length}
        <ul class="divide-border border-border divide-y border-t">
          {#each queue as group (group.action)}
            {@const tone = ACTION_TONE[group.action]}
            {#each group.items as item (item.id)}
              <li
                class="hover:bg-muted/45 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5 transition-[background-color] duration-150 ease-out"
              >
                <div class="flex min-w-0 flex-1 basis-40 items-center gap-3">
                  <span class={['h-7 w-1 shrink-0 rounded-full', tone.bar]} aria-hidden="true"
                  ></span>
                  <div class="min-w-0 flex-1">
                    <p class="text-foreground truncate text-sm font-semibold">{item.jobTitle}</p>
                    <p class="text-muted-foreground truncate text-xs">
                      {#if item.companyName}{item.companyName} ·
                      {/if}
                      {#if group.action === 'follow-up' && item.tracking.submittedAt}
                        Enviada {formatRelativeTime(item.tracking.submittedAt)}
                      {:else}
                        Atualizada {formatRelativeTime(item.updatedAt)}
                      {/if}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  class={['font-semibold', tone.button]}
                  disabled={busyIds.includes(item.id)}
                  onclick={() => runAction(item, group.action)}
                >
                  {busyIds.includes(item.id) ? 'Processando…' : group.label}
                </Button>
              </li>
            {/each}
          {/each}
        </ul>
      {:else}
        <p class="text-muted-foreground border-border border-t px-5 py-4 text-sm">
          Nenhuma ação pendente.
        </p>
      {/if}
    </section>

    <section
      aria-label="Resultados das candidaturas enviadas neste mês"
      class="border-border bg-card rounded-2xl border p-5 shadow-xs"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 pb-4">
        <h2 class="font-display text-foreground text-base font-bold tracking-[-0.015em]">
          Resumo do mês
        </h2>
        <Button
          variant="link"
          size="sm"
          class="text-primary h-auto p-0 font-semibold"
          onclick={() => router.navigate('/analytics')}
        >
          Ver desempenho
          <ArrowRight class="size-4" aria-hidden="true" />
        </Button>
      </div>
      <dl class="divide-border grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-0 sm:divide-x">
        <div class="sm:pr-5">
          <dt class="text-muted-foreground text-xs font-medium">Enviadas no mês</dt>
          <dd
            class="font-display text-info mt-1 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl"
          >
            {results.submitted}
          </dd>
        </div>
        <div class="sm:px-5">
          <dt class="text-muted-foreground text-xs font-medium">Entrevistas</dt>
          <dd
            class="font-display text-success mt-1 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl"
          >
            {results.interviews}
          </dd>
        </div>
        <div class="sm:pl-5">
          <dt class="text-muted-foreground text-xs font-medium">Conversão em entrevista</dt>
          <dd
            class="font-display text-primary mt-1 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl"
          >
            {results.interviewRate === null ? '—' : `${results.interviewRate}%`}
          </dd>
        </div>
      </dl>
    </section>
  {:else}
    <section
      aria-labelledby="first-steps"
      class="border-border bg-card space-y-3 rounded-2xl border p-5 shadow-xs"
    >
      <h2
        id="first-steps"
        class="font-display text-foreground text-base font-bold tracking-[-0.015em]"
      >
        Primeiros passos
      </h2>
      <ol class="space-y-1">
        {#each onboarding as step, index (step.path)}
          <li>
            <Button
              variant="ghost"
              class="justify-start"
              onclick={() => router.navigate(step.path)}
            >
              {#if step.done}
                <CircleCheck class="text-success size-4" aria-label="Concluído" />
              {:else}
                <span
                  class="bg-primary/12 text-primary flex size-5 items-center justify-center rounded-full text-xs font-bold"
                  aria-hidden="true">{index + 1}</span
                >
              {/if}
              {step.label}
            </Button>
          </li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if appState.profileLoaded && appState.profileReadiness.percent < 100}
    <section
      class="border-border border-l-highlight bg-highlight/[0.04] flex flex-wrap items-center justify-between gap-3 rounded-xl border border-l-4 px-5 py-4 shadow-xs"
    >
      <div>
        <h2 class="text-foreground text-sm font-semibold">Complete seu perfil</h2>
        <p class="text-muted-foreground text-sm">
          O que falta: {appState.profileReadiness.missingLabels.join(', ')}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="border-highlight/40 text-highlight hover:bg-highlight/10 hover:text-highlight font-semibold"
        onclick={() => router.navigate('/profile')}>Editar perfil</Button
      >
    </section>
  {/if}
</div>

<Dialog.Root bind:open={followUpOpen}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>Fazer follow-up</Dialog.Title>
      <Dialog.Description
        >Edite a mensagem e copie para o canal em que você fez a candidatura.</Dialog.Description
      >
    </Dialog.Header>
    <Textarea rows={6} bind:value={followUpMessage} aria-label="Mensagem de follow-up" />
    <Dialog.Footer>
      {#if followUpJobUrl}
        <Button variant="outline" href={followUpJobUrl} target="_blank" rel="noopener noreferrer"
          >Abrir vaga</Button
        >
      {:else}
        <Button variant="outline" onclick={() => router.navigate(followUpPath)}
          >Abrir candidatura</Button
        >
      {/if}
      <Button onclick={copyFollowUp}>Copiar mensagem</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
