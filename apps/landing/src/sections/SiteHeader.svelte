<script lang="ts">
  import Logo from '../parts/Logo.svelte';

  const links = [
    { href: '#como-funciona', text: 'Como funciona' },
    { href: '#duvidas', text: 'Dúvidas' }
  ];
</script>

<header class="bg-field text-white">
  <div class="container-page flex h-20 items-center gap-4">
    <a href="/" class="flex min-h-11 items-center gap-2.5 rounded-lg">
      <Logo size={36} />
      <span class="font-display text-xl font-bold tracking-[-0.03em]">Vitfolio</span>
    </a>
    <nav
      aria-label="Principal"
      class="ml-auto flex items-center gap-1 text-[0.9375rem] font-medium"
    >
      {#each links as { href, text } (href)}
        <a
          {href}
          class="flex min-h-11 items-center rounded-lg px-3 text-white/85 transition-colors hover:text-white max-sm:hidden"
        >
          {text}
        </a>
      {/each}
      <a
        href="/login"
        class="ml-2 flex min-h-11 items-center rounded-xl border border-white/50 px-4 transition-colors hover:border-white hover:bg-white/10"
      >
        Entrar
      </a>
    </nav>
  </div>
</header>
