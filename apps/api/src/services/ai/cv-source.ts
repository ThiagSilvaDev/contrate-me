import {
  equivalentTerms,
  findResumeMonths,
  isSameMonth,
  isSectionHeading,
  normalizeSearchText,
  parseResumeMonth
} from '@vitfolio/shared';
import { extractNumericTokens } from './evidence-guard.js';

/*
 * The text of a CV, prepared to check what the model extracted from it: whether something is
 * written there, and in which part. The parts are found by the names of the items, so a layout
 * that mixes columns can put a fact outside its part; the check then asks the person instead of
 * dropping anything.
 */

const ANY_PLACEHOLDER = /\[[A-Z_]+(?:_\d+)?\]/g;
/** A shorter text could match in the middle of an unrelated word. */
const MIN_COMPACT_LENGTH = 6;

/** Lower case, no accents, and only what tells terms apart: `C++` and `C#` are not `C`. */
export const fold = (value: string): string =>
  normalizeSearchText(value)
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
const compact = (value: string): string => fold(value).replace(/ /g, '');
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words that join others and say nothing on their own. */
const CONNECTORS = new Set(
  'com para por pelo pela dos das nos nas que uma and the for with from'.split(' ')
);

const ONGOING_WORDS =
  'atual|atualmente|presente|present|current|currently|hoje|momento|now|today|andamento|cursando|ongoing|progress|desde|since';
const ONGOING = new RegExp(`(?:^| )(?:${ONGOING_WORDS})(?: |$)`);
/** The word alone in its line, away from the start date. */
const ONGOING_ALONE = new RegExp(
  `^(?:(?:ate|em|in|emprego|cargo|trabalho|till|until) )?(?:o )?(?:${ONGOING_WORDS})$`
);

/** Whether a date says that something is still going on: "Atual", "o momento". */
export const isOngoing = (date: string): boolean => ONGOING.test(fold(date));

export class CvText {
  readonly #text: string;
  readonly #folded: string;
  readonly #compact: string;
  readonly #words: ReadonlySet<string>;
  readonly #numbers: ReadonlySet<string>;
  readonly #months: ReturnType<typeof findResumeMonths>;

  constructor(text: string) {
    this.#text = text;
    this.#folded = ` ${fold(text)} `;
    this.#compact = compact(text);
    const written = text.replace(ANY_PLACEHOLDER, ' ');
    this.#words = new Set(fold(written).split(' '));
    this.#numbers = new Set(extractNumericTokens(written));
    this.#months = findResumeMonths(written);
  }

