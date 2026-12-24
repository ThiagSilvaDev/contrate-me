<script lang="ts">
  import { Plus, Save, X } from '@lucide/svelte';
  import type { SkillCategory } from '@vitfolio/shared';
  import Modal from '$lib/components/composed/Modal.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import type { ItemEditor } from '../state/actions.js';
  import type { AddModalType } from '../state/sections.js';
  import AddCertificationForm from './forms/AddCertificationForm.svelte';
  import AddEducationForm from './forms/AddEducationForm.svelte';
  import AddExperienceForm from './forms/AddExperienceForm.svelte';
  import AddLanguageForm from './forms/AddLanguageForm.svelte';
  import AddProjectForm from './forms/AddProjectForm.svelte';
  import AddSkillCategoryForm from './forms/AddSkillCategoryForm.svelte';

  interface Props {
    editor: ItemEditor | null;
    submitting: boolean;
    otherSkillCategories: readonly SkillCategory[];
    onClose: () => void;
    onSubmit: () => void;
  }

  let {
    editor = $bindable(),
    submitting,
    otherSkillCategories,
    onClose,
    onSubmit
  }: Props = $props();

  const MODAL_CONFIG: Record<
    AddModalType,
    {
      title: string;
      editTitle: string;
      submitLabel: string;
      maxWidthClass: 'max-w-lg' | 'max-w-2xl';
      scrollable: boolean;
    }
  > = {
    experience: {
      title: 'Nova experiência profissional',
      editTitle: 'Editar experiência profissional',
      submitLabel: 'Adicionar experiência',
      maxWidthClass: 'max-w-2xl',
      scrollable: true
    },
    project: {
      title: 'Novo projeto',
      editTitle: 'Editar projeto',
      submitLabel: 'Adicionar projeto',
      maxWidthClass: 'max-w-2xl',
      scrollable: true
    },
    education: {
      title: 'Nova formação acadêmica',
      editTitle: 'Editar formação acadêmica',
      submitLabel: 'Adicionar formação',
      maxWidthClass: 'max-w-2xl',
      scrollable: false
    },
    skillCategory: {
      title: 'Nova categoria de habilidades',
      editTitle: 'Editar categoria de habilidades',
      submitLabel: 'Adicionar categoria',
      maxWidthClass: 'max-w-2xl',
      scrollable: false
    },
    language: {
      title: 'Novo idioma',
      editTitle: 'Editar idioma',
      submitLabel: 'Adicionar idioma',
      maxWidthClass: 'max-w-lg',
      scrollable: false
    },
    certification: {
      title: 'Nova certificação',
      editTitle: 'Editar certificação',
      submitLabel: 'Adicionar certificação',
      maxWidthClass: 'max-w-lg',
      scrollable: false
    }
  };

  const config = $derived(editor ? MODAL_CONFIG[editor.type] : null);
  const mode = $derived(editor?.item ? 'edit' : 'add');
</script>

<Modal
  open={editor !== null}
  {onClose}
  disabled={submitting}
  titleId="add-item-modal-title"
  maxWidthClass={config?.maxWidthClass ?? 'max-w-lg'}
  scrollable={config?.scrollable ?? false}
>
  {#if editor && config}
    <!-- Modal Header -->
    <div
      class="bg-primary text-primary-foreground flex shrink-0 items-center justify-between gap-3 rounded-t-2xl px-6 py-4"
    >
      <h3 id="add-item-modal-title" class="text-base font-semibold">
        {mode === 'edit' ? config.editTitle : config.title}
      </h3>
      <button
        type="button"
        onclick={onClose}
        disabled={submitting}
        aria-label="Fechar modal"
        class="hover:bg-primary-foreground/15 focus-visible:outline-primary-foreground rounded-xl p-1.5 transition disabled:opacity-50"
      >
        <X class="h-5 w-5" />
      </button>
    </div>

    <!-- Modal Body -->
    <div class={`px-6 py-5 ${config.scrollable ? 'overflow-y-auto' : ''}`}>
      <fieldset disabled={submitting}>
        {#if editor.type === 'experience'}
          <AddExperienceForm bind:draft={editor.draft} />
        {:else if editor.type === 'project'}
          <AddProjectForm bind:draft={editor.draft} item={editor.item} />
        {:else if editor.type === 'education'}
          <AddEducationForm bind:draft={editor.draft} />
        {:else if editor.type === 'skillCategory'}
          <AddSkillCategoryForm bind:draft={editor.draft} {otherSkillCategories} />
        {:else if editor.type === 'language'}
          <AddLanguageForm bind:draft={editor.draft} />
        {:else if editor.type === 'certification'}
          <AddCertificationForm bind:draft={editor.draft} />
        {/if}
      </fieldset>
    </div>

    <!-- Modal Footer -->
    <div
      class="border-border flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-6 py-4"
    >
      <Button variant="outline" size="sm" onclick={onClose} disabled={submitting}>Cancelar</Button>
      <Button size="sm" onclick={onSubmit} disabled={submitting}>
        {#if mode === 'edit'}
          <Save class="size-4" />
          {submitting ? 'Salvando…' : 'Salvar alterações'}
        {:else}
          <Plus class="size-4" />
          {submitting ? 'Adicionando…' : config.submitLabel}
        {/if}
      </Button>
    </div>
  {/if}
</Modal>
