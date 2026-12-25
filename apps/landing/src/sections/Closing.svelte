<script lang="ts">
  import InviteForm from '../parts/InviteForm.svelte';
</script>

<section id="convite" class="bg-field scroll-mt-4 pt-16 pb-16 text-white sm:pt-28 sm:pb-32">
  <div class="container-page grid gap-x-16 gap-y-10 lg:grid-cols-2 lg:items-center">
    <div class="max-w-[34rem]">
      <h2 class="section-title">Peça o seu convite</h2>
      <p class="lead mt-5 text-white/90">
        Deixe o seu e-mail. Quando o convite for liberado, ele chega por lá com o endereço para
        entrar.
      </p>
    </div>
    <div class="w-full max-w-[32rem] lg:ml-auto">
      <InviteForm id="fim" />
    </div>
  </div>
</section>
