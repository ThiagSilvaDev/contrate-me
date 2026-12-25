<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import { questions } from '../content/questions.js';
</script>

<section id="duvidas" class="bg-canvas scroll-mt-4 py-16 sm:py-28 lg:py-32">
  <div
    class="container-page grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start"
  >
    <h2 class="section-title">Dúvidas</h2>
    <div class="divide-line border-line divide-y border-y">
      {#each questions as { question, answer }, index (question)}
        <details class="group" name="duvidas" open={index === 0}>
          <summary
            class="font-display flex cursor-pointer list-none items-start justify-between gap-6 rounded-lg py-5 text-lg leading-snug font-bold tracking-[-0.015em] sm:py-6 sm:text-xl [&::-webkit-details-marker]:hidden"
          >
            {question}
            <Plus
              class="text-brand mt-0.5 size-6 shrink-0 transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <p class="text-soft max-w-[42rem] pb-6 text-[1.0625rem] leading-relaxed sm:pr-12">
            {answer}
          </p>
        </details>
      {/each}
    </div>
  </div>
</section>
