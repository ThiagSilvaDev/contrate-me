// @vitest-environment jsdom
import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderPage } from '../render.js';

describe('the page', () => {
  beforeAll(() => {
    document.body.innerHTML = renderPage();
  });

  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];

  it('has one main heading, and never skips a level', () => {
    const levels = all('h1, h2, h3, h4').map(({ tagName }) => Number(tagName[1]));
    expect(levels.filter((level) => level === 1)).toEqual([1]);
    levels.reduce((previous, level) => {
      expect(level - previous).toBeLessThanOrEqual(1);
      return level;
    }, 0);
  });

  it('links to places that exist, on this site', () => {
    const links = all('a').map((link) => link.getAttribute('href') ?? '');
    for (const href of links.filter((link) => link.startsWith('#'))) {
      expect([href, document.querySelector(href) !== null]).toEqual([href, true]);
    }
    expect(new Set(links.filter((link) => !link.startsWith('#')))).toEqual(
      new Set(['/', '/login'])
    );
    // The app's sign-in page sends people here.
    expect(document.querySelector('#convite form')).not.toBeNull();
  });

  it('has nothing that the security policy of the server refuses', () => {
    const file = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const whole = new DOMParser().parseFromString(
      file.replace('<!--page-->', () => renderPage()),
      'text/html'
    );
    const refused = [...whole.querySelectorAll('*')].flatMap((element) => [
      ...(element.matches('style, script:not([src])') ? [element.outerHTML] : []),
      ...[...element.attributes]
        .filter(
          ({ name, value }) =>
            name === 'style' ||
            name.startsWith('on') ||
            (/^(src|srcset|href|action)$/.test(name) && /^(\w+:|\/\/)/.test(value))
        )
        .map(({ name, value }) => `${name}="${value}"`)
    ]);
    expect(refused).toEqual([]);
  });

  it('names every field, and tells the two forms apart', () => {
    const fields = all('input') as HTMLInputElement[];
    for (const field of fields) expect(field.labels?.length).toBe(1);
    const ids = all('[id]').map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const described of all('[aria-describedby]')) {
      for (const id of described.getAttribute('aria-describedby')!.split(' ')) {
        expect(document.getElementById(id)).not.toBeNull();
      }
    }
  });

  it('starts with one job chosen, whose résumé is there without any script', () => {
    const chosen = all('[data-resume-demo] input:checked') as HTMLInputElement[];
    expect(chosen.map(({ value }) => value)).toEqual(['financeiro']);
    const sheets = all('[data-job]').map(({ dataset }) => dataset.job);
    expect(sheets[0]).toBe('financeiro');
    // The rules that show each one are in the stylesheet.
    const styles = fs.readFileSync(new URL('../page.css', import.meta.url), 'utf8');
    for (const job of sheets) {
      expect(styles).toContain(`[value='${job}']:checked) [data-job='${job}']`);
    }
  });
});
