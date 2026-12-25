// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animateResumeSwitch } from '../behavior/resume-switch.js';
import { renderPage } from '../render.js';

describe('the change from one résumé to another', () => {
  /** What moved, which jsdom does not do by itself. */
  const moved: Element[] = [];
  let demo: HTMLElement;

  beforeEach(() => {
    moved.length = 0;
    Element.prototype.animate = function (this: Element) {
      moved.push(this);
      return {} as Animation;
    };
    document.body.innerHTML = renderPage();
    demo = document.querySelector<HTMLElement>('[data-resume-demo]')!;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  function choose(job: string, reduced: boolean) {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    animateResumeSwitch(demo);
    const radio = demo.querySelector<HTMLInputElement>(`input[value="${job}"]`)!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('moves only the lines and the marks of the chosen one', () => {
    choose('logistica', false);
    const sheet = demo.querySelector('[data-job="logistica"]')!;
    expect(moved).toEqual([
      ...sheet.querySelectorAll('[data-line]'),
      ...sheet.querySelectorAll('mark')
    ]);
  });

  it('moves nothing for people who ask for less motion', () => {
    choose('logistica', true);
    expect(moved).toEqual([]);
  });
});
