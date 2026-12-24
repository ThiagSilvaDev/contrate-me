import { NAME_PARTICLES, carriesName, isRoleWord, nameWords } from './cv-name.js';
import { normalizeSearchText } from './formatting.js';

/** An address as people write it, whole. */
const EMAIL =
  /(?:mailto:)?([\p{L}\d][\p{L}\d._%+-]{0,63})@((?:[\p{L}\d-]{1,63}\.){1,6}\p{L}{2,24})(?:\.\s{1,2}(br|pt|uk|ar)(?![\p{L}\d]))?/giu;

/*
 * An address broken by a line or by spaces, or spelled against robots: "maria @ gmail . com",
 * "maria (at) gmail (dot) com", "maria arroba gmail ponto com".
 */
const bracketed = (words: string) => `\\s{0,2}[([{<]\\s?(?:${words})\\s?[)\\]}>]\\s{0,2}`;
const AT = `(\\s{0,2}@\\s{0,2}|${bracketed('@|at?|arroba')}|\\s{1,2}(?:at|arroba)\\s{1,2})`;
const DOT = `(?:\\s{0,2}\\.\\s{0,2}|${bracketed('\\.|dot|ponto')}|\\s{1,2}(?:dot|ponto)\\s{1,2})`;
const ENDINGS = 'com|net|org|edu|gov|io|dev|me|app|tech|info|co|ai|br|pt|eu';
const LABEL = '[\\p{L}\\d-]{1,63}';
const SPELLED_EMAIL = new RegExp(
  `(?<![\\p{L}\\d._%+-])(?:(\\p{L}{2,30}) )?([\\p{L}\\d][\\p{L}\\d._%+-]{0,63})${AT}` +
    `(${LABEL}(?:${DOT}${LABEL}){0,2}?${DOT}(?:${ENDINGS})(?:${DOT}(?:br|pt|uk|ar))?)(?![\\p{L}\\d@])`,
  'giu'
);
const DOTS = new RegExp(DOT, 'giu');

/** Where people have a personal email, and nobody has a job title before it. */
export const EMAIL_PROVIDER =
  /^(?:g(?:oogle)?mail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|uol|bol|terra|ig|globo|globomail|r7|oi|zipmail|proton(?:mail)?|aol|zoho|gmx|tutanota)\.[a-z.]+$/;

export interface FoundEmail {
  index: number;
  /** Everything to take out of the text, breaks and spaces included. */
  length: number;
  user: string;
  /** The address put together; empty when its start could not be told from the text around it. */
  address: string;
}

/** Tells an address from "Engineer @ Booking.com" and from a sentence that ends before "Com". */
function isSpelledEmail(
  { user, at, domain, host }: Record<'user' | 'at' | 'domain' | 'host', string>,
  names: readonly string[]
): boolean {
  const ending = host.slice(host.lastIndexOf('.'));
  if (/\p{Lu}/u.test(ending) && /\p{Ll}/u.test(user + host)) return false;
  const isHandle = /[._+\d]/.test(user.slice(0, -1)) || carriesName(user, names);
  // "Look at gmail.com" is a sentence; "maria at gmail dot com" is not.
  if (/^\s+at\s+$/i.test(at)) {
    return EMAIL_PROVIDER.test(host.toLowerCase()) && (isHandle || /dot|ponto/i.test(domain));
  }
  if (at === '@' || EMAIL_PROVIDER.test(host.toLowerCase())) return true;
  // "Desenvolvedor(a)" is a word.
  if (/^\W*a\W*$/i.test(at)) return false;
  if (/\p{L}|[([{<]/u.test(at)) return true;
  if (/\.(?:js|net|io)$/i.test(user)) return false;
  if (isHandle) return true;
  // One lower case word: an address unless it is a job title, or the end of a line of text.
  return !at.includes('\n') && /^\p{Ll}/u.test(user) && !isRoleWord(user);
}

/** The start of an address that a line break left alone on the line before: "maria.". */
const START_ON_LINE_BEFORE = /(?:^|\n)([\p{Ll}\d][\p{L}\d._%+-]{0,62}[._-])\n$/u;

/** The email addresses of a text, in order, however they were broken or spelled. */
export function findEmails(folded: string, names: readonly string[]): FoundEmail[] {
  const whole = [...folded.matchAll(EMAIL)].map((match): FoundEmail => {
    const [written, user, host, country] = match;
    const before = folded.slice(Math.max(0, match.index - 66), match.index);
    const start = START_ON_LINE_BEFORE.exec(before)?.[1] ?? '';
    const extra = carriesName(start + user, names) ? start : '';
    const skipped = extra ? extra.length + 1 : 0;
    return {
      index: match.index - skipped,
      length: written.length + skipped,
      user: extra + user,
      address: `${extra}${user}@${host}${country ? `.${country}` : ''}`
    };
  });
  let rest = '';
  for (const { index, length } of whole) {
    rest += folded.slice(rest.length, index) + '|'.repeat(length);
  }
  rest += folded.slice(rest.length);

  const own = new Set(names.flatMap(nameWords));
  const spelled = [...rest.matchAll(SPELLED_EMAIL)].flatMap((match): FoundEmail[] => {
    const [written, before = ''] = match;
    const [user, at, domain] = [match[2]!, match[3]!, match[4]!];
    const host = domain.replace(DOTS, '.');
    if (!isSpelledEmail({ user, at, domain, host }, names)) return [];
    // "maria silva (at) gmail.com": the dot was left out, so what the address is is a guess.
    const word = normalizeSearchText(before);
    const isGuess = own.has(word) || NAME_PARTICLES.has(word);
    const skipped = before && !isGuess ? before.length + 1 : 0;
    return [
      {
        index: match.index + skipped,
        length: written.length - skipped,
        user,
        address: isGuess ? '' : `${user}@${host}`
      }
    ];
  });
  return [...whole, ...spelled].sort((a, b) => a.index - b.index);
}
