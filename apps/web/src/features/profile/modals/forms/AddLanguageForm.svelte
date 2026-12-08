<script lang="ts">
  import { BadgeCheck, Languages } from '@lucide/svelte';
  import type { LanguageDraft } from '../../state/mappers.js';
  import ProfileTextField from './ProfileTextField.svelte';

  interface Props {
    draft: LanguageDraft;
  }

  let { draft = $bindable<LanguageDraft>() }: Props = $props();
</script>

<div class="grid grid-cols-2 gap-3">
  <ProfileTextField
    id="modal-lang-name"
    bind:value={draft.name}
    placeholder="Idioma (ex: Inglês) *"
    label="Idioma *"
    icon={Languages}
  />
  <ProfileTextField
    id="modal-lang-proficiency"
    bind:value={draft.proficiency}
    placeholder="Nível (ex: Avançado C1) *"
    label="Nível / Proficiência *"
    icon={BadgeCheck}
  />
</div>
