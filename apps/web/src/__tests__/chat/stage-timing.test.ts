// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@contrate-me/shared';
import {
  expectedSeconds,
  formatSeconds,
  rememberStage
} from '../../features/chat/state/stage-timing.js';

const flash: ModelChoice = { model: 'deepseek-flash', reasoning: 'off' };
const flashHigh: ModelChoice = { model: 'deepseek-flash', reasoning: 'high' };
const sol: ModelChoice = { model: 'gpt-6.2-sol', reasoning: 'off' };

describe('stage timing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('returns null before a stage was ever timed', () => {
    expect(expectedSeconds('drafting', flash)).toBeNull();
  });

  it('remembers the rounded duration of the last run', () => {
    rememberStage('drafting', flash, 12.6);
    expect(expectedSeconds('drafting', flash)).toBe(13);
  });

  it('keeps only the latest duration for the same stage and model', () => {
    rememberStage('drafting', flash, 30);
    rememberStage('drafting', flash, 20);
    expect(expectedSeconds('drafting', flash)).toBe(20);
  });

  it('keeps separate durations per stage, model and thinking level', () => {
    rememberStage('drafting', flash, 10);
    rememberStage('drafting', flashHigh, 40);
    rememberStage('drafting', sol, 25);
    rememberStage('polishing', flash, 8);
    expect(expectedSeconds('drafting', flash)).toBe(10);
    expect(expectedSeconds('drafting', flashHigh)).toBe(40);
    expect(expectedSeconds('drafting', sol)).toBe(25);
    expect(expectedSeconds('polishing', flash)).toBe(8);
    expect(expectedSeconds('questions', flash)).toBeNull();
  });

  it('survives a reload because durations live in localStorage', async () => {
    rememberStage('analyzing', flash, 15);
    vi.resetModules();
    const fresh = await import('../../features/chat/state/stage-timing.js');
    expect(fresh.expectedSeconds('analyzing', flash)).toBe(15);
  });

  it('does not mention durations shorter than five seconds', () => {
    rememberStage('questions', flash, 4.4);
    expect(expectedSeconds('questions', flash)).toBeNull();
    rememberStage('questions', flash, 5);
    expect(expectedSeconds('questions', flash)).toBe(5);
  });

  it('ignores corrupt or non-object stored data', () => {
    localStorage.setItem('chat-stage-seconds', '{oops');
    expect(expectedSeconds('drafting', flash)).toBeNull();
    localStorage.setItem('chat-stage-seconds', 'null');
    expect(expectedSeconds('drafting', flash)).toBeNull();
    localStorage.setItem(
      'chat-stage-seconds',
      JSON.stringify({ 'drafting:deepseek-flash:off': 'x' })
    );
    expect(expectedSeconds('drafting', flash)).toBeNull();
  });

  it('recovers from corrupt stored data on the next remembered run', () => {
    localStorage.setItem('chat-stage-seconds', '{oops');
    rememberStage('drafting', flash, 9);
    expect(expectedSeconds('drafting', flash)).toBe(9);
  });

  it('does not throw when storage refuses writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(() => rememberStage('drafting', flash, 9)).not.toThrow();
    expect(expectedSeconds('drafting', flash)).toBeNull();
  });
});

describe('formatSeconds', () => {
  it.each([
    [0, '0 s'],
    [7.4, '7 s'],
    [59.4, '59 s'],
    [59.6, '1 min'],
    [60, '1 min'],
    [61, '1 min 1 s'],
    [125, '2 min 5 s'],
    [180, '3 min']
  ])('formats %s seconds as "%s"', (seconds, text) => {
    expect(formatSeconds(seconds)).toBe(text);
  });
});
