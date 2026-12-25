<script lang="ts">
  import Logo from '../parts/Logo.svelte';
</script>

<footer class="bg-field text-white">
  <div class="container-page">
    <div
      class="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-t border-white/20 py-8 text-sm text-white/80"
    >
      <p class="flex items-center gap-2.5">
        <Logo size={28} />
        <span>
          <strong class="font-semibold text-white">Vitfolio</strong>
          Currículos sob medida para cada vaga
        </span>
      </p>
      <a
        href="/login"
        class="flex min-h-11 items-center rounded-lg font-medium text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white"
      >
        Já tem convite? Entrar
      </a>
    </div>
  </div>
</footer>
