<script lang="ts">
  import { Check } from '@lucide/svelte';
  import type { ApplicationDetail, ChatCard, FullProfile } from '@contrate-me/shared';
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import { api } from '../../../lib/api/index.js';
  import { confirmDialog } from '../../../lib/confirm.svelte.js';
  import { toast } from '../../../lib/toast.svelte.js';

  import { sameQuestion } from '../state/chat-model.js';

  interface Props {
    card: Extract<ChatCard, { kind: 'profile_suggestion' }>;
    application: ApplicationDetail;
    profile: FullProfile;
    onAdded: (application: ApplicationDetail, profile: FullProfile) => void;
  }

  let { card, application, profile, onAdded }: Props = $props();

  // Older rounds reused ids, so the text has to match too.
  const question = $derived(
    application.evidenceQuestions?.questions.find(
      ({ id, question: text }) => id === card.questionId && sameQuestion(text, card.question)
    ) ?? null
  );
  const added = $derived(question?.addedAs ?? null);

  // The text and target start from the AI's suggestion and stay the user's to edit.
  // svelte-ignore state_referenced_locally
  let text = $state(card.suggestion.text);
  // svelte-ignore state_referenced_locally
  let target = $state(
    (card.suggestion.kind === 'bullet' ? card.suggestion.recordId : card.suggestion.categoryId) ??
      ''
  );
  let saving = $state(false);

  const isBullet = $derived(card.suggestion.kind === 'bullet');
  const options = $derived(
    isBullet
      ? [
          ...profile.experiences.map(({ id, role, company }) => ({
            id,
            label: [role, company].filter(Boolean).join(' · ')
          })),
          ...profile.projects.map(({ id, name }) => ({ id, label: name }))
        ]
      : profile.skillCategories.map(({ id, name }) => ({ id, label: name }))
  );
  const targetLabel = $derived(options.find(({ id }) => id === target)?.label ?? '');

  async function add() {
    if (!text.trim() || !target || saving) return;
    const confirmed = await confirmDialog.ask({
      title: 'Adicionar ao Perfil mestre?',
      message: isBullet
        ? `O tópico entra em “${targetLabel}” e passa a valer para as próximas candidaturas.`
        : `A habilidade entra em “${targetLabel}” e passa a valer para as próximas candidaturas.`,
      confirmLabel: 'Adicionar',
      variant: 'primary'
    });
    if (!confirmed) return;
    saving = true;
    try {
      const result = await api.addEvidenceAnswer(
        application.id,
        card.questionId,
        isBullet
          ? { target: 'bullet', recordId: target, text: text.trim() }
          : { target: 'skill', categoryId: target, text: text.trim() }
      );
      onAdded(result.application, result.profile);
      toast.success('Adicionado ao Perfil mestre.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível adicionar ao perfil.');
    } finally {
      saving = false;
    }
  }
</script>

<div class="border-border bg-card space-y-2 rounded-xl border p-4 text-sm" data-chat-card="profile">
  <p class="text-foreground font-medium">
    {isBullet ? 'Novo tópico para o Perfil mestre' : 'Nova habilidade para o Perfil mestre'}
  </p>
  <p class="text-muted-foreground text-xs">{card.question}</p>

  {#if added}
    <p class="text-success flex items-start gap-1.5 text-xs">
      <Check class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>Adicionado ao Perfil mestre: “{added.text}”</span>
    </p>
  {:else if !question}
    <p class="text-foreground">{card.suggestion.text}</p>
    <p class="text-muted-foreground text-xs">
      Esta sugestão é de uma rodada anterior de perguntas e não pode mais ser adicionada por aqui.
    </p>
  {:else}
    <Textarea
      bind:value={text}
      rows={isBullet ? 3 : 1}
      class="bg-card min-h-0 rounded-lg text-sm"
      aria-label="Texto para o Perfil mestre"
    />
    {#if card.suggestion.note}
      <p class="text-muted-foreground text-xs">{card.suggestion.note}</p>
    {/if}
    <div class="flex flex-wrap items-center gap-2">
      <Select.Root type="single" bind:value={target}>
        <Select.Trigger size="sm" class="max-w-64 text-xs" aria-label="Onde adicionar">
          <span class="truncate">{targetLabel || 'Escolha onde adicionar'}</span>
        </Select.Trigger>
        <Select.Content>
          {#each options as option (option.id)}
            <Select.Item value={option.id} label={option.label} class="text-xs">
              {option.label}
            </Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <Button
        size="sm"
        variant="outline"
        disabled={!text.trim() || !target || saving}
        onclick={add}
      >
        Adicionar ao Perfil mestre
      </Button>
    </div>
    <p class="text-muted-foreground text-xs">
      Este currículo já usa sua resposta. O Perfil mestre só muda se você clicar.
    </p>
  {/if}
</div>
