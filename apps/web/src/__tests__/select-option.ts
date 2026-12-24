import { flushSync } from 'svelte';

/** What the menus and selects need and jsdom lacks. */
export function stubMenuApis(): void {
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.scrollTo ??= () => {};
  globalThis.PointerEvent ??= MouseEvent as unknown as typeof PointerEvent;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  flushSync();
};

/** Opens a select with the keyboard and picks one of its options. */
export async function chooseOption(trigger: HTMLElement, label: string): Promise<void> {
  trigger.focus();
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await settle();
  const option = [...document.querySelectorAll('[role="option"]')].find(
    (item) => item.textContent?.trim() === label
  );
  if (!option) throw new Error(`No option named ${label}`);
  option.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
  option.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  await settle();
}
