import { parseResumeMonth } from '@vitfolio/shared';
import {
  APPROXIMATE,
  CURRENCIES,
  DENOMINATORS,
  LABELLED,
  LABEL_FILLERS,
  LENGTH_BEFORE,
  MEASURED,
  MEASURES,
  MULTIPLIED,
  NOT_COUNTED,
  NUMBER_WORDS,
  PARTS,
  RANGE,
  SCALES,
  SHORT_SCALES,
  TIME_UNITS
} from './quantity-words.js';

/*
 * Reads the quantities of a text in Portuguese or English. The text is split into tokens; at
 * each one the reader tries a date, a number with its scale and unit, and the words that tell
 * a quantity without a number. The numbers of a range then share what is written only once
 * ("de 3 a 5 mil"), and each quantity gets its kind.
 *
 * "um", "uma", "one" and "a" are articles far more often than numbers, so they are read only
 * before a scale ("um milhão") or a unit of time ("por um ano").
 */

export type QuantityKind =
  /** A number that does not say of what: "de 6", "uns 30 por dia". */
  | 'bare'
  /** A number of things: "30 clientes". */
  | 'count'
  | 'money'
  | 'percent'
  /** How many times larger or smaller: "3x", "triplicou". */
  | 'factor'
  /** How often: "3 vezes por semana". */
  | 'times'
  | 'duration'
  | 'ordinal'
  /** A size without a number: "centenas". */
  | 'vague'
  | 'year'
  | 'date'
  /** A number that names a thing: "Windows 11", "ISO 9001", "turma 2". */
  | 'label'
  /** A name written with digits: "S3", "5S". */
  | 'name';

export interface Quantity {
  kind: QuantityKind;
  /** A text for dates, names and vague sizes; null when no number is written ("um ano"). */
  value: number | string | null;
  /** The currency of money, or the base unit of a duration. */
  unit?: string;
  /** A duration in its base unit: "um ano" and "12 meses" are 12 months. */
  length?: number;
  /** A plain number joined to the word before it, to compare with a name: "oauth2". */
  label?: string;
  /** As written. */
  text: string;
  /** What else a text that says this also says: "março de 2020" says 2020. */
  implies?: Omit<Quantity, 'text'>[];
}

interface Token {
  text: string;
  word: string;
  start: number;
  end: number;
  /** No space before it: the "k" of "10k". */
  glued: boolean;
}

interface NumberRead {
  value: number;
  /** Index of the token after it. */
  next: number;
  /** What the number is multiplied by; 1 without a scale. */
  scale: number;
  /** As written, when it is only digits. */
  digits?: string;
}

type Unit =
  | { kind: 'percent' | 'factor' | 'times' | 'ordinal'; next: number }
  | { kind: 'duration'; next: number; base: string; size: number; length: number };

/** A number with its unit, before its kind is known. */
interface Figure extends Omit<NumberRead, 'value'> {
  first: number;
  /** Null for an article: "um ano". */
  value: number | null;
  unit?: Unit;
  currency?: string;
  counted: boolean;
}

type Read<T> = { found: T; next: number } | null;

