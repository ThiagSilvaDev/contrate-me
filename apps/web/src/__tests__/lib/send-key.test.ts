// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendsMessage } from '../../lib/send-key.js';
import { stubScreen } from '../screen.js';

const press = (init: KeyboardEventInit = {}) =>
  sendsMessage(new KeyboardEvent('keydown', { key: 'Enter', ...init }));

afterEach(() => vi.unstubAllGlobals());

describe('sendsMessage', () => {
  it('sends with Enter and breaks the line with Shift+Enter under a mouse', () => {
    stubScreen();
    expect(press()).toBe(true);
    expect(press({ shiftKey: true })).toBe(false);
    expect(press({ key: 'a' })).toBe(false);
  });

  it('breaks the line with Enter on touch screens, where Ctrl or Cmd+Enter still sends', () => {
    stubScreen({ width: 390, touch: true });
    expect(press()).toBe(false);
    expect(press({ ctrlKey: true })).toBe(true);
    expect(press({ metaKey: true })).toBe(true);
  });

  it('leaves the Enter that confirms a composed character alone', () => {
    stubScreen();
    expect(press({ isComposing: true })).toBe(false);
  });
});
