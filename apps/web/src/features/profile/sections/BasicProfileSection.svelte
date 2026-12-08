<script lang="ts">
  import {
    Briefcase,
    GitBranch,
    Globe,
    Link2,
    Mail,
    MapPin,
    Phone,
    UserRound
  } from '@lucide/svelte';
  import type { ProfileInput } from '@contrate-me/shared';
  import ExternalLink from '../editors/ExternalLink.svelte';
  import ProfileSectionShell from '../editors/ProfileSectionShell.svelte';

  interface Props {
    basic: ProfileInput;
    onEdit: () => void;
  }

  let { basic, onEdit }: Props = $props();

  const fields = $derived([
    { label: 'Nome completo', value: basic.fullName, icon: UserRound },
    { label: 'Título / Headline', value: basic.headline, icon: Briefcase },
    { label: 'E-mail', value: basic.email, icon: Mail, href: `mailto:${basic.email}` },
    { label: 'Telefone', value: basic.phone, icon: Phone },
    { label: 'Localização', value: basic.location, icon: MapPin }
  ]);

  const links = $derived([
    { label: 'LinkedIn', value: basic.linkedinUrl, icon: Link2 },
    { label: 'GitHub', value: basic.githubUrl, icon: GitBranch },
    { label: 'Portfólio / Site', value: basic.portfolioUrl, icon: Globe }
  ]);
</script>

{#snippet empty()}
  <span class="text-muted-foreground italic">Não informado</span>
{/snippet}

<ProfileSectionShell
  id="section-basic"
  title="Dados Pessoais & Resumo"
  subtitle="Informações de contato, links e resumo profissional base usados no cabeçalho do currículo."
  editLabel="Editar Dados Pessoais & Resumo"
  {onEdit}
>
  <dl class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
    {#each fields as field (field.label)}
      {@const Icon = field.icon}
      <div class="min-w-0">
        <dt class="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
          <Icon class="size-3.5 shrink-0" aria-hidden="true" />
          {field.label}
        </dt>
        <dd class="text-foreground mt-1 text-sm wrap-break-word">
          {#if !field.value}
            {@render empty()}
          {:else if field.href}
            <a href={field.href} class="hover:text-primary underline-offset-2 hover:underline">
              {field.value}
            </a>
          {:else}
            {field.value}
          {/if}
        </dd>
      </div>
    {/each}
    {#each links as link (link.label)}
      <div class="min-w-0">
        <dt class="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
          <link.icon class="size-3.5 shrink-0" aria-hidden="true" />
          {link.label}
        </dt>
        <dd class="text-foreground mt-1 min-w-0 text-sm">
          {#if link.value}
            <ExternalLink url={link.value} class="text-foreground text-sm" />
          {:else}
            {@render empty()}
          {/if}
        </dd>
      </div>
    {/each}
  </dl>

  <div class="border-border border-t pt-4">
    <h4 class="text-muted-foreground text-xs font-medium">Resumo profissional base</h4>
    {#if basic.summary}
      <p class="text-foreground/90 mt-1.5 text-sm leading-relaxed whitespace-pre-line">
        {basic.summary}
      </p>
    {:else}
      <p class="mt-1.5 text-sm">{@render empty()}</p>
    {/if}
  </div>
</ProfileSectionShell>