/** A line break is a token too, so nothing is read across two notes. */
const TOKEN = /(?:US|U|R)\$|\d+(?:[.,]\d+)*|\p{L}[\p{L}\p{N}]*|\S|\n/giu;
const YEAR = /^(?:19|20)\d{2}$/;
const DATE_END = '(?![\\p{L}\\p{N}])';
/** "03/2020", "10/03/2020". */
const DAY_FIRST = new RegExp(
  `(?:(\\d{1,2})[/.-])?(\\d{1,2})[/.-]((?:19|20)\\d{2})${DATE_END}`,
  'uy'
);
/** "10/3/20". */
const SHORT_YEAR = new RegExp(`(\\d{1,2})/(\\d{1,2})/(\\d{2})${DATE_END}`, 'uy');
/** "2020-03", "2020-03-10". */
const YEAR_FIRST = new RegExp(
  `((?:19|20)\\d{2})[-/](\\d{1,2})(?:[-/](\\d{1,2}))?${DATE_END}`,
  'uy'
);
const MONTH_NAME = new RegExp(
  '^(?:jan(?:eiro|uary)?|fev(?:ereiro)?|feb(?:ruary)?|mar(?:ço|co|ch)?|abr(?:il)?|apr(?:il)?|' +
    'maio?|may|junh?o?|june|julh?o?|july|ago(?:sto)?|aug(?:ust)?|set(?:embro)?|' +
    'sep(?:tember)?|out(?:ubro)?|oct(?:ober)?|nov(?:embro|ember)?|dez(?:embro)?|dec(?:ember)?)$'
);
/** Two numbers written as one: "12x36", "24/7", "1:1", "2/3". */
const PAIR = /(\d{1,2})(x| x |[/:])(\d{1,2})(?![\p{L}\p{N}/:]|[.,]\d)/iuy;
const PLURAL = /^(?:\p{L}{3,}s|people|men|women|children|staff)$/u;

/** "1.200" and "1,200" are 1200 and "1,5" is 1.5; null for anything else, such as "1.2.3". */
function digitsValue(digits: string): number | null {
  const parts = /^([1-9]\d{0,2}([.,])\d{3}(?:\2\d{3})*|\d+)(?:[.,](\d+))?$/.exec(digits);
  return parts && Number(`${parts[1]!.replace(/[.,]/g, '')}.${parts[3] ?? 0}`);
}

/** The factor told by a verb or adverb: "dobrou", "triplicado", "doubled", "fivefold". */
function toldFactor(word: string): number | undefined {
  if (word === 'twice') return 2;
  const fold = /^(\p{L}+)fold$/u.exec(word);
  if (fold) return NUMBER_WORDS.get(fold[1]!);
  const verb = /^(\p{L}+?)(?:ic)?(?:o|ou|u?ei|ar|ando|ava|avam|aram|amos|ad[oa]s?|ed|ing)$/u.exec(
    word
  );
  // "duplo" describes a thing more often than a result.
  return verb && word !== 'duplo' ? MULTIPLIED.get(verb[1]!) : undefined;
}

class QuantityReader {
  private readonly tokens: Token[] = [];

  constructor(private readonly text: string) {
    let end = -1;
    for (const { 0: written, index } of text.matchAll(TOKEN)) {
      const glued = index === end;
      end = index + written.length;
      this.tokens.push({ text: written, word: written.toLowerCase(), start: index, end, glued });
    }
  }

  read(): Quantity[] {
    const items: (Quantity | Figure)[] = [];
    for (let i = 0; i < this.tokens.length; ) {
      const read =
        this.date(i) ?? this.pair(i) ?? this.fraction(i) ?? this.figure(i) ?? this.told(i);
      if (read) items.push(...[read.found].flat());
      i = read?.next ?? i + 1;
    }
    const figures = items.filter((item): item is Figure => 'first' in item);
    for (let index = figures.length - 2; index >= 0; index -= 1) {
      this.shareRange(figures[index]!, figures[index + 1]!);
    }
    const quantities: Quantity[] = [];
    let previous: Figure | undefined;
    for (const item of items) {
      if (!('first' in item)) {
        quantities.push(item);
        continue;
      }
      const inList =
        quantities.at(-1)?.kind === 'label' &&
        previous !== undefined &&
        item.first === previous.next + 1 &&
        !this.isFrequency(item.next) &&
        this.is(previous.next, 'e and ou or , / a to -');
      quantities.push({ ...this.classify(item, inList), text: this.written(item) });
      previous = item;
    }
    return quantities;
  }

  // Tokens

  private word(i: number): string {
    return this.tokens[i]?.word ?? '';
  }

  private is(i: number, options: string): boolean {
    return this.word(i) !== '' && options.split(' ').includes(this.word(i));
  }

  private written({ first, next }: { first: number; next: number }): string {
    return this.text
      .slice(this.tokens[first]!.start, this.tokens[next - 1]!.end)
      .replace(/\s+/g, ' ')
      .replace(' %', '%');
  }

