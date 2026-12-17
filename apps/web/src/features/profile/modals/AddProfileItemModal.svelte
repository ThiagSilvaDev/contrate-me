<script lang="ts">
  import { Plus, Save, X } from '@lucide/svelte';
  import type { SkillCategory } from '@contrate-me/shared';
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
      title: 'Nova Experiência Profissional',
      editTitle: 'Editar Experiência Profissional',
      submitLabel: 'Adicionar Experiência',
      maxWidthClass: 'max-w-2xl',
      scrollable: true
    },
    project: {
      title: 'Novo Projeto',
      editTitle: 'Editar Projeto',
      submitLabel: 'Adicionar Projeto',
      maxWidthClass: 'max-w-2xl',
      scrollable: true
    },
    education: {
      title: 'Nova Formação Acadêmica',
      editTitle: 'Editar Formação Acadêmica',
      submitLabel: 'Adicionar Formação',
      maxWidthClass: 'max-w-2xl',
      scrollable: false
    },
    skillCategory: {
      title: 'Nova Categoria de Habilidades',
      editTitle: 'Editar Categoria de Habilidades',
      submitLabel: 'Adicionar Categoria',
      maxWidthClass: 'max-w-2xl',
      scrollable: false
    },
    language: {
      title: 'Novo Idioma',
      editTitle: 'Editar Idioma',
      submitLabel: 'Adicionar Idioma',
      maxWidthClass: 'max-w-lg',
      scrollable: false
    },
    certification: {
      title: 'Nova Certificação',
      editTitle: 'Editar Certificação',
      submitLabel: 'Adicionar Certificação',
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
          <AddProjectForm bind:draft={editor.draft} />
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
          {submitting ? 'Salvando...' : 'Salvar Alterações'}
        {:else}
          <Plus class="size-4" />
          {submitting ? 'Adicionando...' : config.submitLabel}
        {/if}
      </Button>
    </div>
  {/if}
</Modal>
