import type { TailoringPlan } from '@contrate-me/shared';

/** The summary is always included in the generated résumé. */
export function copyReviewPlan(plan: TailoringPlan): TailoringPlan {
  const copy = structuredClone(plan);
  copy.summary.included = true;
  return copy;
}

/** Plans contain only JSON-compatible values, but comparing them need not serialize them. */
export function sameReviewValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, index) => sameReviewValue(value, b[index]))
    );
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameReviewValue(left[key], right[key]))
  );
}

export function acceptSavedPlan(
  current: TailoringPlan,
  unchangedSince: TailoringPlan,
  canonical: TailoringPlan
): { plan: TailoringPlan; baseline: TailoringPlan } {
  const baseline = copyReviewPlan(canonical);
  return {
    plan: sameReviewValue(current, unchangedSince) ? copyReviewPlan(baseline) : current,
    baseline
  };
}
