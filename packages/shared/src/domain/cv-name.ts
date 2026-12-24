import {
  contactLines,
  isContactHeading,
  isReferencesHeading,
  isSectionHeading
} from './cv-headings.js';
import { normalizeSearchText } from './formatting.js';

export const NAME_PARTICLES: ReadonlySet<string> = new Set(
  'de da do dos das e di del la van von'.split(' ')
);
const ROLE =
  /^(?:desenvolved|engenh|analist|analyst|architect|scientist|founder|director|programad|programmer|lead$|gerent|gestor|coordenad|assistent|auxiliar|estagi|tecnic|tecnolog|design|develop|engineer|manager|consult|profess|advogad|enfermeir|medic|administra|contador|contab|arquitet|especialista|lider|diretor|supervisor|vendedor|product|owner|scrum|master|data|dados|software|full|stack|back|front|web|mobile|marketing|vendas|sales|recursos|humanos|curricul|resume|cv|perfil|contato|contact|universidade|faculdade|instituto|escola|colegio|ltda|eireli|brasil|brazil|senior|junior|pleno|trainee|intern|student|estudante|bacharel|licencia|graduad|projeto|empresa|sistema|servic|pagina|page|linkedin|github)/;
const CITIES = new Set([
  'sao paulo',
  'rio de janeiro',
  'belo horizonte',
  'porto alegre',
  'joao pessoa',
  'sao luis',
  'campo grande',
  'porto velho',
  'boa vista',
  'rio branco',
  'sao jose dos campos',
  'ribeirao preto',
  'sao bernardo do campo',
  'santo andre',
  'juiz de fora'
]);
/** Lines from the top where a name can be without anything else pointing at it. */
const NAME_AT_TOP = 6;
/** Lines searched for a name that the email or the LinkedIn address confirms. */
const NAME_SEARCH_LINES = 120;

/** A word of a job title or a company, which no person has in their name. */
export const isRoleWord = (word: string): boolean => ROLE.test(normalizeSearchText(word));

/** The words that tell a name apart, without the particles. */
export const nameWords = (name: string): string[] =>
  normalizeSearchText(name)
    .split(' ')
    .filter((word) => word.length > 2 && !NAME_PARTICLES.has(word));

/**
 * Whether a handle, such as the start of an email, is made of one of the names: "maria.silva",
 * "msilva" and "marias2" are Maria Silva. "maria.souza", or just "maria", can be someone else.
 */
export function carriesName(handle: string, names: readonly string[]): boolean {
  const letters = normalizeSearchText(handle).replace(/[^\p{L}]+/gu, '');
  return names.some((name) => {
    const words = nameWords(name).sort((a, b) => b.length - a.length);
    let rest = letters;
    let found = 0;
    for (const word of words) {
      if (!rest.includes(word)) continue;
      rest = rest.replace(word, '');
      found += 1;
    }
    const initials = words.map((word) => word[0]);
    return (
      found >= 2 ||
      (found === 1 && /^\p{L}{1,3}$/u.test(rest) && [...rest].every((it) => initials.includes(it)))
    );
  });
}