  /** Whether the text has this name, whole. An empty one has nothing to check. */
  has(value: string): boolean {
    const wanted = fold(value);
    if (!wanted || this.#folded.includes(` ${wanted} `)) return true;
    const joined = compact(value);
    return joined.length >= MIN_COMPACT_LENGTH && this.#compact.includes(joined);
  }

  hasTerm(term: string): boolean {
    return [term, ...equivalentTerms(term)].some((spelling) => this.has(spelling));
  }

  hasLink(link: string): boolean {
    return link !== '' && this.#text.includes(link);
  }

  /** The numbers and the words of a value that the text does not have. */
  missing(value: string): string[] {
    const written = value.replace(ANY_PLACEHOLDER, ' ');
    const numbers = extractNumericTokens(written).filter((number) => !this.#numbers.has(number));
    const words = [...written.matchAll(/[\p{L}\p{N}+#]+/gu)]
      .map(([word]) => word)
      .filter((word) => word.length > 2 && !/^\d/.test(word) && !this.#hasWord(fold(word)));
    return [...new Set([...numbers, ...words])];
  }

  #hasWord(word: string): boolean {
    return (
      CONNECTORS.has(word) ||
      this.#words.has(word) ||
      (word.length >= MIN_COMPACT_LENGTH && this.#compact.includes(word))
    );
  }

  /** Whether the date is written there, in any usual spelling: "Mar 2021" is "março de 2021". */
  hasDate(value: string): boolean {
    const parts = fold(value).split(' ').filter(Boolean);
    const written = new RegExp(` ${parts.map(escapeRegExp).join(' (?:(?:de|of) )?')} `);
    if (written.test(this.#folded)) return true;
    const date = parseResumeMonth(value);
    if (!date) return false;
    return this.#months.some(
      (other) => isSameMonth(date, other) && (date.month === null || other.month !== null)
    );
  }

  /** Whether a period of the text has no end yet. "Sistema atual" says nothing about one. */
  get saysOngoing(): boolean {
    return this.#text.split('\n').some((line) => {
      const folded = fold(line);
      if (ONGOING_ALONE.test(folded)) return true;
      return ONGOING.test(folded) && findResumeMonths(line).length > 0;
    });
  }
}

export type ItemKind = 'experience' | 'project' | 'education' | 'certification' | 'language';

/** An item the model answered. `names` starts with the main one: the company, then the role. */
export interface CvItem {
  kind: ItemKind;
  names: readonly string[];
}

/** Where an item is, in lines of the CV. */
interface Place {
  /** The line of its main name; a company with several roles has it only once. */
  main: number;
  /** The first and the last line that name the item. */
  start: number;
  last: number;
  /** The lines of its other names, such as the role. */
  titles: readonly number[];
  /** The names are apart, with another item between them. */
  isSplit: boolean;
}

/** The part of the CV about one item. */
export interface ItemPart {
  text: CvText;
  /** The names of the item are not together, as if they came from two items. */
  isSplit: boolean;
}

const HEADINGS: Readonly<Record<ItemKind, RegExp>> = {
  experience: /experien|historico|trajetoria|atuacao|employment|career|history/,
  project: /projet|project/,
  education: /forma|educa|escolar|academic/,
  certification: /certif|curso|licen|course/,
  language: /idioma|lingua|language/
};
/** Titles that also come inside an item: "Principais atividades:", "Tecnologias". */
const INNER_HEADING = /atividades|tecnologias|technologies|ferramentas|tools|conhecimentos|perfil/;
const BULLET = /^[•*·–—-]/u;
/** Lines between the names of one item: a place or a period can come between them. */
const NEAR = 3;
/** Lines above the names where a layout can put the period, and the words such a line has. */
const PERIOD_ABOVE = 2;
const PERIOD_WORDS = 8;

/**
 * How much worse than one line further away a line is for a title, such as a role: only part of
 * the line, inside the longer title of another item ("Analista" in "Analista Sênior"), above the
 * company with a text in between, as a headline is, in a sentence, or in another section than
 * the company. Each outweighs those before it.
 */
const PART_OF_LINE = 4;
const IN_LONGER_NAME = 60;
const ABOVE_A_TEXT = 100;
const IN_SENTENCE = 200;
const PAST_HEADING = 1000;

/** What separates the pieces of a line, such as a role and its period. */
const SEPARATOR = /[|•·,;()/–—]| - | {2,}/u;
/** The start of a date, right after a name. */
const DATE_AFTER = /^(?:\p{L}+ )?\d/u;

/** Lines from the company name that can speak for all of its roles: its name and its place. */
const SHARED_LINES = 2;
const PERIOD_IN_TEXT = new RegExp(
  `(?<!\\d)(?:\\d{1,2}[/.-]){0,2}(?:19|20)\\d{2}(?!\\d)|(?<!\\d)\\d{1,2}/\\d{2}(?!\\d)|\\p{L}+[/'’]\\d{2}(?!\\d)|(?<!\\p{L})(?:${ONGOING_WORDS})(?!\\p{L})`,
  'giu'
);

/** Splits a CV by its items, so each fact can be looked for where it belongs. */
export class CvItems {
  readonly #lines: string[];
  readonly #folded: string[];
  readonly #index: Record<'spaced' | 'joined', { text: string; offsets: number[] }>;
  readonly #headings: number[];
  readonly #sentences: number[];
  readonly #places = new Map<CvItem, Place>();
  readonly #found = new Map<string, number[]>();
  readonly #titles = new Map<CvItem, Map<number, number[]>>();
  /** Kinds whose period comes above the names, as in some layouts. */
  readonly #periodsAbove: ReadonlySet<ItemKind>;

  constructor(
    private readonly whole: CvText,
    cvText: string,
    private readonly items: readonly CvItem[]
  ) {
    this.#lines = cvText.split('\n').filter((line) => fold(line));
    this.#folded = this.#lines.map(fold);
    const spaced = { text: ' ', offsets: [] as number[] };
    const joined = { text: '', offsets: [] as number[] };
    for (const line of this.#folded) {
      spaced.offsets.push(spaced.text.length - 1);
      joined.offsets.push(joined.text.length);
      spaced.text += `${line} `;
      joined.text += line.replace(/ /g, '');
    }
    this.#index = { spaced, joined };
    this.#headings = [...this.#lines.keys()].filter((index) => {
      const line = this.#lines[index]!;
      return isSectionHeading(line) && !line.endsWith(':') && !INNER_HEADING.test(fold(line));
    });

    this.#sentences = [...this.#lines.keys()].filter((line) => this.#isSentence(line));

    for (const item of items) {
      const place = this.#find(item);
      if (place) this.#places.set(item, place);
    }
    const split = [...this.#places].filter(([item, place]) => this.#isSplit(item, place));
    for (const [, place] of split) {
      Object.assign(place, { start: place.main, last: place.main, isSplit: true });
    }
    this.#periodsAbove = new Set(
      (['experience', 'project', 'education'] as const).filter((kind) => {
        const places = [...this.#places].filter(([item]) => item.kind === kind);
        const [first] = places.map(([, place]) => place).sort((a, b) => a.start - b.start);
        return (
          first &&
          !this.#hasDate(first.start, first.last + 1) &&
          this.#periodAbove(first.start) !== undefined
        );
      })
    );
  }

  /** The lines where a name starts. */
  #linesOf(name: string): number[] {
    const known = this.#found.get(name) ?? this.#search(name);
    this.#found.set(name, known);
    return known;
  }

  #search(name: string): number[] {
    const spaced = fold(name);
    const joined = spaced.replace(/ /g, '');
    if (!spaced) return [];
    const search = (wanted: string, { text, offsets }: { text: string; offsets: number[] }) => {
      const lines: number[] = [];
      let line = 0;
      for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
        while (line + 1 < offsets.length && offsets[line + 1]! <= at) line += 1;
        if (lines.at(-1) !== line) lines.push(line);
      }
      return lines;
    };
    const found = search(` ${spaced} `, this.#index.spaced);
    if (found.length || joined.length < MIN_COMPACT_LENGTH) return found;
    return search(joined, this.#index.joined);
  }

  #hasDate(from: number, to: number): boolean {
    return findResumeMonths(this.#lines.slice(from, to).join('\n')).length > 0;
  }

  /** The line with only a period, just above the names of an item. */
  #periodAbove(start: number): number | undefined {
    for (let line = start - 1; line >= Math.max(0, start - PERIOD_ABOVE); line--) {
      const words = this.#folded[line]!.split(' ').length;
      if (BULLET.test(this.#lines[line]!) || this.#headings.includes(line)) return undefined;
      if (words <= PERIOD_WORDS && this.#hasDate(line, line + 1)) return line;
    }
    return undefined;
  }

  /** Where an item starts: at its first name, or at the period above it. */
  #topOf({ kind }: CvItem, { main, start }: Place): number {
    // The first role of the company, below the name, tells how the others are written.
    const isPeriodAboveTitles =
      start > main &&
      [...this.#places].some(
        ([item, { main: company, start: first, last: title }]) =>
          item.kind === kind &&
          company === main &&
          first === main &&
          title > main + 1 &&
          this.#periodAbove(title) === title - 1 &&
          !this.#hasDate(title, title + 2)
      );
    if (!isPeriodAboveTitles && !this.#periodsAbove.has(kind)) return start;
    return this.#periodAbove(start) ?? start;
  }

  #isInSection(line: number, kind: ItemKind): boolean {
    const heading = this.#headings.filter((index) => index <= line).at(-1);
    return heading !== undefined && HEADINGS[kind].test(this.#folded[heading]!);
  }

  /** Whether a name is a whole piece of the line: "Analista | 2019", not "Analista Sênior". */
  #isWhole(line: number, name: string): boolean {
    const wanted = fold(name);
    return [this.#lines[line]!, ...this.#lines[line]!.split(SEPARATOR)].map(fold).some((piece) => {
      if (!piece.startsWith(wanted)) return false;
      const rest = piece.slice(wanted.length);
      return !rest || (rest.startsWith(' ') && DATE_AFTER.test(rest.slice(1)));
    });
  }

  #isSentence(line: number): boolean {
    return BULLET.test(this.#lines[line]!) || /[.;]$/.test(this.#lines[line]!);
  }

  /**
   * The lines where a name is only a part of a longer one that another item has in the same
   * position: "Analista" in the line of the "Analista Sênior".
   */
  #inLongerNames({ kind }: CvItem, position: number, name: string): ReadonlySet<number> {
    const wanted = ` ${fold(name)} `;
    const longer = this.items
      .filter((other) => other.kind === kind)
      .map((other) => other.names[position] ?? '')
      .filter((other) => fold(other).length > wanted.length - 2)
      .filter((other) => ` ${fold(other)} `.includes(wanted));
    return new Set(
      longer.flatMap((other) =>
        this.#linesOf(other).filter(
          (line) => !` ${this.#folded[line]} `.replaceAll(` ${fold(other)} `, '  ').includes(wanted)
        )
      )
    );
  }

  #hasHeadingBetween(a: number, b: number): boolean {
    return this.#headings.some((line) => Math.min(a, b) < line && line <= Math.max(a, b));
  }

