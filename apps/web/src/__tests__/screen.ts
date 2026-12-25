import { vi } from 'vitest';

/** Answers the page's media queries for a screen, which jsdom does not have. */
export function stubScreen({ width = 1440, touch = false } = {}): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width: (\d+)px/.exec(query);
    const min = /min-width: (\d+)px/.exec(query);
    const fits = (!max || width <= Number(max[1])) && (!min || width >= Number(min[1]));
    const matches =
      Boolean(max || min || query.includes('pointer')) &&
      fits &&
      (!query.includes('pointer: coarse') || touch);
    return { matches, media: query, addEventListener() {}, removeEventListener() {} };
  });
}
