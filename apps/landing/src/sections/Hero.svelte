<script lang="ts">
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import CircleX from '@lucide/svelte/icons/circle-x';
  import { jobs } from '../content/example.js';
  import InviteForm from '../parts/InviteForm.svelte';
  import ResumeSheet from '../parts/ResumeSheet.svelte';
</script>

<section class="hero text-white">
  <div
    class="container-page grid gap-x-12 gap-y-14 pt-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.22fr)] lg:pt-10 xl:gap-x-20"
  >
    <div class="lg:sticky lg:top-8 lg:self-start lg:pt-10">
      <h1
        class="font-display text-[clamp(2.25rem,1.1rem+5vw,3.75rem)] leading-[1.04] font-extrabold tracking-[-0.035em] lg:text-[clamp(2.75rem,0.6rem+3.6vw,3.625rem)]"
      >
        Um currículo sob medida para cada vaga, sem inventar nada.
      </h1>
      <p class="lead mt-6 max-w-[34rem] text-white/90">
        Cole o texto da vaga, e a IA adapta o seu currículo para ela usando só o que está no seu
        perfil. Você revisa tudo e baixa em Word ou PDF.
      </p>
      <div class="mt-9 max-w-[30rem]">
        <InviteForm id="inicio" />
      </div>
    </div>

    <figure class="demo min-w-0" data-resume-demo>
      <fieldset class="min-w-0">
        <legend class="mb-3 text-[0.9375rem] font-medium text-white/85">
          Escolha a vaga e veja o currículo mudar
        </legend>
        <div class="flex gap-1">
          {#each jobs as job, index (job.id)}
            <label
              class="has-checked:text-ink flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-t-xl bg-white/12 px-1.5 text-[clamp(0.8125rem,4vw,0.9375rem)] font-semibold text-white transition-colors select-none hover:bg-white/20 has-checked:bg-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white sm:flex-none sm:px-5"
            >
              <input
                type="radio"
                name="vaga"
                value={job.id}
                checked={index === 0}
                autocomplete="off"
                class="sr-only"
              />
              {job.tab}
            </label>
          {/each}
        </div>
      </fieldset>

      <div
        class="sheets text-ink rounded-b-lg bg-white shadow-[0_24px_48px_-20px_rgb(4_47_46/0.55),0_2px_8px_rgb(4_47_46/0.2)] sm:rounded-tr-lg"
      >
        {#each jobs as job (job.id)}
          <div data-job={job.id}>
            <div class="border-line border-b px-5 py-4 sm:px-9">
              <p class="text-soft text-sm">
                A vaga de <span class="text-ink font-semibold">{job.title}</span> pede
              </p>
              <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-medium">
                {#each job.requirements as { name, proof } (name)}
                  <li class={['flex items-center gap-1.5', proof.length ? '' : 'text-refused']}>
                    {#if proof.length}
                      <CircleCheck class="text-brand size-4 shrink-0" aria-hidden="true" />
                      {name}
                    {:else}
                      <CircleX class="size-4 shrink-0" aria-hidden="true" />
                      {name}, sem evidência no perfil
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
            <div class="px-5 pt-6 pb-8 sm:px-9 sm:pt-8 sm:pb-10">
              <ResumeSheet {job} />
            </div>
          </div>
        {/each}
      </div>
      <figcaption class="text-soft mt-6 text-sm">
        Marcado: o que a vaga pede e o perfil comprova. Pessoa, empresas e vagas fictícias.
      </figcaption>
    </figure>
  </div>
</section>
