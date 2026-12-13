<script lang="ts">
  import { Check, LoaderCircle, MessageCircleQuestion, Plus, RefreshCw } from '@lucide/svelte';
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
  import * as Select from '$lib/components/ui/select/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { api } from '../../../lib/api/index.js';
  import { appState } from '../../../lib/app-state.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';
  import {
    bulletTargets,
    defaultBulletTarget,
    questionContext,
    skillSuggestion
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

  /** The text the user is about to add to the profile, edited before saving. */
  interface AddDraft {
    kind: 'bullet' | 'skill';
    text: string;
    targetId: string;
  }

  let generating = $state(false);
  let savingId = $state<string | null>(null);
  let answers = $state<Record<string, string>>({});
  let drafts = $state<Record<string, AddDraft | undefined>>({});
  let addedSinceLoad = $state(false);

  const questions = $derived(application.evidenceQuestions?.questions ?? []);
  const targets = $derived(bulletTargets(profile));
  const categories = $derived(profile.skillCategories);
  const working = $derived(generating || savingId !== null);

  $effect(() => {
    busy = working;
  });

  const answerOf = (question: EvidenceQuestion) => answers[question.id] ?? question.answer;

  async function generate() {
    if (working || disabled) return;
    generating = true;
    try {
      const updated = await api.generateEvidenceQuestions(application.id, selectedModel);
      answers = {};
      drafts = {};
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

  async function saveAnswer(question: EvidenceQuestion) {
    const answer = answerOf(question);
    if (answer === question.answer) return;
    try {
      onUpdated(await api.saveEvidenceAnswer(application.id, question.id, answer));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar a resposta');
    }
  }

  function startAdd(question: EvidenceQuestion, kind: AddDraft['kind']) {
    drafts[question.id] =
      kind === 'bullet'
        ? {
            kind,
            text: answerOf(question).trim().slice(0, MAX_BULLET_CONTENT_LENGTH),
            targetId: defaultBulletTarget(question, targets) ?? ''
          }
        : {
            kind,
            // Typed by the user; the requirement name is only a placeholder.
            text: '',
            targetId: categories[0]?.id ?? ''
          };
  }

  async function confirmAdd(question: EvidenceQuestion) {
    const draft = drafts[question.id];
    if (!draft || working || !draft.text.trim() || !draft.targetId) return;
    savingId = question.id;
    try {
      await saveAnswer(question);
      const result = await api.addEvidenceAnswer(
        application.id,
        question.id,
        draft.kind === 'bullet'
          ? { target: 'bullet', recordId: draft.targetId, text: draft.text }
          : { target: 'skill', categoryId: draft.targetId, text: draft.text }
      );
      appState.setProfile(result.profile);
      onUpdated(result.application);
      drafts[question.id] = undefined;
      addedSinceLoad = true;
      toast.success(
        draft.kind === 'bullet'
          ? 'Bullet adicionado ao perfil.'
          : 'Habilidade adicionada ao perfil.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao adicionar ao perfil');
    } finally {
      savingId = null;
    }
  }

  const targetLabel = (draft: AddDraft) =>
    draft.kind === 'bullet'
      ? (targets.find(({ id }) => id === draft.targetId)?.label ?? 'Escolha onde adicionar')
      : (categories.find(({ id }) => id === draft.targetId)?.name ?? 'Escolha a categoria');
</script>

<section
  aria-labelledby="evidence-questions-title"
  class="border-border bg-card overflow-hidden rounded-2xl border shadow-xs"
  aria-busy={generating}
>
  <header
    class="border-border flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 sm:px-5"
  >
    <div class="min-w-0">
      <h2
        id="evidence-questions-title"
        class="font-display text-foreground flex items-center gap-2 text-sm font-bold"
      >
        <MessageCircleQuestion class="text-primary size-4" aria-hidden="true" />
        Perguntas para fortalecer o currículo
      </h2>
      <p class="text-muted-foreground mt-0.5 text-xs">
        A IA pergunta o que poderia comprovar lacunas e dar escala aos seus bullets. Responda só o
        que for verdade; nada entra no Perfil Mestre sem você adicionar.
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
  </header>

  {#if addedSinceLoad}
    <p
      class="border-primary/25 bg-primary/10 text-primary border-b px-4 py-2.5 text-sm sm:px-5"
      role="status"
    >
      Perfil atualizado. Clique em "Reavaliar" para o diagnóstico considerar a nova evidência e
      depois regere a proposta.
    </p>
  {/if}

  {#if questions.length}
    <ol class="divide-border divide-y">
      {#each questions as question (question.id)}
        {@const context = questionContext(question, requirements, targets)}
        {@const draft = drafts[question.id]}
        {@const answer = answerOf(question)}
        <li class="space-y-2 px-4 py-3 sm:px-5">
          {#if context.length}
            <p class="text-muted-foreground flex flex-wrap gap-x-3 text-[11px] font-medium">
              {#each context as label (label)}
                <span>{label}</span>
              {/each}
            </p>
          {/if}
          <p class="text-foreground text-sm font-semibold wrap-anywhere">{question.question}</p>
          {#if question.why}
            <p class="text-muted-foreground text-xs">{question.why}</p>
          {/if}
          <Textarea
            rows={2}
            autosize
            maxlength={MAX_EVIDENCE_ANSWER_LENGTH}
            aria-label={`Resposta: ${question.question}`}
            placeholder="Sua resposta, com fatos que você pode comprovar"
            value={answer}
            disabled={disabled || generating || savingId === question.id}
            oninput={(event) => (answers[question.id] = event.currentTarget.value)}
            onblur={() => saveAnswer(question)}
          />

          {#if draft}
            <div class="border-border bg-muted/40 space-y-2 rounded-xl border p-3">
              <p class="text-foreground text-xs font-semibold">
                {draft.kind === 'bullet'
                  ? 'Revise o texto do bullet antes de salvar no perfil'
                  : 'Revise a habilidade antes de salvar no perfil'}
              </p>
              {#if draft.kind === 'bullet'}
                <Textarea
                  rows={2}
                  autosize
                  maxlength={MAX_BULLET_CONTENT_LENGTH}
                  aria-label="Texto do novo bullet"
                  bind:value={draft.text}
                />
              {:else}
                <Input
                  maxlength={MAX_SKILL_LENGTH}
                  placeholder={skillSuggestion(question, requirements) ?? undefined}
                  aria-label="Nome da habilidade"
                  bind:value={draft.text}
                />
              {/if}
              <div class="flex flex-wrap items-center gap-2">
                <Select.Root type="single" bind:value={draft.targetId}>
                  <Select.Trigger
                    size="sm"
                    aria-label={draft.kind === 'bullet'
                      ? 'Experiência ou projeto que recebe o bullet'
                      : 'Categoria de habilidades'}
                  >
                    {targetLabel(draft)}
                  </Select.Trigger>
                  <Select.Content>
                    {#if draft.kind === 'bullet'}
                      {#each targets as target (target.id)}
                        <Select.Item value={target.id} label={target.label}
                          >{target.label}</Select.Item
                        >
                      {/each}
                    {:else}
                      {#each categories as category (category.id)}
                        <Select.Item value={category.id} label={category.name}
                          >{category.name}</Select.Item
                        >
                      {/each}
                    {/if}
                  </Select.Content>
                </Select.Root>
                <Button
                  size="sm"
                  class="rounded-xl"
                  onclick={() => confirmAdd(question)}
                  disabled={working || disabled || !draft.text.trim() || !draft.targetId}
                >
                  {#if savingId === question.id}
                    <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
                  {/if}
                  Salvar no perfil
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  class="rounded-xl"
                  onclick={() => (drafts[question.id] = undefined)}
                  disabled={savingId === question.id}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          {:else}
            <div class="flex flex-wrap items-center gap-2">
              {#if question.addedAt}
                <span class="text-success inline-flex items-center gap-1 text-xs font-medium">
                  <Check class="size-3.5" aria-hidden="true" />
                  Adicionado ao perfil
                </span>
              {/if}
              {#if targets.length}
                <Button
                  variant="outline"
                  size="sm"
                  class="rounded-xl"
                  onclick={() => startAdd(question, 'bullet')}
                  disabled={working || disabled || !answer.trim()}
                  title={answer.trim() ? undefined : 'Responda antes de adicionar ao perfil'}
                >
                  <Plus class="size-3.5" aria-hidden="true" />
                  Adicionar como bullet
                </Button>
              {/if}
              {#if categories.length && skillSuggestion(question, requirements)}
                <Button
                  variant="ghost"
                  size="sm"
                  class="rounded-xl"
                  onclick={() => startAdd(question, 'skill')}
                  disabled={working || disabled || !answer.trim()}
                >
                  <Plus class="size-3.5" aria-hidden="true" />
                  Adicionar como habilidade
                </Button>
              {/if}
            </div>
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
