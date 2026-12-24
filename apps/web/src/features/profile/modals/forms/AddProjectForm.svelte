<script lang="ts">
  import { CodeXml, FolderGit2, GitBranch, Globe } from '@lucide/svelte';
  import BulletListEditor from '../../editors/BulletListEditor.svelte';
  import type { Project } from '@vitfolio/shared';
  import { splitCsv, type ProjectDraft } from '../../state/mappers.js';
  import ProfileTextField from './ProfileTextField.svelte';

  interface Props {
    draft: ProjectDraft;
    /** The saved project being edited; it has fields this form does not show. */
    item?: Project | null;
  }

  let { draft = $bindable<ProjectDraft>(), item = null }: Props = $props();
</script>

<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
  <ProfileTextField
    id="modal-proj-name"
    bind:value={draft.name}
    placeholder="Nome do projeto *"
    label="Nome do projeto *"
    icon={FolderGit2}
  />
  <ProfileTextField
    id="modal-proj-stack"
    bind:value={draft.techStackText}
    placeholder="Stack (ex: TypeScript, Docker)"
    label="Stack"
    icon={CodeXml}
  />
  <ProfileTextField
    id="modal-proj-url"
    bind:value={draft.url}
    placeholder="URL demo"
    label="URL demo"
    icon={Globe}
  />
  <ProfileTextField
    id="modal-proj-repo"
    bind:value={draft.repoUrl}
    placeholder="URL repositório"
    label="URL repositório"
    icon={GitBranch}
  />
</div>

<BulletListEditor
  bind:bullets={draft.bullets}
  label="Tópicos da descrição"
  addLabel="Adicionar outro tópico"
  contentPlaceholder="Descrição do impacto técnico"
  minBullets={1}
  writing={{
    kind: 'project',
    name: draft.name,
    roleOrContext: item?.roleOrContext ?? '',
    techStack: splitCsv(draft.techStackText),
    startDate: item?.startDate ?? '',
    endDate: item?.endDate ?? '',
    isCurrent: item?.isCurrent ?? false
  }}
  onAdd={() => {
    draft.bullets = [...draft.bullets, { content: '' }];
  }}
/>