  /** Matches a sticky pattern where the token starts. */
  private match(i: number, pattern: RegExp): { parts: RegExpExecArray; next: number } | null {
    pattern.lastIndex = this.tokens[i]!.start;
    const parts = pattern.exec(this.text);
    if (!parts) return null;
    const next = this.tokens.findIndex(({ start }) => start >= pattern.lastIndex);
    return { parts, next: next < 0 ? this.tokens.length : next };
  }

  /** Whether what the number counts or measures comes next: "30 clientes", "40 mil km". */
  private counts(i: number, scale = 1): boolean {
    const at = this.is(i, '+') || (scale > 1 && this.is(i, 'de of')) ? i + 1 : i;
    const word = this.word(at);
    return MEASURES.has(word) || (PLURAL.test(word) && !NOT_COUNTED.has(word));
  }

  // Dates and names

  private date(i: number): Read<Quantity> {
    const dayFirst = this.match(i, DAY_FIRST) ?? this.match(i, SHORT_YEAR);
    if (dayFirst) {
      const [, day, month, year] = dayFirst.parts;
      const fullYear = Number(year!.length === 2 ? `20${year}` : year);
      return this.dateOf(i, dayFirst.next, fullYear, Number(month), Number(day ?? 0));
    }
    const yearFirst = this.match(i, YEAR_FIRST);
    if (yearFirst) {
      const [, year, month, day] = yearFirst.parts;
      return this.dateOf(i, yearFirst.next, Number(year), Number(month), Number(day ?? 0));
    }
    // "março de 2020", "mar/2020", "10 de março de 2020"
    const day = /^\d{1,2}$/.test(this.word(i)) ? Number(this.word(i)) : 0;
    const name = !day ? i : this.is(i + 1, 'de') ? i + 2 : i + 1;
    if (!MONTH_NAME.test(this.word(name))) return null;
    // The year of a range comes after its last month: "de março a julho de 2020".
    const last = this.is(name + 1, '.') ? name + 2 : name + 1;
    const inRange = RANGE.has(this.word(last)) && MONTH_NAME.test(this.word(last + 1));
    let year = inRange ? last + 2 : name + 1;
    while (this.is(year, '. , / - de of')) year += 1;
    // "set 2020 metas" has no date. A month without a year is not read at all.
    if (!YEAR.test(this.word(year)) || this.counts(year + 1)) return null;
    const { month } = parseResumeMonth(`${this.word(name)} ${this.word(year)}`)!;
    return this.dateOf(i, inRange ? last : year + 1, Number(this.word(year)), month!, day);
  }

  private dateOf(
    first: number,
    next: number,
    year: number,
    month: number,
    day: number
  ): Read<Quantity> {
    if (month > 12 && day && day <= 12) return this.dateOf(first, next, year, day, month);
    if (month < 1 || month > 12 || day > 31) return null;
    const ofMonth = { kind: 'date' as const, value: `${year}-${month}` };
    return {
      found: {
        ...ofMonth,
        value: day ? `${ofMonth.value}-${day}` : ofMonth.value,
        text: this.written({ first, next }),
        implies: [...(day ? [ofMonth] : []), { kind: 'year', value: year }]
      },
      next
    };
  }

  /** Shifts say two durations, "1/3" is a fraction and "1:1" a name. */
  private pair(i: number): Read<Quantity[]> {
    const { parts, next } = this.match(i, PAIR) ?? {};
    if (!parts || !next) return null;
    const [, first, sign, second] = parts;
    const [a, b] = [Number(first), Number(second)];
    const text = this.written({ first: i, next });
    const duration = (value: number, unit: 'second' | 'day'): Quantity => ({
      kind: 'duration',
      value,
      unit,
      text,
      length: value * (unit === 'second' ? 3600 : 1)
    });
    if (a === 24 && b === 7) return { found: [duration(a, 'second'), duration(b, 'day')], next };
    if (sign!.trim().toLowerCase() === 'x') {
      // "12x36" is in hours, "6x1" in days.
      const unit = b > 7 ? 'second' : 'day';
      return { found: [duration(a, unit), duration(b, unit)], next };
    }
    if (sign === ':') return { found: [{ kind: 'name', value: `${a}:${b}`, text }], next };
    return a < b && b <= 10 ? { found: [this.part(a, b, text)], next } : null;
  }

