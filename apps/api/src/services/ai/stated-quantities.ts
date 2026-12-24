import { containsEquivalentTerm } from './evidence-guard.js';
import { readQuantities, type Quantity, type QuantityKind } from './quantities.js';

/*
 * Compares the quantities of a rewrite with those a person stated, by value and kind: "vinte"
 * is "20", "10 mil" is "10.000" but not "10", and "Windows 11" says nothing about 11 clients.
 * Only the bullet suggestions use it, because their sources are whatever a person typed.
 */

/** The period of a record. It supports dates, years and its own length, never an amount. */
export interface StatedPeriod {
  dates: string[];
  /** Its length in months, in each way of counting it (see `periodMonths`). */
  months: number[];
}

/**
 * Rough notes often leave out what a number is of, and a rewrite may do so too. Besides its own
 * kind, each kind takes the same value from these.
 */
const ALSO_FROM: Partial<Record<QuantityKind, readonly QuantityKind[]>> = {
  bare: ['count', 'money', 'duration', 'times'],
  count: ['bare', 'times'],
  money: ['bare'],
  times: ['bare', 'count', 'duration'],
  duration: ['bare', 'count', 'times'],
  ordinal: ['bare', 'label'],
  label: ['bare', 'count', 'ordinal']
};

type Meaning = Omit<Quantity, 'text'>;

/** "$" is read as the dollar or the real; an amount without a currency, as reais or "$". */
function sameCurrency(stated: string | undefined, claimed: string | undefined): boolean {
  if (stated === undefined) return claimed === 'BRL' || claimed === '$';
  if (stated === '$') return claimed === 'BRL' || claimed === 'USD' || claimed === '$';
  return stated === claimed || (stated === 'USD' && claimed === '$');
}

function supports(stated: Meaning, claimed: Meaning): boolean {
  if (stated.kind === 'duration' && claimed.kind === 'duration') {
    return stated.unit === claimed.unit && stated.length === claimed.length;
  }
  // "OAuth2" and "OAuth 2.0"
  if (stated.kind === 'name' || claimed.kind === 'name') {
    if (stated.label !== undefined && stated.label === claimed.label) return true;
  }
  if (stated.value === null || stated.value !== claimed.value) return false;
  if (claimed.kind === 'money' && !sameCurrency(stated.unit, claimed.unit)) return false;
  return stated.kind === claimed.kind || Boolean(ALSO_FROM[claimed.kind]?.includes(stated.kind));
}

/** Quantities of a text that the person did not state, as written in it. */
export function unstatedQuantities(
  value: string,
  sources: string[],
  period: StatedPeriod
): string[] {
  const withImplied = (quantity: Quantity): Meaning[] => [quantity, ...(quantity.implies ?? [])];
  const stated = [
    ...sources.flatMap(readQuantities).flatMap(withImplied),
    ...period.dates
      .flatMap(readQuantities)
      .flatMap(withImplied)
      .filter(({ kind }) => kind === 'date' || kind === 'year'),
    ...period.months.map(
      (length): Meaning => ({ kind: 'duration', value: null, unit: 'month', length })
    )
  ];
  const isStated = (claimed: Quantity) =>
    stated.some((quantity) => supports(quantity, claimed)) ||
    // "K8s" for "Kubernetes"
    (claimed.kind === 'name' &&
      sources.some((source) => containsEquivalentTerm(source, String(claimed.value))));
  return [
    ...new Set(
      readQuantities(value)
        .filter((quantity) => !isStated(quantity))
        .map(({ text }) => text)
    )
  ];
}
