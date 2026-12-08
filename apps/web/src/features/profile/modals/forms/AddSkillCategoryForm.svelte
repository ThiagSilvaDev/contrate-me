<script lang="ts">
  import { Wrench } from '@lucide/svelte';
  import type { SkillCategory } from '@contrate-me/shared';
  import SkillListInput from '../../editors/SkillListInput.svelte';
  import type { SkillCategoryDraft } from '../../state/mappers.js';
  import ProfileTextField from './ProfileTextField.svelte';

  interface Props {
    draft: SkillCategoryDraft;
    otherSkillCategories: readonly SkillCategory[];
  }

  let { draft = $bindable<SkillCategoryDraft>(), otherSkillCategories }: Props = $props();
  const nameId = $props.id();
</script>

<SkillListInput bind:skills={draft.skills} bind:draft={draft.skillDraft} {otherSkillCategories}>
  {#snippet nameField()}
    <ProfileTextField
      id={nameId}
      bind:value={draft.name}
      placeholder="Ex.: Backend"
      label="Nome da categoria *"
      icon={Wrench}
    />
  {/snippet}
</SkillListInput>