  private part(numerator: number, denominator: number, text: string): Quantity {
    const value = Math.round((numerator / denominator) * 1e4) / 100;
    return { kind: 'percent', value, text };
  }

  /** "um terço", "two thirds", "by a quarter". */
  private fraction(i: number): Read<Quantity> {
    const alone = this.is(i, 'terço');
    const numerator = alone || this.is(i, 'a') ? 1 : NUMBER_WORDS.get(this.word(i));
    const at = alone ? i : this.is(i + 1, '-') ? i + 2 : i + 1;
    const denominator = DENOMINATORS.get(this.word(at));
    if (!numerator || numerator > 4 || !denominator) return null;
    const next = at + 1;
    // "a third language" and "in one quarter" are not fractions, nor is "a third party".
    const clear =
      this.is(at, 'terço terços') ||
      this.is(i - 1, 'by') ||
      this.is(next, 'of') ||
      (denominator !== 4 && !this.is(i, 'a'));
    if (!clear || this.is(next, 'party parties person -')) return null;
    return { found: this.part(numerator, denominator, this.written({ first: i, next })), next };
  }

  /** Quantities told without a number, and names written with digits. */
  private told(i: number): Read<Quantity> {
    const word = this.word(i);
    const found = (quantity: Omit<Quantity, 'text'>): Read<Quantity> => ({
      found: { ...quantity, text: this.tokens[i]!.text },
      next: i + 1
    });
    const scale = SCALES.get(word);
    if (scale) return found({ kind: 'vague', value: scale.vague });
    if (/^(?:metade|half|halv(?:ed|ing))$/.test(word)) return found({ kind: 'percent', value: 50 });
    const factor = toldFactor(word);
    if (factor) {
      const kind = word === 'twice' && this.isFrequency(i + 1) ? 'times' : 'factor';
      return found({ kind, value: factor });
    }
    // "80 m2" is an area.
    return /\d/.test(word) && !/^[ck]?m[23]$/.test(word)
      ? found({ kind: 'name', value: word, label: word })
      : null;
  }

  // Numbers

  /** A number below 1000 in words, or any number in digits. */
  private small(i: number): NumberRead | null {
    if (/^\d/.test(this.word(i))) {
      const value = digitsValue(this.word(i));
      return value === null ? null : { value, next: i + 1, scale: 1, digits: this.word(i) };
    }
    let value = 0;
    let next = i;
    /** The next part must be smaller: "cento e vinte", but not "dois e três". */
    let room = 1000;
    for (;;) {
      const at = value && this.is(next, 'e and -') ? next + 1 : next;
      const hundred = this.is(at + 1, 'hundred');
      const part = hundred && this.is(at, 'a') ? 1 : NUMBER_WORDS.get(this.word(at));
      if (!part || part >= room || (part === 1 && !value && !hundred)) break;
      value += hundred && part < 10 ? part * 100 : part;
      next = hundred && part < 10 ? at + 2 : at + 1;
      room = value >= 100 && value % 100 === 0 ? 100 : part >= 20 ? 10 : 0;
    }
    return value ? { value, next, scale: 1 } : null;
  }

  private scale(i: number): number | undefined {
    // "10M" are millions, "10 m" are metres and "10 mm" millimetres.
    if (/^mm?$/.test(this.tokens[i]?.text ?? '')) return undefined;
    return SCALES.get(this.word(i))?.size ?? SHORT_SCALES.get(this.word(i));
  }

