<script lang="ts">
  import {
    Check,
    ChevronRight,
    CircleDashed,
    LoaderCircle,
    MessageCircleQuestion,
    Pencil,
    RefreshCw,
    SendHorizontal,
    SkipForward,
    Sparkles,
    UserRound
  } from '@lucide/svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import {
    MAX_BULLET_CONTENT_LENGTH,
    MAX_EVIDENCE_ANSWER_LENGTH,
    MAX_SKILL_LENGTH,
    type ApplicationDetail,
    type EvidenceQuestion,
    type FitRequirement,
    type FullProfile,
    type ModelChoice
  } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import { api } from '../../../lib/api/index.js';
  import { appState } from '../../../lib/app-state.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';
  import {
    bulletTargets,
    defaultBulletTarget,
    nextOpenQuestion,
    questionContext,
    questionStatus,
    type QuestionStatus
  } from './evidence-questions.js';

  interface Props {
    application: ApplicationDetail;
    profile: FullProfile;
    requirements: FitRequirement[];
    selectedModel: ModelChoice;
    disabled?: boolean;
    busy?: boolean;
    onUpdated: (app: ApplicationDetail) => void;
  }

  let {
    application,
    profile,
    requirements,
    selectedModel,
    disabled = false,
    busy = $bindable(false),
    onUpdated
  }: Props = $props();

  /**
   * The user's working copy of an AI suggestion. Bullet and skill texts are kept
   * apart so switching the kind back and forth loses nothing.
   */
  interface AddDraft {
    /** createdAt of the suggestion it came from; a new suggestion resets the draft. */
    from: string;
    kind: 'bullet' | 'skill';
    bulletText: string;
    recordId: string;
    skillText: string;
    categoryId: string;
  }

  let generating = $state(false);
  let polishingId = $state<string | null>(null);
  let savingId = $state<string | null>(null);
  let activeId = $state<string | undefined>();
  let answers = $state<Record<string, string>>({});
  let editingAnswer = $state<Record<string, boolean>>({});
  let drafts = $state<Record<string, AddDraft | undefined>>({});
  let addedSinceLoad = $state(false);
  // Skipping only moves on in this session; the question stays available.
  const skipped = new SvelteSet<string>();

  const questions = $derived(application.evidenceQuestions?.questions ?? []);
  const targets = $derived(bulletTargets(profile));
  const experienceTargets = $derived(targets.filter(({ kind }) => kind === 'experience'));
  const projectTargets = $derived(targets.filter(({ kind }) => kind === 'project'));
  const categories = $derived(profile.skillCategories);
  const working = $derived(generating || polishingId !== null || savingId !== null);
  const doneCount = $derived(questions.filter(({ addedAt }) => addedAt).length);

  $effect(() => {
    busy = working;
  });

  // Keep one question open: the current one while it exists, otherwise the next open one.
  $effect(() => {
    if (activeId && questions.some(({ id }) => id === activeId)) return;
    activeId = nextOpenQuestion(questions, skipped) ?? questions[0]?.id;
  });

  // Each new suggestion becomes an editable draft.
  $effect(() => {
    for (const question of questions) {
      const suggestion = question.suggestion;
      if (!suggestion || suggestion.kind === 'none' || question.addedAt) continue;
      if (drafts[question.id]?.from === suggestion.createdAt) continue;
      drafts[question.id] = {
        from: suggestion.createdAt,
        kind: suggestion.kind,
        bulletText:
          suggestion.kind === 'bullet'
            ? suggestion.text
            : question.answer.trim().slice(0, MAX_BULLET_CONTENT_LENGTH),
        recordId: suggestion.recordId ?? defaultBulletTarget(question, targets) ?? '',
        skillText: suggestion.kind === 'skill' ? suggestion.text : '',
        categoryId: suggestion.categoryId ?? ''
      };
    }
  });

  const kindItemClass =
    'px-3 text-xs data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:border-primary';

  const answerOf = (question: EvidenceQuestion) => answers[question.id] ?? question.answer;

  const STATUS: Record<QuestionStatus, { label: string; class: string }> = {
    pending: { label: 'Aguardando resposta', class: 'text-muted-foreground' },
    skipped: { label: 'Pulada', class: 'text-muted-foreground' },
    suggested: { label: 'Sugestão para revisar', class: 'text-primary' },
    added: { label: 'Adicionada ao perfil', class: 'text-success' }
  };

  function open(id: string | undefined) {
    activeId = id;
  }

  function moveOn(fromId: string) {
    open(nextOpenQuestion(questions, skipped, fromId));
  }

  function skip(question: EvidenceQuestion) {
    skipped.add(question.id);
    moveOn(question.id);
  }

  async function generate() {
    if (working || disabled) return;
    generating = true;
    try {
      const updated = await api.generateEvidenceQuestions(application.id, selectedModel);
      answers = {};
      drafts = {};
      editingAnswer = {};
      skipped.clear();
      activeId = undefined;
      onUpdated(updated);
      if (!updated.evidenceQuestions?.questions.length) {
        toast.success('A IA não encontrou perguntas úteis para esta vaga.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar perguntas');
    } finally {
      generating = false;
    }
  }

  /** Keeps a typed answer even when the user leaves without sending it. */
  async function saveAnswer(question: EvidenceQuestion) {
    const answer = answerOf(question);
    if (answer === question.answer || polishingId === question.id) return;
    try {
      onUpdated(await api.saveEvidenceAnswer(application.id, question.id, answer));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar a resposta');
    }
  }

  async function polish(question: EvidenceQuestion) {
    const answer = answerOf(question).trim();
    if (!answer || working || disabled) return;
    polishingId = question.id;
    try {
      const updated = await api.polishEvidenceAnswer(
        application.id,
        question.id,
        answer,
        selectedModel
      );
      skipped.delete(question.id);
      editingAnswer[question.id] = false;
      answers[question.id] = answer;
      onUpdated(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao lapidar a resposta');
    } finally {
      polishingId = null;
    }
  }

  function draftReady(draft: AddDraft) {
    return draft.kind === 'bullet'
      ? Boolean(draft.bulletText.trim() && draft.recordId)
      : Boolean(draft.skillText.trim() && draft.categoryId);
  }

  async function confirmAdd(question: EvidenceQuestion) {
    const draft = drafts[question.id];
    if (!draft || working || disabled || !draftReady(draft)) return;
    savingId = question.id;
    try {
      const result = await api.addEvidenceAnswer(
        application.id,
        question.id,
        draft.kind === 'bullet'
          ? { target: 'bullet', recordId: draft.recordId, text: draft.bulletText }
          : { target: 'skill', categoryId: draft.categoryId, text: draft.skillText }
      );
      appState.setProfile(result.profile);
      onUpdated(result.application);
      addedSinceLoad = true;
      toast.success(
        draft.kind === 'bullet'
          ? 'Bullet adicionado ao perfil.'
          : 'Habilidade adicionada ao perfil.'
      );
      moveOn(question.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao adicionar ao perfil');
    } finally {
      savingId = null;
    }
  }

  function onAnswerKeydown(event: KeyboardEvent, question: EvidenceQuestion) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      polish(question);
    }
  }

  function addedSummary(question: EvidenceQuestion): string {
    const added = question.addedAs;
    if (!added) return 'Adicionada ao Perfil Mestre.';
    if (added.kind === 'skill') {
      const category = categories.find(({ id }) => id === added.targetId)?.name;
      return `Habilidade “${added.text}”${category ? ` em ${category}` : ''}.`;
    }
    const target = targets.find(({ id }) => id === added.targetId)?.label;
    return `Bullet${target ? ` em ${target}` : ''}: “${added.text}”`;
  }
</script>

<section
  aria-labelledby="evidence-questions-title"
  class="panel overflow-hidden"
  aria-busy={generating}
>
  <header class="border-border space-y-3 border-b px-4 py-3 sm:px-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h2
          id="evidence-questions-title"
          class="font-display text-foreground flex items-center gap-2 text-sm font-bold"
        >
          <MessageCircleQuestion class="text-primary size-4" aria-hidden="true" />
          Perguntas para fortalecer o currículo
        </h2>
        <p class="text-muted-foreground mt-0.5 text-xs">
          A IA pergunta, você responde com suas palavras e ela transforma a resposta em um bullet ou
          uma habilidade. Nada entra no Perfil Mestre sem a sua aprovação.
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="rounded-xl"
        onclick={generate}
        disabled={working || disabled}
      >
        {#if generating}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
          Gerando…
        {:else if questions.length}
          <RefreshCw class="size-3.5" aria-hidden="true" />
          Gerar novas perguntas
        {:else}
          <MessageCircleQuestion class="size-3.5" aria-hidden="true" />
          Gerar perguntas
        {/if}
      </Button>
    </div>

    {#if questions.length}
      <div class="flex items-center gap-3">
        <Progress
          value={doneCount}
          max={questions.length}
          class="h-1.5 flex-1"
          aria-label="Perguntas concluídas"
        />
        <span class="text-muted-foreground shrink-0 text-xs tabular-nums">
          {doneCount} de {questions.length} adicionadas
        </span>
      </div>
      <ol class="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium">
        <li><span class="text-foreground">1.</span> Responda com fatos que você pode comprovar</li>
        <li><span class="text-foreground">2.</span> A IA lapida a resposta</li>
        <li><span class="text-foreground">3.</span> Revise e escolha onde salvar</li>
      </ol>
    {/if}
  </header>

  {#if addedSinceLoad}
    <p
      class="bg-primary/[0.08] text-primary border-border border-b px-4 py-2.5 text-sm sm:px-5"
      role="status"
    >
      Perfil atualizado. Clique em "Reavaliar" para o diagnóstico considerar a nova evidência e
      depois gere (ou regere) a proposta.
    </p>
  {/if}

  {#if questions.length}
    <ol class="divide-border divide-y">
      {#each questions as question, index (question.id)}
        {@const status = questionStatus(question, skipped.has(question.id))}
        {@const isActive = activeId === question.id}
        <li>
          {#if !isActive}
            <button
              type="button"
              class="hover:bg-muted/50 flex w-full items-center gap-3 px-4 py-3 text-left transition-colors sm:px-5"
              onclick={() => open(question.id)}
              aria-expanded="false"
            >
              <span
                class={[
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                  status === 'added'
                    ? 'bg-success/15 text-success'
                    : status === 'suggested'
                      ? 'bg-primary/15 text-primary'
                      : 'bg-muted text-muted-foreground'
                ]}
              >
                {#if status === 'added'}
                  <Check class="size-3.5" aria-hidden="true" />
                {:else}
                  {index + 1}
                {/if}
              </span>
              <span class="min-w-0 flex-1">
                <span class="text-foreground line-clamp-1 text-sm">{question.question}</span>
                <span class={['block text-[11px] font-medium', STATUS[status].class]}>
                  {STATUS[status].label}
                </span>
              </span>
              <ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            </button>
          {:else}
            {@render activeQuestion(question, index, status)}
          {/if}
        </li>
      {/each}
    </ol>
  {:else if application.evidenceQuestions}
    <p class="text-muted-foreground px-4 py-3 text-sm sm:px-5">
      Nenhuma pergunta útil foi encontrada para esta vaga.
    </p>
  {/if}
</section>

{#snippet activeQuestion(question: EvidenceQuestion, index: number, status: QuestionStatus)}
  {@const context = questionContext(question, requirements, targets)}
  {@const suggestion = question.suggestion}
  {@const polishing = polishingId === question.id}
  {@const showComposer = !question.addedAt && (!suggestion || editingAnswer[question.id])}
  {@const answer = answerOf(question)}
  <div class="bg-muted/20 space-y-3 px-4 py-4 sm:px-5" aria-live="polite">
    <!-- AI question -->
    <div class="flex gap-3">
      <span
        class="bg-primary/15 text-primary flex size-7 shrink-0 items-center justify-center rounded-full"
        aria-hidden="true"
      >
        <Sparkles class="size-3.5" />
      </span>
      <div class="min-w-0 flex-1 space-y-1">
        <p class="text-muted-foreground text-[11px] font-medium">
          Pergunta {index + 1} de {questions.length}
          {#each context as label (label)}
            <span class="before:mx-1.5 before:content-['·']">{label}</span>
          {/each}
        </p>
        <p class="text-foreground text-sm font-semibold wrap-anywhere">{question.question}</p>
        {#if question.why}
          <p class="text-muted-foreground text-xs">{question.why}</p>
        {/if}
      </div>
    </div>

    {#if showComposer}
      <!-- User answer composer -->
      <div class="space-y-2 pl-10">
        <Textarea
          rows={3}
          autosize
          maxlength={MAX_EVIDENCE_ANSWER_LENGTH}
          aria-label={`Resposta: ${question.question}`}
          placeholder="Responda com suas palavras: onde, o que você fez, com quais ferramentas e qual foi o resultado. Se não tiver essa experiência, diga isso."
          value={answer}
          disabled={disabled || polishing || generating}
          oninput={(event) => (answers[question.id] = event.currentTarget.value)}
          onblur={() => saveAnswer(question)}
          onkeydown={(event) => onAnswerKeydown(event, question)}
        />
        <div class="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            class="rounded-xl"
            onclick={() => polish(question)}
            disabled={working || disabled || !answer.trim()}
          >
            {#if polishing}
              <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
              A IA está lapidando…
            {:else}
              <SendHorizontal class="size-3.5" aria-hidden="true" />
              Enviar resposta
            {/if}
          </Button>
          {#if suggestion}
            <Button
              variant="ghost"
              size="sm"
              class="rounded-xl"
              onclick={() => (editingAnswer[question.id] = false)}
              disabled={polishing}
            >
              Cancelar
            </Button>
          {:else}
            <Button
              variant="ghost"
              size="sm"
              class="rounded-xl"
              onclick={() => skip(question)}
              disabled={polishing}
            >
              <SkipForward class="size-3.5" aria-hidden="true" />
              Pular
            </Button>
          {/if}
          <span class="text-muted-foreground ml-auto hidden text-[11px] sm:inline">
            Ctrl+Enter para enviar
          </span>
        </div>
      </div>
    {:else}
      <!-- User answer, sent -->
      <div class="flex gap-3">
        <span
          class="bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full"
          aria-hidden="true"
        >
          <UserRound class="size-3.5" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-muted-foreground text-[11px] font-medium">Sua resposta</p>
          <p class="text-foreground text-sm wrap-anywhere whitespace-pre-line">{question.answer}</p>
          {#if !question.addedAt}
            <button
              type="button"
              class="text-primary mt-1 inline-flex items-center gap-1 text-xs font-medium hover:underline"
              onclick={() => (editingAnswer[question.id] = true)}
              disabled={working || disabled}
            >
              <Pencil class="size-3" aria-hidden="true" />
              Editar resposta
            </button>
          {/if}
        </div>
      </div>
    {/if}

    {#if question.addedAt}
      <div class="border-success/30 bg-success/[0.06] ml-10 rounded-lg border p-3">
        <p class="text-success flex items-center gap-1.5 text-xs font-semibold">
          <Check class="size-3.5" aria-hidden="true" />
          Adicionada ao Perfil Mestre
        </p>
        <p class="text-foreground mt-1 text-sm wrap-anywhere">{addedSummary(question)}</p>
      </div>
    {:else if suggestion && !editingAnswer[question.id]}
      {@const draft = drafts[question.id]}
      <!-- AI suggestion -->
      <div class="flex gap-3">
        <span
          class="bg-primary/15 text-primary flex size-7 shrink-0 items-center justify-center rounded-full"
          aria-hidden="true"
        >
          <Sparkles class="size-3.5" />
        </span>
        <div class="border-primary/30 bg-card min-w-0 flex-1 space-y-3 rounded-lg border p-3">
          {#if suggestion.kind === 'none' || !draft}
            <p class="text-foreground text-sm">{suggestion.note}</p>
            <div class="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                class="rounded-xl"
                onclick={() => (editingAnswer[question.id] = true)}
                disabled={working || disabled}
              >
                <Pencil class="size-3.5" aria-hidden="true" />
                Complementar resposta
              </Button>
              <Button variant="ghost" size="sm" class="rounded-xl" onclick={() => skip(question)}>
                <SkipForward class="size-3.5" aria-hidden="true" />
                Próxima pergunta
              </Button>
            </div>
          {:else}
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-foreground text-xs font-semibold">
                Sugestão da IA — revise antes de salvar
              </p>
              <ToggleGroup.Root
                type="single"
                size="sm"
                variant="outline"
                aria-label="Adicionar como"
                bind:value={
                  () => draft.kind, (next) => next && (draft.kind = next as AddDraft['kind'])
                }
              >
                <ToggleGroup.Item value="bullet" class={kindItemClass}>Bullet</ToggleGroup.Item>
                <ToggleGroup.Item value="skill" class={kindItemClass} disabled={!categories.length}
                  >Habilidade</ToggleGroup.Item
                >
              </ToggleGroup.Root>
            </div>

            {#if draft.kind === 'bullet'}
              <Textarea
                rows={2}
                autosize
                maxlength={MAX_BULLET_CONTENT_LENGTH}
                aria-label="Texto do novo bullet"
                bind:value={draft.bulletText}
              />
            {:else}
              <Input
                maxlength={MAX_SKILL_LENGTH}
                placeholder="Nome da habilidade, por exemplo Docker"
                aria-label="Nome da habilidade"
                bind:value={draft.skillText}
              />
            {/if}
            {#if suggestion.note}
              <p class="text-muted-foreground flex gap-1.5 text-xs">
                <Sparkles class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                {suggestion.note}
              </p>
            {/if}

            {#if draft.kind === 'bullet'}
              {@render recordPicker(question, draft, suggestion.recordId)}
            {:else}
              {@render categoryPicker(question, draft, suggestion.categoryId)}
            {/if}

            <div class="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                class="rounded-xl"
                onclick={() => confirmAdd(question)}
                disabled={working || disabled || !draftReady(draft)}
              >
                {#if savingId === question.id}
                  <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
                {:else}
                  <Check class="size-3.5" aria-hidden="true" />
                {/if}
                Adicionar ao perfil
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="rounded-xl"
                onclick={() => polish(question)}
                disabled={working || disabled}
              >
                {#if polishing}
                  <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
                {:else}
                  <RefreshCw class="size-3.5" aria-hidden="true" />
                {/if}
                Lapidar de novo
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="rounded-xl"
                onclick={() => skip(question)}
                disabled={savingId === question.id}
              >
                Agora não
              </Button>
            </div>
          {/if}
        </div>
      </div>
    {:else if status === 'skipped' && !showComposer}
      <p class="text-muted-foreground pl-10 text-xs">Pergunta pulada.</p>
    {/if}
  </div>
{/snippet}

{#snippet recordPicker(question: EvidenceQuestion, draft: AddDraft, suggestedId?: string)}
  <fieldset class="space-y-2">
    <legend class="text-foreground mb-1.5 text-xs font-semibold">
      Em qual experiência ou projeto este bullet entra?
    </legend>
    <RadioGroup.Root
      bind:value={draft.recordId}
      class="max-h-72 gap-3 overflow-y-auto pr-1"
      aria-label="Experiência ou projeto que recebe o bullet"
    >
      {#each [{ title: 'Experiências', items: experienceTargets }, { title: 'Projetos', items: projectTargets }] as group (group.title)}
        {#if group.items.length}
          <div class="space-y-1.5">
            <p class="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
              {group.title}
            </p>
            {#each group.items as target (target.id)}
              {@const inputId = `${question.id}-record-${target.id}`}
              {@const selected = draft.recordId === target.id}
              <label
                for={inputId}
                class={[
                  'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 transition-colors',
                  selected ? 'border-primary bg-primary/[0.06]' : 'border-border hover:bg-muted/50'
                ]}
              >
                <RadioGroup.Item value={target.id} id={inputId} class="mt-0.5" />
                <span class="min-w-0 flex-1">
                  <span class="flex flex-wrap items-baseline gap-x-2">
                    <span class="text-foreground text-sm font-medium">{target.title}</span>
                    {#if target.subtitle}
                      <span class="text-muted-foreground text-xs">{target.subtitle}</span>
                    {/if}
                  </span>
                  {#if target.period}
                    <span class="text-muted-foreground block text-[11px] tabular-nums"
                      >{target.period}</span
                    >
                  {/if}
                </span>
                {#if target.id === suggestedId}
                  <span
                    class="bg-primary/10 text-primary inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  >
                    <Sparkles class="size-2.5" aria-hidden="true" />
                    Sugerida pela IA
                  </span>
                {:else if target.id === question.recordId}
                  <span
                    class="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  >
                    Citada na pergunta
                  </span>
                {/if}
              </label>
            {/each}
          </div>
        {/if}
      {/each}
    </RadioGroup.Root>
    {#if !draft.recordId}
      <p class="text-muted-foreground flex items-center gap-1.5 text-xs">
        <CircleDashed class="size-3" aria-hidden="true" />
        Escolha onde o bullet deve entrar.
      </p>
    {/if}
  </fieldset>
{/snippet}

{#snippet categoryPicker(question: EvidenceQuestion, draft: AddDraft, suggestedId?: string)}
  <fieldset class="space-y-2">
    <legend class="text-foreground mb-1.5 text-xs font-semibold">
      Em qual categoria de habilidades ela entra?
    </legend>
    <RadioGroup.Root
      bind:value={draft.categoryId}
      class="max-h-60 gap-1.5 overflow-y-auto pr-1"
      aria-label="Categoria de habilidades"
    >
      {#each categories as category (category.id)}
        {@const inputId = `${question.id}-category-${category.id}`}
        <label
          for={inputId}
          class={[
            'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 transition-colors',
            draft.categoryId === category.id
              ? 'border-primary bg-primary/[0.06]'
              : 'border-border hover:bg-muted/50'
          ]}
        >
          <RadioGroup.Item value={category.id} id={inputId} class="mt-0.5" />
          <span class="min-w-0 flex-1">
            <span class="text-foreground block text-sm font-medium">{category.name}</span>
            {#if category.skills.length}
              <span class="text-muted-foreground line-clamp-1 text-[11px]">
                {category.skills.join(', ')}
              </span>
            {/if}
          </span>
          {#if category.id === suggestedId}
            <span
              class="bg-primary/10 text-primary inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
            >
              <Sparkles class="size-2.5" aria-hidden="true" />
              Sugerida pela IA
            </span>
          {/if}
        </label>
      {/each}
    </RadioGroup.Root>
  </fieldset>
{/snippet}
