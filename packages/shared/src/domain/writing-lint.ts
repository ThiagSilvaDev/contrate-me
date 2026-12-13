import type { BulletProposal, TailoringPlan } from '../schemas/application.js';
import { normalizeSearchText } from './formatting.js';
import { resolveProposalText } from './proposal.js';
import { BANNED_PHRASES } from './writing-style.js';

/**
 * Deterministic writing lint for the review screen. It only warns: nothing here blocks
 * saving or exporting, and no model is called. Heuristics stay conservative, so a warning
 * is a hint for the user to read the text again, not a verdict.
 */

/** Bullets above this many words drift past the 15–25 words the prompts ask for. */
export const LINT_BULLET_MAX_WORDS = 30;
/** Bullets above this many characters wrap to a third line in the résumé layout. */
export const LINT_BULLET_MAX_CHARS = 220;
/** Bullets below this many words rarely say what was done and with what result. */
export const LINT_BULLET_MIN_WORDS = 6;
/** A summary word (outside stop words) repeated this many times reads as filler. */
export const LINT_SUMMARY_REPEAT_COUNT = 3;

export type WritingLintCode =
  | 'cliche'
  | 'bullet-too-long'
  | 'bullet-too-short'
  | 'weak-opening'
  | 'repeated-opening'
  | 'first-person'
  | 'repeated-word';

export type WritingLintKind = 'headline' | 'summary' | 'bullet';

export interface WritingLintWarning {
  code: WritingLintCode;
  /** Plan item id: `headline`, `summary` or the bullet id. */
  itemId: string;
  /** pt-BR message for the review screen. */
  message: string;
}

export interface WritingLintContext {
  itemId: string;
  kind: WritingLintKind;
}

const WORD = /[\p{L}\p{N}]+/gu;
const BANNED = [...BANNED_PHRASES.pt, ...BANNED_PHRASES.en];