  /** Index after "e meio" or "and a half"; 0 when it is not there. */
  private afterHalf(i: number): number {
    if (this.is(i, 'e') && this.is(i + 1, 'meio meia')) return i + 2;
    return this.is(i, 'and') && this.is(i + 1, 'a') && this.is(i + 2, 'half') ? i + 3 : 0;
  }

  /** "meio milhão", "half a million", "um quarto de milhão". */
  private partOfScale(i: number): NumberRead | null {
    let at = this.is(i, 'um uma a one') ? i + 1 : i;
    const part = PARTS.get(this.word(at));
    at += this.is(at + 1, 'de of') ? 2 : 1;
    if (this.is(at, 'a um uma')) at += 1;
    const scale = SCALES.get(this.word(at))?.size;
    return part && scale ? { value: part * scale, next: at + 1, scale } : null;
  }

  /** A number with its scale, which must be smaller than `below` ("200 mil" after "1 milhão e"). */
  private number(i: number, currency?: string, below = Infinity): NumberRead | null {
    const part = this.partOfScale(i);
    if (part) return part;
    const one = this.is(i, 'um uma one');
    if (one && this.afterHalf(i + 1)) {
      return { value: 1.5, next: this.afterHalf(i + 1), scale: 1 };
    }
    const article = one || (this.is(i, 'a') && !this.is(i + 1, 'mil'));
    const first =
      this.small(i) ??
      (article && SCALES.has(this.word(i + 1)) ? { value: 1, next: i + 1, scale: 1 } : null) ??
      (this.is(i, 'mil') ? { value: 1, next: i, scale: 1 } : null);
    if (!first) return null;

    const scale = this.scale(first.next);
    if (scale && scale >= below) return null;
    const next = scale ? first.next + 1 : first.next;
    const value = Math.round(first.value * (scale ?? 1) * 1e6) / 1e6;
    const half = this.afterHalf(next);
    if (half) return { value: value + (scale ?? 1) / 2, next: half, scale: scale ?? 1 };
    if (!scale) return first;
    const joined = this.is(next, 'e and');
    const rest = scale < 1000 ? null : this.number(joined ? next + 1 : next, undefined, scale);
    // "2 mil e 500 peças" is 2500; "10 mil e 3 gerentes" and "R$ 10 mil e 300 clientes" are two.
    const adds =
      rest &&
      rest.value < scale &&
      (rest.digits === undefined || (joined && rest.value % 100 === 0)) &&
      !(currency && this.counts(rest.next));
    return adds ? { value: value + rest.value, next: rest.next, scale } : { value, next, scale };
  }

  private figure(i: number): Read<Figure | Quantity> {
    let currency =
      CURRENCIES.get(this.word(i)) ?? (/^\p{Sc}$/u.test(this.word(i)) ? this.word(i) : undefined);
    const number = this.number(currency ? i + 1 : i, currency);
    if (!number) return currency ? null : this.length(i);
    let unit: Unit | undefined;
    let { next } = number;
    if (!currency) {
      const after = number.scale > 1 && this.is(next, 'de of') ? next + 1 : next;
      currency = CURRENCIES.get(this.word(after));
      // In "de 10 R$ 20" the currency is of the next number.
      if (currency && /^\d/.test(this.word(after + 1))) currency = undefined;
      if (currency) next = after + 1;
      else unit = this.unit(next, number);
    }
    if (!currency && !unit && this.isNameWithNumber(number)) {
      const text = this.written({ first: i, next: next + 1 });
      return { found: { kind: 'name', value: text.toLowerCase(), text }, next: next + 1 };
    }
    next = unit?.next ?? next;
    const counted = !unit && !currency && this.counts(next, number.scale);
    return { found: { ...number, first: i, next, unit, currency, counted }, next };
  }

  /** "5S", "3D", "2FA": not a measure such as "10kg", nor a slip such as "30clientes". */
  private isNameWithNumber({ digits, next, scale }: NumberRead): boolean {
    const after = this.tokens[next];
    return (
      Boolean(digits && scale === 1 && after?.glued && /^\p{L}{1,2}$/u.test(after.word)) &&
      (after!.text === 'G' || !MEASURES.has(after!.word))
    );
  }

