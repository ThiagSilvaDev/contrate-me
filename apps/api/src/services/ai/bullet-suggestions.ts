import { z } from 'zod';
import {
  lintResumeText,
  MAX_BULLET_CONTENT_LENGTH,
  MAX_NEW_BULLET_SUGGESTIONS,
  MAX_WRITING_QUESTIONS,
  MAX_WRITING_QUESTION_LENGTH,
  normalizeLookupKey,
  normalizeProposalText,
  type BulletSuggestion,
  type BulletSuggestions,
  type ImproveBulletsInput,
  type WritingQuestion
} from '@vitfolio/shared';
import { containsTerm, namesUnstatedTerm, type RewriteRejection } from './evidence-guard.js';
import { isOrdinaryWord, KNOWN_TOOL_TERMS, mentionsTool, withToolNames } from './known-tools.js';
import { unstatedQuantities, type StatedPeriod } from './stated-quantities.js';
import { periodMonths } from './timeline.js';

const text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() ?? '');

/** What the model returns; keys and facts are checked in code. */
export const bulletSuggestionsSchema = z.object({
  suggestions: z.array(z.object({ key: text, text, reason: text })).default([]),
  questions: z.array(z.object({ question: text, why: text })).default([])
});

export type RawBulletSuggestions = z.infer<typeof bulletSuggestionsSchema>;

interface StatedFacts {
  /** Everything the person states about the record: the only source of a suggestion's facts. */
  texts: string[];
  period: StatedPeriod;
}

/** `now` ends the period of a current job; without it, such a job has no length. */
function statedFacts({ record, notes, answers }: ImproveBulletsInput, now?: Date): StatedFacts {
  const { kind: _kind, bullets, startDate, endDate, isCurrent, ...fields } = record;
  return {
    texts: [
      ...Object.values(fields).flat(),
      ...bullets.map(({ content }) => content),
      notes,
      // The question is the model's own text, so it proves nothing.
      ...answers.map(({ answer }) => answer)
    ].filter(Boolean),
    period: {
      dates: [startDate, endDate],
      months: periodMonths({ startDate, endDate, isCurrent }, now)
    }
  };
}

/** Never a fact, whoever wrote them: "X%", "NN %", "??", "###". */
const BLANK = /(?<![\p{L}\p{N}])[xyzn]+\s?%|\?{2,}|#{2,}/giu;
/** Blanks that may also be real text ("List<T>", "__init__"), so the source decides. */
const MARKED_BLANK =
  /\[[^\]\n]{0,40}\]|\{[^}\n]{0,40}\}|<\p{L}(?:[^>\n]{0,38}\S)?>|[\p{L}\p{N}_]*_{2,}[\p{L}\p{N}_]*/gu;
/** Letters in the place of a figure: "X", "XX", "Xx", "NN". A hyphen after it makes a word: "X-ray". */
const LETTER_BLANK =
  /(?<![\p{L}\p{N}])(?:[XNY]|[xn](?=\s+\p{L})|[Xx]{2,}|[Nn]{2,}|[Yy]{2,}|[Zz]{2,})(?![\p{L}\p{N}]|-\p{L})/gu;

/**
 * Whether the person wrote the letter as part of a name. The word before it must be the same
 * ("Fintech X", "século XX"), so "Atendeu X clientes" is still a blank in a record of "Fintech X".
 */
function isLetterName(text: string, start: number, letter: string, { texts }: StatedFacts) {
  const before = text.slice(0, start);
  // "3 x por semana" and "raio X" are ordinary words.
  if (/(?:\d|(?<!\p{L})raios?)[\s-]*$/iu.test(before)) return true;
  const previous = /[\p{L}\p{N}]+[^\p{L}\p{N}]{1,3}$/u.exec(before)?.[0];
  if (previous && texts.some((fact) => containsTerm(fact, previous + letter))) return true;
  // A name that starts with the letter ("X", "Y Combinator") needs a place word before it.
  return (
    /(?<!\p{L})(?:n[ao]|d[ao]|à|ao|pel[ao]|at|the)\s+$/iu.test(before) &&
    texts.some((fact) => new RegExp(`^${letter}(?![\\p{L}\\p{N}])`, 'u').test(fact.trim()))
  );
}

function placeholders(text: string, facts: StatedFacts): string[] {
  const stated = normalizeLookupKey(facts.texts.join('\n'));
  const rest = text.replace(BLANK, (blank) => ' '.repeat(blank.length));
  return [
    ...(text.match(BLANK) ?? []),
    ...(rest.match(MARKED_BLANK) ?? []).filter(
      (blank) => !stated.includes(normalizeLookupKey(blank))
    ),
    ...[...rest.matchAll(LETTER_BLANK)]
      .filter(({ 0: letter, index }) => !isLetterName(rest, index, letter, facts))
      .map(([letter]) => letter)
  ];
}

/** Reasons why the sources do not support a text; none when it may reach the person. */
function unsupported(
  id: string,
  value: string,
  facts: StatedFacts,
  knownTerms: readonly string[]
): RewriteRejection[] {
  const stated = withToolNames(facts.texts.join('\n'));
  const numbers = [
    ...new Set([
      ...unstatedQuantities(value, facts.texts, facts.period),
      ...placeholders(value, facts)
    ])
  ];
  const terms = [...new Set([...knownTerms, ...KNOWN_TOOL_TERMS])].filter(
    (term) =>
      namesUnstatedTerm(value, term, stated) &&
      !mentionsTool(stated, term) &&
      !isOrdinaryWord(value, term)
  );
  return [
    ...(numbers.length ? [{ id, reason: 'number' as const, values: numbers }] : []),
    ...(terms.length ? [{ id, reason: 'term' as const, values: terms }] : []),
    ...(value.length > MAX_BULLET_CONTENT_LENGTH
      ? [{ id, reason: 'length' as const, limit: MAX_BULLET_CONTENT_LENGTH }]
      : [])
  ];
}

