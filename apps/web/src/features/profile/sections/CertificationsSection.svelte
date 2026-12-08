<script lang="ts">
  import { Calendar, Link2 } from '@lucide/svelte';
  import type { FullProfile } from '@contrate-me/shared';
  import ExternalLink from '../editors/ExternalLink.svelte';
  import ProfileItemRow from '../editors/ProfileItemRow.svelte';
  import ProfileSectionShell from '../editors/ProfileSectionShell.svelte';

  type CertificationItem = FullProfile['certifications'][number];

  interface Props {
    certifications: FullProfile['certifications'];
    onAdd: () => void;
    onEdit: (cert: CertificationItem) => void;
    onDelete: (cert: CertificationItem) => void;
  }

  let { certifications, onAdd, onEdit, onDelete }: Props = $props();
</script>

<ProfileSectionShell
  id="section-certifications"
  title="Certificações"
  subtitle="Credenciais técnicas e certificações relevantes."
  count={certifications.length}
  addLabel="Adicionar certificação"
  {onAdd}
  isEmpty={certifications.length === 0}
  emptyTitle="Nenhuma certificação cadastrada ainda."
  emptyDescription="Adicione certificações técnicas, licenças ou credenciais relevantes para sua área."
>
  {#if certifications.length > 0}
    <ul class="divide-border divide-y" aria-label="Certificações">
      {#each certifications as cert (cert.id)}
        <ProfileItemRow
          title={cert.name || 'Certificação'}
          subtitle={cert.issuer}
          noun="certificação"
          onEdit={() => onEdit(cert)}
          onDelete={() => onDelete(cert)}
        >
          {#snippet meta()}
            {#if cert.issueDate}
              <span class="inline-flex items-center gap-1">
                <Calendar class="size-3.5 shrink-0" aria-hidden="true" />
                {cert.issueDate}
              </span>
            {/if}
            <ExternalLink url={cert.url} icon={Link2} label="Ver credencial" />
          {/snippet}
        </ProfileItemRow>
      {/each}
    </ul>
  {/if}
</ProfileSectionShell>