// Openings that describe a role or a person instead of an action.
const WEAK_OPENINGS = new Set([
  'eu',
  'meu',
  'minha',
  'meus',
  'minhas',
  'my',
  'responsavel',
  'responsible'
]);
// Normalized (accent-free, lowercase) first-person pronouns; uppercase "I" is checked apart.
const FIRST_PERSON = new Set([
  'eu',
  'meu',
  'minha',
  'meus',
  'minhas',
  'mim',
  'comigo',
  'my',
  'me',
  'mine',
  'myself'
]);
const STOP_WORDS = new Set([
  'para',
  'sobre',
  'entre',
  'desde',
  'como',
  'mais',
  'anos',
  'with',
  'from',
  'that',
  'years',
  'their',
  'into'
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const bannedPatterns = BANNED.map((phrase) => {
  const normalized = normalizeSearchText(phrase);
  const body = normalized.split(' ').map(escapeRegExp).join('\\s+');
  return {
    phrase,
    normalized,
    pattern: new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u')
  };
});

function words(text: string): string[] {
  return text.match(WORD) ?? [];
}

/** First word of a text, accent-free and lowercase, or '' when there is none. */
export function openingWord(text: string): string {
  return normalizeSearchText(words(text)[0] ?? '');
}

function clicheWarnings(text: string, itemId: string, skipLeading?: string): WritingLintWarning[] {
  const normalized = normalizeSearchText(text);
  return bannedPatterns
    .filter(({ normalized: phrase, pattern }) => {
      // The weak-opening warning already covers "Responsável por…" at the start.
      if (skipLeading && phrase.startsWith(skipLeading) && normalized.startsWith(phrase)) {
        return false;
      }
      return pattern.test(normalized);
    })
    .map(({ phrase }) => ({
      code: 'cliche' as const,
      itemId,
      message: `Clichê “${phrase}”: troque por um fato concreto.`
    }));
}

function firstPersonWarning(text: string, itemId: string): WritingLintWarning[] {
  const found = words(text).find(
    (word) => word === 'I' || FIRST_PERSON.has(normalizeSearchText(word))
  );
  return found
    ? [
        {
          code: 'first-person',
          itemId,
          message: `Primeira pessoa (“${found}”): prefira um texto impessoal.`
        }
      ]
    : [];
}

function repeatedWordWarning(text: string, itemId: string): WritingLintWarning[] {
  const counts = new Map<string, number>();
  for (const word of words(text)) {
    const key = normalizeSearchText(word);
    if (key.length < 4 || STOP_WORDS.has(key) || /^\d+$/.test(key)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const repeated = [...counts]
    .filter(([, count]) => count >= LINT_SUMMARY_REPEAT_COUNT)
    .map(([word]) => `“${word}”`);
  return repeated.length
    ? [
        {
          code: 'repeated-word',
          itemId,
          message: `Palavra repetida ${LINT_SUMMARY_REPEAT_COUNT}+ vezes: ${repeated.join(', ')}.`
        }
      ]
    : [];
}

function bulletShapeWarnings(text: string, itemId: string): WritingLintWarning[] {
  const count = text.split(/\s+/).filter(Boolean).length;
  if (count > LINT_BULLET_MAX_WORDS || text.length > LINT_BULLET_MAX_CHARS) {
    return [
      {
        code: 'bullet-too-long',
        itemId,
        message: `Bullet longo (${count} palavras): mire em 15–25 palavras.`
      }
    ];
  }
  if (count < LINT_BULLET_MIN_WORDS) {
    return [
      {
        code: 'bullet-too-short',
        itemId,
        message: `Bullet curto (${count} ${count === 1 ? 'palavra' : 'palavras'}): diga o que fez e o resultado.`
      }
    ];
  }
  return [];
}

/** Lints one résumé text (already resolved to what will be exported). */
export function lintResumeText(text: string, context: WritingLintContext): WritingLintWarning[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const { itemId, kind } = context;

  if (kind !== 'bullet') {
    return [
      ...clicheWarnings(trimmed, itemId),
      ...firstPersonWarning(trimmed, itemId),
      ...(kind === 'summary' ? repeatedWordWarning(trimmed, itemId) : [])
    ];
  }

  const opening = openingWord(trimmed);
  const weak = WEAK_OPENINGS.has(opening) || words(trimmed)[0] === 'I';
  return [
    ...(weak
      ? [
          {
            code: 'weak-opening' as const,
            itemId,
            message: 'Comece com um verbo de ação, não com pronome ou “Responsável”.'
          }
        ]
      : []),
    ...clicheWarnings(trimmed, itemId, weak ? opening : undefined),
    ...bulletShapeWarnings(trimmed, itemId)
  ];
}

/** Lints the included bullets of one record, flagging openings repeated across them. */
export function lintBullets(bullets: readonly BulletProposal[]): WritingLintWarning[] {
  const warnings: WritingLintWarning[] = [];
  const seen = new Set<string>();
  for (const bullet of bullets) {
    if (!bullet.included) continue;
    const text = resolveProposalText(bullet);
    warnings.push(...lintResumeText(text, { itemId: bullet.id, kind: 'bullet' }));
    const opening = openingWord(text);
    if (opening.length < 2) continue;
    if (seen.has(opening)) {
      warnings.push({
        code: 'repeated-opening',
        itemId: bullet.id,
        message: `Mesmo início de outro bullet deste item (“${words(text)[0]}”): varie o verbo.`
      });
    }
    seen.add(opening);
  }
  return warnings;
}

/** Lints the headline, summary and bullets that the résumé will include. */
export function lintPlan(plan: TailoringPlan): WritingLintWarning[] {
  const warnings: WritingLintWarning[] = [];
  if (plan.headline) {
    warnings.push(
      ...lintResumeText(resolveProposalText(plan.headline), {
        itemId: 'headline',
        kind: 'headline'
      })
    );
  }
  if (plan.summary.included) {
    warnings.push(
      ...lintResumeText(resolveProposalText(plan.summary), { itemId: 'summary', kind: 'summary' })
    );
  }
  for (const record of [...plan.experiences, ...plan.projects]) {
    if (record.included) warnings.push(...lintBullets(record.bullets));
  }
  return warnings;
}
