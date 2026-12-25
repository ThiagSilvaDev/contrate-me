<script lang="ts">
  import AfterSending from './sections/AfterSending.svelte';
  import Closing from './sections/Closing.svelte';
  import Hero from './sections/Hero.svelte';
  import HowItWorks from './sections/HowItWorks.svelte';
  import Questions from './sections/Questions.svelte';
  import SiteFooter from './sections/SiteFooter.svelte';
  import SiteHeader from './sections/SiteHeader.svelte';
  import Sources from './sections/Sources.svelte';
</script>

<SiteHeader />
<main>
  <Hero />
  <Sources />
  <HowItWorks />
  <AfterSending />
  <Questions />
  <Closing />
</main>
<SiteFooter />