  // Units

  private unit(i: number, { value, digits }: NumberRead): Unit | undefined {
    if (this.is(i, '% percent porcento')) return { kind: 'percent', next: i + 1 };
    if (this.is(i, 'por per') && this.is(i + 1, 'cento cent')) {
      return { kind: 'percent', next: i + 2 };
    }
    // In Portuguese "times" are teams, so the word alone says nothing.
    const comparison = /^(?:more|as|the|\p{L}+er)$/u.test(this.word(i + 1));
    if (
      this.is(i, 'x vez vezes') ||
      (this.is(i, 'times') && (comparison || this.isFrequency(i + 1)))
    ) {
      return { kind: this.isFrequency(i + 1) ? 'times' : 'factor', next: i + 1 };
    }
    const hyphen = this.is(i, '-') && this.tokens[i]!.glued;
    if (hyphen && this.is(i + 1, 'fold')) return { kind: 'factor', next: i + 2 };
    if (digits) {
      const mark = this.is(i, '.') && this.is(i + 1, 'º ª') ? i + 1 : i;
      const glued = this.tokens[mark]?.glued;
      if (this.is(mark, 'º ª') || (glued && this.is(mark, '° o a st nd rd th'))) {
        return { kind: 'ordinal', next: mark + 1 };
      }
    }
    const at = hyphen ? i + 1 : i;
    const time = TIME_UNITS.get(this.word(at));
    // "9 ano" is a school year typed in a hurry, and "5S" a method.
    const fits = time && (time.form !== 'singular' || value < 2 || hyphen);
    return fits && this.tokens[at]!.text !== 'S' ? this.duration(at, value) : undefined;
  }

  /** "por semana", "a week", "/dia", "mensais". */
  private isFrequency(i: number): boolean {
    return (
      TIME_UNITS.has(this.word(i)) ||
      /^(?:di[aá]ri|daily|seman|week|mens|month|anua|year)/.test(this.word(i)) ||
      (this.is(i, 'por ao à a na no per each every /') && TIME_UNITS.has(this.word(i + 1)))
    );
  }

  /** The length of `amount` times the unit at `i`, with what is added to it after. */
  private duration(i: number, amount: number): Unit {
    const { base, size } = TIME_UNITS.get(this.word(i))!;
    const found = { kind: 'duration' as const, base, size };
    const length = amount * size;
    const half = this.afterHalf(i + 1);
    if (half) return { ...found, length: length + size / 2, next: half };
    // "2 anos e 3 meses"
    if (base === 'month' && size === 12 && this.is(i + 1, 'e and')) {
      const months = this.is(i + 2, 'um one') ? { value: 1, next: i + 3 } : this.small(i + 2);
      if (months && this.is(months.next, 'mês mes meses month months')) {
        return { ...found, length: length + months.value, next: months.next + 1 };
      }
    }
    return { ...found, length, next: i + 1 };
  }

  /** "um ano", "one-year", "in a week", "meia hora", "half a year". */
  private length(i: number): Read<Figure> {
    const article =
      this.is(i, 'um uma num numa one') ||
      (this.is(i, 'a an') && LENGTH_BEFORE.has(this.word(i - 1)));
    let at = article ? i + 1 : i;
    const half = this.is(at, 'meio meia half');
    if (half) at += 1;
    if (this.is(at, half ? '- a an' : '-')) at += 1;
    // "um segundo idioma" is an ordinal, "um dia a dia" the routine and "meio dia" is noon.
    const other =
      this.is(at, 'segundo second') ||
      (this.is(at, 'dia') && (half || (this.is(at + 1, 'a') && this.is(at + 2, 'dia'))));
    if (!(article || half) || other || TIME_UNITS.get(this.word(at))?.form !== 'singular') {
      return null;
    }
    const unit = this.duration(at, half ? 0.5 : 1);
    const { next } = unit;
    return { found: { first: i, next, value: null, scale: 1, unit, counted: false }, next };
  }

