<script lang="ts">
  import { FileUp } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { missingForApplications, type ProfileReadiness } from '$lib/readiness.js';
  import { router } from '$lib/router.svelte.js';
  import { profilePath } from '../../profile/state/section-slugs.js';

  interface Props {
    readiness: ProfileReadiness;
    /** A job text waits here for the profile. */
    hasJob: boolean;
  }

  let { readiness, hasJob }: Props = $props();

  const formPath = $derived(
    profilePath(readiness.hasBasicIdentity ? 'section-experiences' : 'section-basic')
  );
</script>

<!-- Stands in for the job field, which has no use until there is something to adapt. -->
<section class="space-y-6 text-center" aria-labelledby="profile-needed">
  <div class="space-y-2">
    <h2
      id="profile-needed"
      class="font-display text-foreground text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
    >
      Antes da vaga, conte sua experiência
    </h2>
    <p class="text-muted-foreground mx-auto max-w-md text-[15px] text-pretty">
      A IA adapta o que está no seu Perfil mestre e não inventa nada.
      {missingForApplications(readiness)}.
    </p>
    {#if hasJob}
      <p class="text-foreground text-[15px]">A vaga que você colou está guardada aqui.</p>
    {/if}
  </div>
  <div class="flex flex-wrap justify-center gap-2">
    <Button size="lg" class="h-10 px-4" onclick={() => void router.navigate('/profile/import')}>
      <FileUp aria-hidden="true" />
      Importar currículo
    </Button>
    <Button
      size="lg"
      variant="outline"
      class="h-10 px-4"
      onclick={() => void router.navigate(formPath)}
    >
      Preencher à mão
    </Button>
  </div>
</section>
