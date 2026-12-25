<script lang="ts">
  import { itemTexts, person, roles, type Job } from '../content/example.js';
  import Marked from './Marked.svelte';

  interface Props {
    job: Job;
  }

  let { job }: Props = $props();

  const terms = $derived(job.requirements.flatMap(({ proof }) => proof));
</script>

{#snippet heading(text: string)}
  <p
    class="border-line mt-4 border-b pb-0.5 text-[1.0625rem] font-bold sm:mt-[1.125rem] sm:text-lg"
    data-line={text}
  >
    {text}
  </p>
{/snippet}

<div class="font-resume text-base leading-[1.32] sm:text-[1.0625rem]">
  <p class="text-[1.625rem] leading-tight font-bold sm:text-[1.875rem]">{person.name}</p>
  <p class="mt-0.5" data-line="headline"><Marked text={job.headline} {terms} /></p>
  <p class="text-soft mt-0.5 text-[0.9375rem]" data-line="contacts">
    {#each person.contacts as contact, index (contact)}
      {index > 0 ? ' ' : ''}<span class="whitespace-nowrap"
        >{contact}{index < person.contacts.length - 1 ? ' |' : ''}</span
      >
    {/each}
  </p>

  {@render heading('Resumo Profissional')}
  <p class="mt-1.5" data-line="summary"><Marked text={job.summary} {terms} /></p>

  {@render heading('Experiência Profissional')}
  {#each roles as role (role.id)}
    <div class="mt-2">
      <p class="font-bold" data-line={role.id}>{role.role} | {role.company}</p>
      <p class="text-soft" data-line={`${role.id}-period`}>{role.period}</p>
      <ul class="mt-0.5 space-y-0.5">
        {#each job.items[role.id] ?? [] as { id } (id)}
          <li class="flex gap-2 pl-1" data-line={id}>
            <span aria-hidden="true">•</span>
            <span><Marked text={itemTexts(job, id).written} {terms} /></span>
          </li>
        {/each}
      </ul>
    </div>
  {/each}

  {@render heading('Habilidades')}
  <p class="mt-1.5" data-line="tools">
    <strong>Ferramentas:</strong>
    <Marked text={person.tools} {terms} />
  </p>
  <p data-line="languages"><strong>Idiomas:</strong> {person.languages}</p>

  {@render heading('Formação Acadêmica')}
  <p class="mt-1.5 font-bold" data-line="course">{person.course}</p>
  <p class="text-soft" data-line="school">{person.school}</p>
</div>