/** The part of a line that can be a name: "Maria Silva | Designer" starts with one. */
function nameIn(line: string): string {
  const withoutTitle = line.replace(
    /^(?:curr[ií]culo(?: vitae)?|curriculum(?: vitae)?|cv|resume)\s*(?:de |[-–:|]\s*)/i,
    ''
  );
  const segment = withoutTitle
    .split(/\s*[|•·,()[\]]\s*|\s+[–-]\s+| {2,}|\s+(?=\S*@|[+(]?\d)/)[0]!
    .trim();
  const words = segment.split(' ');
  const own = words.filter((word) => !NAME_PARTICLES.has(word.toLowerCase()));
  const valid =
    segment.length <= 60 &&
    words.length <= 7 &&
    own.length >= 2 &&
    own.every((word) => /^\p{Lu}[\p{L}'’-]*\.?$/u.test(word)) &&
    own.some((word) => word.length > 2) &&
    !own.some(isRoleWord) &&
    !CITIES.has(normalizeSearchText(segment)) &&
    !isSectionHeading(segment) &&
    !isContactHeading(segment);
  return valid ? segment : '';
}

/** A name in a form that text can have too, so something else has to point at it. */
interface Candidate {
  name: string;
  /** Enough on its own when the CV starts with it. */
  isOpening: boolean;
}

const isHeading = (text: string) => isSectionHeading(text) || isContactHeading(text);
const NAME_WORD = /^\p{Lu}[\p{L}'’-]+$/u;
/** Lines with one word of the name each, as in "Maria", "Silva". */
const MAX_NAME_LINES = 4;
const MAX_OPENING_LINES = 3;
/** Words of a sentence, which no name has. */
const SENTENCE_WORDS =
  /(?<!\p{L})(?:com|por|para|em|n[ao]|sou|um|uma|and|the|of|in|for|with|at|to|is|am)(?!\p{L})/iu;
const LOWER_CASE_NAME = /^\p{Ll}[\p{Ll}'’-]*(?: [\p{Ll}'’-]+){1,5}$/u;
const INVERTED_NAME = /^(\p{L}[\p{L}'’ -]{1,40}), ?(\p{L}[\p{L}'’ -]{1,40})$/u;

const capitalized = (text: string): string =>
  text.replace(/(?<![\p{L}'’-])\p{Ll}/gu, (letter) => letter.toUpperCase());

/** "MARIA  SILVA", "Skills  Maria Silva", "Silva, Maria", "maria silva", or a word per line. */
function unusualNames(lines: readonly string[], index: number): Candidate[] {
  const line = lines[index]!.trim();
  const candidates: Candidate[] = [];
  const add = (name: string, isOpening: boolean) => {
    if (name) candidates.push({ name, isOpening });
  };

  const columns = line.split(/ {2,}/);
  if (columns.length > 1) {
    if (!columns.some(isHeading)) {
      add(
        nameIn(columns.join(' ')),
        columns.every((column) => !column.includes(' '))
      );
    }
    for (const column of columns) add(nameIn(column), false);
  }

  const [, family, given] = INVERTED_NAME.exec(line) ?? [];
  if (family && given) add(nameIn(capitalized(`${given} ${family}`)), false);
  if (LOWER_CASE_NAME.test(line) && !SENTENCE_WORDS.test(line) && nameIn(capitalized(line))) {
    add(line, line.split(' ').length <= 4);
  }

  const words: string[] = [];
  for (const next of lines.slice(index, index + MAX_NAME_LINES)) {
    if (!NAME_WORD.test(next.trim()) || isRoleWord(next.trim()) || isHeading(next)) break;
    words.push(next.trim());
  }
  for (let count = words.length; count > 1; count--) {
    const isWhole = count === words.length && count <= MAX_OPENING_LINES;
    add(nameIn(words.slice(0, count).join(' ')), isWhole);
  }
  return candidates;
}

/** Names of a person inside their addresses: the "maria.silva" of an email. */
function handlesOf(text: string): string {
  return normalizeSearchText(
    [
      ...text.matchAll(/[\p{L}\d._%+-]{1,64}(?=@)/gu),
      ...text.matchAll(/(?<=(?:linkedin\.com\/in|github\.com)\/)[^\s/?#)]{1,80}/giu)
    ]
      .map(([handle]) => decodeSafely(handle))
      .join(' ')
  );
}

export function decodeSafely(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The most likely name: near the top, or anywhere when the email or the LinkedIn address
 * repeats it, since some layouts put a sidebar before the name. The people listed as references
 * have a name beside an email too, and are left out.
 */
export function guessName(
  allLines: readonly string[],
  knownNames: readonly string[]
): { name: string; line: number } {
  const references = allLines.findIndex(isReferencesHeading);
  const lines = references < 0 ? allLines : allLines.slice(0, references);
  const inContacts = contactLines(allLines, -1);
  const contacts = handlesOf(lines.filter((_, index) => inContacts[index]).join('\n'));
  // Contacts without a heading at the end of the CV only help when there are no others.
  const handles = contacts || handlesOf(lines.join('\n'));
  const known = new Set(knownNames.map(normalizeSearchText).filter(Boolean));
  const repeatedWords = (name: string) => nameWords(name).filter((word) => handles.includes(word));
  let best = { name: '', line: -1, score: 0 };
  const consider = (name: string, line: number, atTop: number, isFound: boolean) => {
    const repeated = repeatedWords(name).length;
    const isKnown = known.has(normalizeSearchText(name));
    const score = atTop + (repeated >= 2 ? 10 : repeated * 3) + (isKnown ? 30 : 0);
    if ((isFound || repeated >= 2 || isKnown) && score > best.score) best = { name, line, score };
  };
  let position = 0;
  let inHeader = true;
  for (const [line, content] of lines.slice(0, NAME_SEARCH_LINES).entries()) {
    if (!content.trim()) continue;
    inHeader &&= !isSectionHeading(content) && position < NAME_AT_TOP;
    const labelled = /^(?:nome(?: completo)?|name)\s*:\s*(.+)$/i.exec(content)?.[1];
    const top = (inHeader ? NAME_AT_TOP - position : 0) + (labelled ? 20 : 0);
    const name = nameIn(labelled ?? content);
    if (name) consider(name, line, top, inHeader || Boolean(labelled));
    const around = labelled ? [labelled] : lines;
    for (const { name: unusual, isOpening } of unusualNames(around, labelled ? 0 : line)) {
      const isOwn = repeatedWords(unusual).includes(nameWords(unusual)[0] ?? '');
      // A word of someone else's sentence can be in the email too; its first one hardly is.
      if (isOwn || isOpening || labelled) {
        consider(unusual, line, top, (isOpening && position === 0) || Boolean(labelled));
      }
    }
    position += 1;
  }
  return best;
}

const ACCENTED: Readonly<Record<string, string>> = {
  a: '[aàáâãä]',
  c: '[cç]',
  e: '[eèéêë]',
  i: '[iìíîï]',
  n: '[nñ]',
  o: '[oòóôõö]',
  u: '[uùúûü]'
};
const letters = (word: string): string =>
  [...word]
    .map((letter) => ACCENTED[letter] ?? letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('');

/** Shorter names could be an ordinary word when nothing separates them. */
const MIN_JOINED_NAME = 8;

/**
 * Finds a name with or without accents and particles, over a line break too, and written as a
 * handle: "maria-silva", "mariasilva".
 */
function namePattern(name: string): RegExp | null {
  const words = normalizeSearchText(name)
    .split(' ')
    .filter((word) => !NAME_PARTICLES.has(word));
  if (words.length < 2) return null;
  const particles = [...NAME_PARTICLES].join('|');
  const spelled = words.map(letters);
  const joined = words.join('').length >= MIN_JOINED_NAME;
  const forms = [
    `(?<![\\p{L}\\d])${spelled.join(`\\s+(?:(?:${particles})\\s+)*`)}(?![\\p{L}\\d])`,
    `(?<!\\p{L})${spelled.join(joined ? '[._-]?' : '[._-]')}(?!\\p{L})`,
    // "Silva, Maria"
    `(?<![\\p{L}\\d])${spelled.at(-1)},\\s*${spelled.slice(0, -1).join('\\s+')}(?![\\p{L}\\d])`
  ];
  return new RegExp(forms.join('|'), 'giu');
}

/** Patterns of the names and of their short forms: "Maria Aparecida Silva" signs "Maria Silva". */
export function namePatterns(names: readonly string[]): RegExp[] {
  return names.flatMap((name) => {
    const words = name.split(/\s+/);
    const forms = new Set([name, `${words[0]} ${words.at(-1)}`]);
    return [...forms].map(namePattern).filter((pattern) => pattern !== null);
  });
}

/** Finds one word of the names, for the lines where it can only be the person. */
export function nameWordPattern(names: readonly string[]): RegExp | null {
  const words = [...new Set(names.flatMap(nameWords))];
  if (!words.length) return null;
  return new RegExp(`(?<![\\p{L}\\d])(?:${words.map(letters).join('|')})(?![\\p{L}\\d])`, 'giu');
}