  // From figures to quantities

  /** In "de 3 a 5 mil" and "R$ 2 a 4 milhões", what is written once is for both ends. */
  private shareRange(from: Figure, to: Figure): void {
    if (to.first !== from.next + 1 || from.value === null || to.value === null) return;
    const joined =
      RANGE.has(this.word(from.next)) ||
      (this.is(from.next, 'e and') &&
        (this.is(from.first - 1, 'entre between') || (from.currency && !to.counted)));
    if (!joined || from.unit) return;
    if (from.scale === 1 && to.scale > 1 && from.value < to.value / to.scale) {
      from.value *= to.scale;
      from.scale = to.scale;
      from.digits = undefined;
    }
    if (from.currency) {
      if (!to.unit && !to.counted) to.currency ??= from.currency;
      return;
    }
    // "vendi 30 a R$ 500" is a price; "10 a 15 mil reais" is a range.
    if (to.currency && !CURRENCIES.has(this.word(to.first))) from.currency = to.currency;
    if (to.unit?.kind === 'duration') {
      from.unit = { ...to.unit, next: from.next, length: from.value * to.unit.size };
    } else if (to.unit) {
      from.unit = { ...to.unit, next: from.next };
    }
    from.counted ||= to.counted;
  }

  private classify(figure: Figure, inList: boolean): Omit<Quantity, 'text'> {
    const { first, value, unit, currency, counted, digits } = figure;
    if (currency) return { kind: 'money', value, unit: currency };
    if (unit?.kind === 'duration') {
      const { base, size, length } = unit;
      // "2 anos e 3 meses" also says 2 years.
      const years = size === 12 && length > 12 ? Math.floor(length / 12) * 12 : length;
      const whole = value !== null && length === value * size;
      return {
        kind: 'duration',
        value: whole ? value : null,
        unit: base,
        length,
        implies:
          years === length ? [] : [{ kind: 'duration', value: null, unit: base, length: years }]
      };
    }
    if (unit) {
      // "3x" and "3 vezes" also say three times; "triplicou" does not.
      return {
        kind: unit.kind,
        value,
        implies: unit.kind === 'factor' ? [{ kind: 'times', value }] : []
      };
    }
    const kind = counted ? 'count' : 'bare';
    if (!digits) return { kind, value };
    if (YEAR.test(digits) && this.isYear(figure)) return { kind: 'year', value };
    const owner = this.owner(first);
    const label = `${owner}${value}`;
    // "covid-19", "UTF-8"
    const hyphen = this.is(first - 1, '-') && this.tokens[first]!.glued && /\p{L}/u.test(owner);
    return LABELLED.has(owner) || inList || hyphen
      ? { kind: 'label', value, label, implies: counted ? [{ kind, value }] : [] }
      : { kind, value, label };
  }

  /** The word a number may belong to: "lei" in "Lei Federal nº 14.133", "iso" in "ISO-9001". */
  private owner(first: number): string {
    let i = first - 1;
    while (
      LABEL_FILLERS.has(this.word(i)) ||
      (this.is(i, '-') && this.tokens[i]!.glued) ||
      (this.is(i, '.') && this.is(i - 1, 'art n nº'))
    ) {
      i -= 1;
    }
    return this.word(i);
  }

  /** Whether 2021 is a year there ("desde 2021"), not an amount ("2021 clientes"). */
  private isYear({ first, counted }: Figure): boolean {
    const before = this.word(first - 1);
    if (this.is(first - 1, 'desde since during durante')) return true;
    // "Em 2021 clientes novos chegaram" starts with the year.
    if (this.is(first - 1, 'em in') && (first === 1 || this.is(first - 2, '. ; ! \n'))) return true;
    return !(
      counted ||
      APPROXIMATE.has(before) ||
      (this.is(first - 1, 'de of') && MEASURED.has(this.word(first - 2)))
    );
  }
}

export function readQuantities(text: string): Quantity[] {
  return new QuantityReader(text.normalize('NFC')).read();
}
