<script lang="ts">
  import PageHeader from '../layout/PageHeader.svelte';
  import CvImport from '../features/profile/import/CvImport.svelte';
  import { router } from '../lib/router.svelte.js';
  import { toast } from '../lib/toast.svelte.js';
</script>

<div class="mx-auto max-w-3xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
  <div class="mb-6">
    <PageHeader
      title="Importar currículo"
      description="Aproveite o currículo que você já tem para preencher o Perfil mestre."
    />
  </div>
  <CvImport
    onDone={() => {
      void router.navigate('/profile');
      toast.success('Currículo importado para o seu perfil!');
    }}
    onCancel={() => void router.navigate('/profile')}
  />
</div>