const same = normalizeProposalText;

/**
 * Splits a model answer into the suggestions the stated facts support and the reasons for
 * discarding the others. `knownTerms` are the profile's skills and technologies (see
 * `collectKnownTerms`); with the curated `KNOWN_TOOLS`, naming one that this record does not
 * mention is an invented fact. A reason that fails the same check is left blank.
 * Suggestions with an unknown key, no text or no change are left out without a reason.
 */
export function checkBulletSuggestions(
  raw: RawBulletSuggestions,
  input: ImproveBulletsInput,
  knownTerms: string[],
  now?: Date
): { suggestions: BulletSuggestion[]; rejections: RewriteRejection[] } {
  const facts = statedFacts(input, now);
  const { bullets } = input.record;
  const keys = new Set(bullets.map(({ key }) => key));
  // Repeating a bullet the record has, or another suggestion, helps nobody.
  const seen = new Set(bullets.map(({ content }) => same(content)));
  const suggestions: BulletSuggestion[] = [];
  const rejections: RewriteRejection[] = [];

  for (const { key, text: value, reason } of raw.suggestions) {
    if (!value || seen.has(same(value))) continue;
    if (key && !keys.delete(key)) continue;
    const id = key || `new bullet "${value.slice(0, 60)}"`;
    const problems = unsupported(id, value, facts, knownTerms);
    if (problems.length) {
      rejections.push(...problems);
      continue;
    }
    seen.add(same(value));
    suggestions.push({
      ...(key ? { bulletKey: key } : {}),
      text: value,
      reason: unsupported(id, reason, facts, knownTerms).length ? '' : reason
    });
  }
  return { suggestions, rejections };
}

/**
 * Neutral questions only: one that names a figure or a skill nobody stated presumes the
 * answer. Questions already answered are not asked again.
 */
function checkQuestions(
  raw: RawBulletSuggestions,
  input: ImproveBulletsInput,
  knownTerms: string[],
  now: Date
): WritingQuestion[] {
  const facts = statedFacts(input, now);
  const neutral = (value: string) => !unsupported('question', value, facts, knownTerms).length;
  const seen = new Set(input.answers.map(({ question }) => normalizeLookupKey(question)));
  const kept: WritingQuestion[] = [];
  for (const { question, why } of raw.questions) {
    const key = normalizeLookupKey(question);
    if (!question || question.length > MAX_WRITING_QUESTION_LENGTH || seen.has(key)) continue;
    seen.add(key);
    if (neutral(question)) kept.push({ question, why: neutral(why) ? why : '' });
  }
  return kept.slice(0, MAX_WRITING_QUESTIONS);
}

/** Style warnings about accepted suggestions, for a retry that happens anyway. */
export function styleNotes(suggestions: BulletSuggestion[]): string[] {
  return suggestions.flatMap(({ bulletKey, text: value }) =>
    lintResumeText(value, {
      itemId: bulletKey ?? `new bullet "${value.slice(0, 60)}"`,
      kind: 'bullet'
    })
      // A short bullet may be all there is to say: asking for more invites invention.
      .filter(({ code }) => code !== 'bullet-too-short')
      .map(({ itemId, message }) => `${itemId}: ${message}`)
  );
}

/**
 * What reaches the person: the supported suggestions, rewrites first in the record's order.
 * After a retry (`previous` is the first answer), its rewrites replace the first ones and
 * the first ones it left out stay. New bullets have no key to match, so those of both
 * answers stay, the retry's first, without repeated texts.
 */
export function bulletSuggestions(
  data: RawBulletSuggestions,
  previous: RawBulletSuggestions | undefined,
  input: ImproveBulletsInput,
  knownTerms: string[],
  now: Date
): BulletSuggestions {
  const accepted = (raw: RawBulletSuggestions) =>
    checkBulletSuggestions(raw, input, knownTerms, now).suggestions;
  const latest = accepted(data);
  const first = previous ? accepted(previous) : [];
  const isNew = ({ bulletKey }: BulletSuggestion) => bulletKey === undefined;
  const rewrites = new Map(
    [...first, ...latest].filter((item) => !isNew(item)).map((item) => [item.bulletKey, item])
  );
  // The two answers often repeat a bullet with another case or without the final period.
  const loose = ({ text: value }: BulletSuggestion) =>
    normalizeLookupKey(value).replace(/[.;]+$/, '');
  const texts = new Set([...rewrites.values()].map(loose));
  const added = [...latest, ...first].filter((item) => {
    if (!isNew(item) || texts.has(loose(item))) return false;
    texts.add(loose(item));
    return true;
  });
  const questions = checkQuestions(data, input, knownTerms, now);
  return {
    suggestions: [
      ...input.record.bullets.flatMap(({ key }) => rewrites.get(key) ?? []),
      ...added.slice(0, MAX_NEW_BULLET_SUGGESTIONS)
    ],
    questions:
      questions.length || !previous ? questions : checkQuestions(previous, input, knownTerms, now)
  };
}