  /** The lines that can be the title of an item, by each of its names but the main one. */
  #titlesOf(item: CvItem): Map<number, number[]> {
    const known = this.#titles.get(item);
    if (known) return known;
    const titles = new Map<number, number[]>();
    item.names.forEach((name, position) => {
      if (position === 0) return;
      const inLonger = this.#inLongerNames(item, position, name);
      const lines = this.#linesOf(name).filter(
        (line) => !inLonger.has(line) && (this.#isWhole(line, name) || !this.#isSentence(line))
      );
      titles.set(position, lines);
    });
    this.#titles.set(item, titles);
    return titles;
  }

  /** Whether another role of the same company comes after its name and before this line. */
  #isAfterAnotherRole(item: CvItem, main: number, line: number): boolean {
    const company = fold(item.names[0]!);
    return this.items.some(
      (other) =>
        other !== item &&
        other.kind === item.kind &&
        fold(other.names[0]!) === company &&
        [...this.#titlesOf(other)].some(
          ([position, lines]) =>
            lines.some((at) => main <= at && at < line) &&
            fold(other.names[position]!) !== fold(item.names[position] ?? '')
        )
    );
  }

  /** The place that best looks like the title of the item, among those with its main name. */
  #find(item: CvItem): Place | undefined {
    const [main, ...others] = item.names
      .map((name, position) => ({
        name,
        lines: this.#linesOf(name),
        inLonger: this.#inLongerNames(item, position, name)
      }))
      .filter(({ lines }) => lines.length > 0);
    if (!main) return undefined;
    const ofKind = [...this.#places].filter(([other]) => other.kind === item.kind);
    const sameNames = ofKind
      .filter(([other]) => other.names.map(fold).join() === item.names.map(fold).join())
      .map(([, place]) => place);
    const isTaken = (line: number) =>
      sameNames.some(({ start, last }) => start <= line && line <= last);
    const titles = others.map(({ name, lines, inLonger }) =>
      lines
        .filter((line) => !isTaken(line))
        .map((line) => {
          const isWhole = this.#isWhole(line, name);
          const cost =
            (isWhole ? 0 : PART_OF_LINE) +
            (inLonger.has(line) ? IN_LONGER_NAME : 0) +
            (!isWhole && this.#isSentence(line) ? IN_SENTENCE : 0);
          return { line, cost };
        })
    );
    const titleNear = (candidates: readonly { line: number; cost: number }[], to: number) =>
      candidates
        .map(({ line, cost }) => ({
          line,
          cost:
            cost +
            Math.abs(line - to) +
            (this.#sentences.some((text) => line < text && text < to) ? ABOVE_A_TEXT : 0) +
            (this.#hasHeadingBetween(line, to) ? PAST_HEADING : 0)
        }))
        .sort((a, b) => a.cost - b.cost)[0];

    let best: { place: Place; cost: number } | undefined;
    for (const line of main.lines) {
      const written = this.#lines[line]!;
      const nearest = titles.map((candidates) => titleNear(candidates, line));
      const found = nearest.flatMap((title) => (title ? [title.line] : []));
      const cost =
        nearest.reduce((sum, title) => sum + Math.min(title?.cost ?? 9, 9), 0) +
        // "Acme" or "• Acme S.A." names it; "Atuo na Acme como analista." only talks about it.
        (this.#folded[line]!.startsWith(fold(main.name)) || this.#isWhole(line, main.name)
          ? (BULLET.test(written) ? 2 : 0) + (/[.;]$/.test(written) ? 3 : 0)
          : (found.includes(line) ? 0 : 3) + (this.#isSentence(line) ? 7 : 0)) +
        (this.#isInSection(line, item.kind) ? 0 : 6) +
        (main.inLonger.has(line) ? 10 : 0) +
        (isTaken(line) ? 20 : 0);
      if (best && best.cost <= cost) continue;
      const apart = found.filter(
        (other) =>
          Math.abs(other - line) > NEAR ||
          (other > line && this.#isAfterAnotherRole(item, line, other))
      );
      const named = apart.length ? apart : [line, ...found];
      best = {
        place: {
          main: line,
          start: Math.min(...named),
          last: Math.max(...named),
          titles: found,
          isSplit: false
        },
        cost
      };
    }
    return best?.place;
  }

  /** Whether an item of another company, or school, is named between the names of this one. */
  #isSplit(item: CvItem, place: Place): boolean {
    const from = Math.min(place.start, place.main);
    const to = Math.max(place.last, place.main);
    if (to === from) return false;
    return [...this.#places].some(
      ([other, { start, last, main }]) =>
        other.kind === item.kind &&
        fold(other.names[0]!) !== fold(item.names[0]!) &&
        [start, last, main].some((line) => from <= line && line <= to)
    );
  }

  /** The text of an item, up to the next one. The whole CV when it cannot be told. */
  partOf(item: CvItem): ItemPart {
    const place = this.#places.get(item);
    if (!place) return { text: this.whole, isSplit: false };
    const { main, last, isSplit } = place;
    const top = this.#topOf(item, place);
    const ends = [...this.#places]
      // A language named in the middle of a job does not end it.
      .filter(([{ kind }]) => kind !== 'language' || item.kind === 'language')
      .map(([other, at]) => this.#topOf(other, at))
      .concat(this.#headings)
      .filter((line) => line > last);
    const end = Math.min(this.#lines.length, ...ends);
    const lines = this.#lines.slice(top, end);
    if (main < top) lines.unshift(...this.#sharedLines(item, place, top, this.#hasDate(top, end)));
    return { text: new CvText(lines.join('\n')), isSplit };
  }

  /** What is said once for all the roles of a company, beside its name: not what is of a role. */
  #sharedLines(item: CvItem, place: Place, top: number, hasPeriod: boolean): string[] {
    const { main } = place;
    const isOfAnother = (line: number) =>
      [...this.#places].some(
        ([other, { titles }]) =>
          other.kind === item.kind && titles.includes(line) && !place.titles.includes(line)
      );
    const shared: string[] = [];
    for (let line = main; line < Math.min(main + SHARED_LINES, top); line++) {
      if (line > main && (isOfAnother(line) || isOfAnother(line - 1))) break;
      const written = this.#lines[line]!;
      shared.push(hasPeriod || isOfAnother(line) ? written.replace(PERIOD_IN_TEXT, ' ') : written);
    }
    return shared;
  }
}
