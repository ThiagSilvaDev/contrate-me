<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import { Briefcase, BuildingComplex, Calendar } from '@lucide/svelte';
  import BulletListEditor from '../../editors/BulletListEditor.svelte';
  import type { ExperienceDraft } from '../../state/mappers.js';
  import ProfileTextField from './ProfileTextField.svelte';

  interface Props {
    draft: ExperienceDraft;
  }

  let { draft = $bindable<ExperienceDraft>() }: Props = $props();
</script>

<div class="space-y-3">
  <div class="grid grid-cols-2 gap-3">
    <ProfileTextField
      id="modal-exp-role"
      bind:value={draft.role}
      placeholder="Cargo *"
      label="Cargo *"
      icon={Briefcase}
    />
    <ProfileTextField
      id="modal-exp-company"
      bind:value={draft.company}
      placeholder="Empresa *"
      label="Empresa *"
      icon={BuildingComplex}
    />
  </div>
  <ProfileTextField
    id="modal-exp-subtitle"
    bind:value={draft.subtitle}
    label="Subtítulo (opcional)"
    icon={Briefcase}
    maxlength={160}
  />
  <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
    <ProfileTextField
      id="modal-exp-start"
      bind:value={draft.startDate}
      placeholder="Ex.: Mar 2023"
      label="Início *"
      icon={Calendar}
    />
    <ProfileTextField
      id="modal-exp-end"
      bind:value={draft.endDate}
      disabled={draft.isCurrent}
      placeholder="Ex.: Dez 2024"
      label="Fim"
      icon={Calendar}
    />
    <div class="col-span-2 flex items-end sm:col-span-1 sm:pb-2">
      <label class="text-muted-foreground flex items-center gap-2 text-xs font-medium">
        <Checkbox
          bind:checked={draft.isCurrent}
          onCheckedChange={(checked) => {
            if (checked) draft.endDate = '';
          }}
        />
        Emprego atual
      </label>
    </div>
  </div>
</div>

<BulletListEditor
  bind:bullets={draft.bullets}
  label="Tópicos de realizações"
  addLabel="Adicionar outro tópico"
  contentPlaceholder="Realização ou resultado…"
  minBullets={1}
  writing={{
    kind: 'experience',
    role: draft.role,
    company: draft.company,
    subtitle: draft.subtitle,
    startDate: draft.startDate,
    endDate: draft.endDate,
    isCurrent: draft.isCurrent
  }}
  onAdd={() => {
    draft.bullets = [...draft.bullets, { content: '' }];
  }}
/>
