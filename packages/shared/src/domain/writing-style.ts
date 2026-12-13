/**
 * Résumé clichés the tailoring prompts ask the model to avoid, by language.
 * Lowercase phrases, matched as plain text, so a deterministic lint can reuse them.
 */
export const BANNED_PHRASES = {
  pt: [
    'responsável por',
    'proativo',
    'proativa',
    'dinâmico',
    'dinâmica',
    'sólida experiência',
    'orientado a resultados',
    'orientada a resultados',
    'apaixonado por',
    'apaixonada por',
    'atuei em diversas',
    'sinergia',
    'fora da caixa'
  ],
  en: [
    'responsible for',
    'spearheaded',
    'leveraged',
    'results-driven',
    'passionate',
    'synergy',
    'dynamic',
    'team player',
    'go-getter',
    'think outside the box'
  ]
} as const satisfies Record<'pt' | 'en', readonly string[]>;

export type BannedPhraseLanguage = keyof typeof BANNED_PHRASES;
