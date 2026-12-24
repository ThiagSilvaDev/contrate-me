/** Letters some PDF fonts join into one character. */
const LIGATURES: Readonly<Record<string, string>> = {
  ﬀ: 'ff',
  ﬁ: 'fi',
  ﬂ: 'fl',
  ﬃ: 'ffi',
  ﬄ: 'ffl',
  ﬅ: 'st',
  ﬆ: 'st'
};

/** Bullet marks, including the codes Word's Symbol and Wingdings fonts give them. */
const BULLET_MARKS = /[\uF02D\uF06C\uF06E\uF075\uF076\uF0A7\uF0B7\uF0D8\uF0FC●▪■◦‣⁃∙❖➢➤✓✔►▶]/gu;
/** Other characters only an icon font can draw, such as the envelope beside an email. */
const PRIVATE_USE = /[\uE000-\uF8FF]/gu;
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/gu;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu;

/** Headings drawn with wide letters: "E X P E R I Ê N C I A". */
const WIDE_LETTERS = /^\p{L}(?: \p{L}){3,}(?: {2}\p{L}(?: \p{L})*)*$/gmu;

/**
 * Cleans the text of a CV, read from a file or pasted: one kind of bullet, line break and
 * space, and no characters that only a font or a layout gives a meaning to.
 */
export function normalizeCvText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\r\n?|\u2028|\u2029/gu, '\n')
    .replace(INVISIBLE, '')
    .replace(CONTROL, '')
    .replace(/[ﬀ-ﬆ]/gu, (letter) => LIGATURES[letter] ?? letter)
    .replace(BULLET_MARKS, '•')
    .replace(PRIVATE_USE, ' ')
    .replace(/[\t\u00A0\u2000-\u200A\u202F\u205F\u3000]/gu, ' ')
    .replace(/ {3,}/g, '  ')
    .replace(/^ +| +$/gm, '')
    .replace(WIDE_LETTERS, (line) =>
      line
        .split('  ')
        .map((word) => word.replace(/ /g, ''))
        .join(' ')
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
