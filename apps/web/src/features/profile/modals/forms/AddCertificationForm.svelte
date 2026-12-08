<script lang="ts">
  import { Award, BuildingComplex, Calendar, Link2 } from '@lucide/svelte';
  import type { CertificationDraft } from '../../state/mappers.js';
  import ProfileTextField from './ProfileTextField.svelte';

  interface Props {
    draft: CertificationDraft;
  }

  let { draft = $bindable<CertificationDraft>() }: Props = $props();
</script>

<div class="space-y-3">
  <ProfileTextField
    id="modal-cert-name"
    bind:value={draft.name}
    placeholder="Nome da certificação *"
    label="Nome da certificação *"
    icon={Award}
  />
  <div class="grid grid-cols-2 gap-3">
    <ProfileTextField
      id="modal-cert-issuer"
      bind:value={draft.issuer}
      placeholder="Emissor"
      label="Emissor"
      icon={BuildingComplex}
    />
    <ProfileTextField
      id="modal-cert-date"
      bind:value={draft.issueDate}
      placeholder="Ano (ex: 2024)"
      label="Ano / Data"
      icon={Calendar}
    />
  </div>
  <ProfileTextField
    id="modal-cert-url"
    bind:value={draft.url}
    placeholder="URL da credencial (opcional)"
    label="URL da credencial"
    icon={Link2}
  />
</div>
