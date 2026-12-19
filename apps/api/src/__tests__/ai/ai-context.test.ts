import { describe, expect, it } from 'vitest';
import { aiContext, getAiContext, withAiContext } from '../../services/ai/ai-context.js';

describe('aiContext', () => {
  it('returns an empty object outside a context', () => {
    expect(aiContext.getStore()).toBeUndefined();
    expect(getAiContext()).toEqual({});
  });

  it('merges nested patches without dropping outer fields or overwriting with undefined', () => {
    const inner = withAiContext({ applicationId: 'app-1' }, () =>
      withAiContext({ chatMessageId: 'msg-1' }, () =>
        withAiContext({ applicationId: undefined }, () => getAiContext())
      )
    );
    expect(inner).toEqual({ applicationId: 'app-1', chatMessageId: 'msg-1' });
    expect(getAiContext()).toEqual({});
  });

  it('allows an inner patch to override an outer field without mutating the outer context', () => {
    withAiContext({ applicationId: 'app-1', chatMessageId: 'msg-1' }, () => {
      const inner = withAiContext({ applicationId: 'app-2' }, () => getAiContext());
      expect(inner).toEqual({ applicationId: 'app-2', chatMessageId: 'msg-1' });
      expect(getAiContext()).toEqual({ applicationId: 'app-1', chatMessageId: 'msg-1' });
    });
  });

  it('isolates concurrent async operations', async () => {
    const [first, second] = await Promise.all([
      withAiContext({ applicationId: 'app-1', chatMessageId: 'msg-1' }, async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return getAiContext();
      }),
      withAiContext({ applicationId: 'app-2', chatMessageId: 'msg-2' }, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return getAiContext();
      })
    ]);
    expect(first).toEqual({ applicationId: 'app-1', chatMessageId: 'msg-1' });
    expect(second).toEqual({ applicationId: 'app-2', chatMessageId: 'msg-2' });
  });
});
