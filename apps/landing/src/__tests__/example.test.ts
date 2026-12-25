import { describe, expect, it } from 'vitest';
import { itemTexts, jobs, mainJob, person, provenAt, roles } from '../content/example.js';

const profile = [
  person.tools,
  person.languages,
  person.course,
  ...roles.flatMap(({ role, company, items }) => [role, company, ...items.map(({ text }) => text)])
].join(' ');

/**
 * The words of a text that carry a fact, as their first letters, so "relatório" and
 * "relatórios" are the same; and its numbers. Short words only join the others.
 */
function facts(text: string): string[] {
  const words = text.toLowerCase().match(/\p{L}{4,}|\d+/gu) ?? [];
  return words.map((word) => word.slice(0, 6));
}

const missingFrom = (source: string, text: string) => {
  const known = new Set(facts(source));
  return facts(text).filter((fact) => !known.has(fact));
};

describe.each(jobs)('the sample résumé for $title', (job) => {
  const items = Object.entries(job.items).flatMap(([roleId, list]) =>
    list.map(({ id }) => ({ roleId, id }))
  );
  const texts = items.map(({ id }) => itemTexts(job, id));
  const resume = [job.headline, job.summary, person.tools, ...texts.map((text) => text.written)];

  it('keeps each item in its own role, once', () => {
    for (const { roleId, id } of items) {
      const role = roles.find((candidate) => candidate.id === roleId);
      expect(role?.items.map((item) => item.id)).toContain(id);
    }
    expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
  });

  it('says in each item only what the same item of the profile says', () => {
    for (const { own, written } of texts) expect(missingFrom(own, written)).toEqual([]);
  });

  it('says in the headline and in the summary only what the profile says', () => {
    expect(missingFrom(`${profile} experiência`, `${job.headline} ${job.summary}`)).toEqual([]);
    // Longer ones are cut by the app.
    expect(job.headline.length).toBeLessThanOrEqual(120);
  });

  it('shows the proof of each requirement, and nowhere the one the profile does not have', () => {
    const text = resume.join(' ').toLowerCase();
    expect(job.requirements.filter(({ proof }) => proof.length === 0)).toHaveLength(1);
    for (const { name, proof } of job.requirements) {
      for (const words of proof) expect(text).toContain(words.toLowerCase());
      if (proof.length === 0) expect(`${text} ${profile}`).not.toContain(name);
    }
  });
});

it('finds where the profile proves what the main job asks for', () => {
  expect(mainJob.requirements.map(provenAt)).toEqual([
    'Rede Lume',
    'Rota Norte',
    'Rede Lume',
    undefined
  ]);
});
