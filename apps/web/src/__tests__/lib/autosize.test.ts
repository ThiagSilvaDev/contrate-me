import { afterEach, describe, expect, it, vi } from 'vitest';
import { autosize } from '../../lib/autosize.js';

interface FakeTextarea {
  clientWidth: number;
  scrollHeight: number;
  style: { height: string };
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  triggerInput: () => void;
}

function createFakeTextarea(initial: { clientWidth: number; scrollHeight: number }): FakeTextarea {
  let inputListener: (() => void) | null = null;
  return {
    clientWidth: initial.clientWidth,
    scrollHeight: initial.scrollHeight,
    style: { height: '' },
    addEventListener: vi.fn((event: string, listener: () => void) => {
      if (event === 'input') inputListener = listener;
    }),
    removeEventListener: vi.fn((event: string, listener: () => void) => {
      if (event === 'input' && inputListener === listener) inputListener = null;
    }),
    triggerInput() {
      inputListener?.();
    }
  };
}

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  callback: ResizeObserverCallback;
  observed: Element[] = [];
  disconnected = false;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element) {
    this.observed.push(target);
  }

  disconnect() {
    this.disconnected = true;
  }

  trigger() {
    if (!this.disconnected) {
      this.callback([], this as unknown as ResizeObserver);
    }
  }
}

afterEach(() => {
  FakeResizeObserver.instances = [];
  vi.unstubAllGlobals();
});

describe('autosize', () => {
  it('does not lock height to 0px when mounted hidden and resizes once visible', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('getComputedStyle', () => ({
      boxSizing: 'border-box',
      borderTopWidth: '0px',
      borderBottomWidth: '0px',
      paddingTop: '8px',
      paddingBottom: '8px'
    }));

    const node = createFakeTextarea({ clientWidth: 0, scrollHeight: 0 });
    const action = autosize(node as unknown as HTMLTextAreaElement, 'Long bullet text');

    expect(node.style.height).toBe('');

    // Simulate switching to the Revisão Interativa tab (parent hidden={false})
    node.clientWidth = 640;
    node.scrollHeight = 112;
    FakeResizeObserver.instances[0].trigger();

    expect(node.style.height).toBe('112px');

    action.destroy();
    expect(FakeResizeObserver.instances[0].disconnected).toBe(true);
  });

  it('adds vertical border widths when box-sizing is border-box', () => {
    vi.stubGlobal('getComputedStyle', () => ({
      boxSizing: 'border-box',
      borderTopWidth: '1px',
      borderBottomWidth: '1px',
      paddingTop: '10px',
      paddingBottom: '10px'
    }));

    const node = createFakeTextarea({ clientWidth: 500, scrollHeight: 84 });
    const action = autosize(node as unknown as HTMLTextAreaElement, 'Summary text');

    expect(node.style.height).toBe('86px');

    action.destroy();
  });

  it('recalculates height when width changes and ignores height-only resize notifications', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('getComputedStyle', () => ({
      boxSizing: 'border-box',
      borderTopWidth: '0px',
      borderBottomWidth: '0px',
      paddingTop: '8px',
      paddingBottom: '8px'
    }));

    const node = createFakeTextarea({ clientWidth: 700, scrollHeight: 60 });
    const action = autosize(node as unknown as HTMLTextAreaElement, 'Text');
    expect(node.style.height).toBe('60px');

    // Narrowing container causes more wrapped lines
    node.clientWidth = 350;
    node.scrollHeight = 120;
    FakeResizeObserver.instances[0].trigger();
    expect(node.style.height).toBe('120px');

    // Same width notification should not reset height
    node.scrollHeight = 999;
    FakeResizeObserver.instances[0].trigger();
    expect(node.style.height).toBe('120px');

    // Input event and programmatic update still resize
    node.triggerInput();
    expect(node.style.height).toBe('999px');

    node.scrollHeight = 140;
    action.update('Shorter text');
    expect(node.style.height).toBe('140px');

    action.destroy();
  });

  it('measures a programmatic change only after the new text reaches the DOM', () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      frames[id - 1] = () => {};
    });

    const node = createFakeTextarea({ clientWidth: 500, scrollHeight: 44 });
    const action = autosize(node as unknown as HTMLTextAreaElement, '');

    // Svelte calls update() first and writes the new text to the node right after.
    action.update('Two\nlines');
    node.scrollHeight = 64;
    frames.forEach((run) => run());

    expect(node.style.height).toBe('64px');
    action.destroy();
  });
});
