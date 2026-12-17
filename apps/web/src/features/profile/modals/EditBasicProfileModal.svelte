<script lang="ts">
  import {
    Briefcase,
    FileText,
    GitBranch,
    Globe,
    Link2,
    Mail,
    MapPin,
    Phone,
    Save,
    UserRound,
    X
  } from '@lucide/svelte';
  import { MAX_PROFILE_SUMMARY_LENGTH, type ProfileInput } from '@contrate-me/shared';
  import Modal from '$lib/components/composed/Modal.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import ProfileTextField from './forms/ProfileTextField.svelte';

  interface Props {
    open: boolean;
    submitting: boolean;
    draft: ProfileInput;
    onClose: () => void;
    onSubmit: () => void;
  }

  let { open, submitting, draft = $bindable<ProfileInput>(), onClose, onSubmit }: Props = $props();
</script>

<Modal
  {open}
  {onClose}
  disabled={submitting}
  titleId="edit-basic-profile-modal-title"
  maxWidthClass="max-w-2xl"
  scrollable
>
  <div
    class="bg-primary text-primary-foreground flex shrink-0 items-center justify-between gap-3 rounded-t-2xl px-6 py-4"
  >
    <h3 id="edit-basic-profile-modal-title" class="text-base font-semibold">
      Editar Dados Pessoais & Resumo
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

  <div class="overflow-y-auto px-6 py-5">
    <fieldset disabled={submitting}>
      <div class="grid grid-cols-2 gap-4">
        <ProfileTextField
          id="modal-fullName"
          bind:value={draft.fullName}
          label="Nome completo *"
          icon={UserRound}
        />
        <ProfileTextField
          id="modal-headline"
          bind:value={draft.headline}
          label="Título / Headline"
          icon={Briefcase}
        />
        <ProfileTextField id="modal-email" bind:value={draft.email} label="E-mail" icon={Mail} />
        <ProfileTextField id="modal-phone" bind:value={draft.phone} label="Telefone" icon={Phone} />
        <ProfileTextField
          id="modal-location"
          bind:value={draft.location}
          placeholder="São Paulo, SP"
          label="Localização"
          icon={MapPin}
        />
        <ProfileTextField
          id="modal-linkedin"
          bind:value={draft.linkedinUrl}
          placeholder="https://linkedin.com/in/..."
          label="LinkedIn URL"
          icon={Link2}
        />
        <ProfileTextField
          id="modal-github"
          bind:value={draft.githubUrl}
          placeholder="https://github.com/..."
          label="GitHub URL"
          icon={GitBranch}
        />
        <ProfileTextField
          id="modal-portfolio"
          bind:value={draft.portfolioUrl}
          placeholder="https://..."
          label="Portfólio / Site"
          icon={Globe}
        />
      </div>

      <div class="mt-4">
        <div class="flex items-center justify-between">
          <Label
            class="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
            for="modal-summary"
          >
            <FileText class="size-3.5" aria-hidden="true" />
            Resumo Profissional Base
          </Label>
          <span class="text-muted-foreground text-[11px]">
            {draft.summary.length} / {MAX_PROFILE_SUMMARY_LENGTH}
          </span>
        </div>
        <Textarea
          id="modal-summary"
          rows={3}
          maxlength={MAX_PROFILE_SUMMARY_LENGTH}
          bind:value={draft.summary}
          autosize
          class="mt-1"
          placeholder="Breve resumo das suas principais forças, área de atuação e resultados..."
        />
      </div>
    </fieldset>
  </div>

  <div
    class="border-border flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-6 py-4"
  >
    <Button variant="outline" size="sm" onclick={onClose} disabled={submitting}>Cancelar</Button>
    <Button size="sm" onclick={onSubmit} disabled={submitting}>
      <Save class="size-4" />
      {submitting ? 'Salvando...' : 'Salvar Alterações'}
    </Button>
  </div>
</Modal>
