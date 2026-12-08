export type DiffTokenType = 'same' | 'removed' | 'added';

export interface DiffToken {
  text: string;
  type: DiffTokenType;
}

const MAX_DIFF_CELLS = 40_000;

/**
 * Word-level diff from `original` to `updated`, designed for short resume bullets
 * and summaries. Words are compared case-insensitively (unchanged words keep the
 * updated spelling), and each change lists the removed words before the added
 * ones. Adjacent words of the same type are merged and joined by single spaces.
 */
export function diffWords(original: string, updated: string): DiffToken[] {
  const before = original.split(/\s+/).filter(Boolean);
  const after = updated.split(/\s+/).filter(Boolean);
  const m = before.length;
  const n = after.length;

  const raw: DiffToken[] = [];
  if (m * n > MAX_DIFF_CELLS) {
    if (m) raw.push({ text: before.join(' '), type: 'removed' });
    if (n) raw.push({ text: after.join(' '), type: 'added' });
  } else {
    const same = (i: number, j: number) => before[i].toLowerCase() === after[j].toLowerCase();
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = same(i, j) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < m || j < n) {
      if (i < m && j < n && same(i, j)) {
        raw.push({ text: after[j], type: 'same' });
        i++;
        j++;
      } else if (i < m && (j >= n || dp[i + 1][j] >= dp[i][j + 1])) {
        raw.push({ text: before[i], type: 'removed' });
        i++;
      } else {
        raw.push({ text: after[j], type: 'added' });
        j++;
      }
    }
  }

  // Inside a run of changes, show everything removed before everything added.
  const ordered: DiffToken[] = [];
  let pending: DiffToken[] = [];
  const flush = () => {
    ordered.push(
      ...pending.filter(({ type }) => type === 'removed'),
      ...pending.filter(({ type }) => type === 'added')
    );
    pending = [];
  };
  for (const token of raw) {
    if (token.type === 'same') {
      flush();
      ordered.push(token);
    } else {
      pending.push(token);
    }
  }
  flush();

  const merged: DiffToken[] = [];
  for (const token of ordered) {
    const previous = merged.at(-1);
    if (previous?.type === token.type) previous.text += ` ${token.text}`;
    else merged.push({ ...token });
  }
  return merged;
}
