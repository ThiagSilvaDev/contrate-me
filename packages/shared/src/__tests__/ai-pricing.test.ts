import { describe, expect, it } from 'vitest';
import { AI_MODELS, estimateCostMicros, MODEL_PRICING } from '../index.js';

describe('MODEL_PRICING', () => {
  it('defines non-negative USD rates and an asOf date for every offered model', () => {
    for (const model of AI_MODELS) {
      const price = MODEL_PRICING[model];
      expect(price.inputPerM).toBeGreaterThan(0);
      expect(price.cachedInputPerM).toBeGreaterThanOrEqual(0);
      expect(price.cachedInputPerM).toBeLessThanOrEqual(price.inputPerM);
      expect(price.outputPerM).toBeGreaterThan(0);
      expect(price.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe('estimateCostMicros', () => {
  it('returns null when provider reported no usage', () => {
    expect(estimateCostMicros('deepseek-flash', {})).toBeNull();
    expect(
      estimateCostMicros('gpt-6.2-sol', {
        promptTokens: null,
        cachedTokens: null,
        cacheMissTokens: null,
        completionTokens: null,
        reasoningTokens: null
      })
    ).toBeNull();
  });

  it('prices cached vs uncached input using explicit cache misses (DeepSeek)', () => {
    // DeepSeek Flash: $0.30/1M uncached, $0.006/1M cached, $1.20/1M output
    // 1000 miss * 0.3 + 5000 hit * 0.006 + 500 out * 1.2 = 300 + 30 + 600 = 930 micros
    expect(
      estimateCostMicros('deepseek-flash', {
        promptTokens: 6000,
        cachedTokens: 5000,
        cacheMissTokens: 1000,
        completionTokens: 500
      })
    ).toBe(930);
  });

  it('derives uncached input as prompt minus cached when miss count is absent (OpenAI)', () => {
    // GPT-6.2 Sol: $2.00/1M uncached, $0.10/1M cached, $10.00/1M output
    // (3000 - 2000) * 2.0 + 2000 * 0.1 + 400 * 10.0 = 2000 + 200 + 4000 = 6200 micros
    expect(
      estimateCostMicros('gpt-6.2-sol', {
        promptTokens: 3000,
        cachedTokens: 2000,
        completionTokens: 400
      })
    ).toBe(6200);
  });

  it('prices all prompt tokens as uncached when cachedTokens is omitted', () => {
    // 1000 * 2.0 + 200 * 10.0 = 4000 micros
    expect(
      estimateCostMicros('gpt-6.2-sol', {
        promptTokens: 1000,
        completionTokens: 200
      })
    ).toBe(4000);
  });

  it('clamps derived uncached input at zero if cachedTokens exceeds promptTokens', () => {
    // 0 uncached + 1500 * 0.1 + 0 out = 150 micros
    expect(
      estimateCostMicros('gpt-6.2-sol', {
        promptTokens: 1000,
        cachedTokens: 1500,
        completionTokens: 0
      })
    ).toBe(150);
  });

  it('bills thinking tokens at the output rate without double-counting completionTokens', () => {
    // completionTokens already includes reasoningTokens: 800 * 10.0 = 8000 micros
    expect(
      estimateCostMicros('gpt-6.2-sol', {
        promptTokens: 0,
        completionTokens: 800,
        reasoningTokens: 500
      })
    ).toBe(8000);

    // If only reasoningTokens is present, it is still billed as output: 500 * 10.0 = 5000 micros
    expect(
      estimateCostMicros('gpt-6.2-sol', {
        reasoningTokens: 500
      })
    ).toBe(5000);
  });

  it('rounds fractional micro-dollars to the nearest integer', () => {
    // 100 cached * 0.006 = 0.6 -> rounds to 1
    expect(
      estimateCostMicros('deepseek-flash', {
        promptTokens: 100,
        cachedTokens: 100,
        completionTokens: 0
      })
    ).toBe(1);
  });
});
