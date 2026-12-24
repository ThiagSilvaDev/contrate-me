// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { ApplicationSource } from '@vitfolio/shared';
import SourceSelect from '../../features/applications/SourceSelect.svelte';
import { chooseOption, stubMenuApis } from '../select-option.js';

let component: ReturnType<typeof mount> | null = null;

beforeEach(stubMenuApis);

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
});

type OnChange = (source: ApplicationSource | null) => void | Promise<void>;

function render(value: ApplicationSource | null, onchange: OnChange) {
  component = mount(SourceSelect, { target: document.body, props: { value, onchange } });
  flushSync();
  return document.querySelector<HTMLButtonElement>('[data-slot="select-trigger"]')!;
}

describe('SourceSelect', () => {
  it('takes the same choice again when the first one was not saved', async () => {
    const onchange = vi.fn<OnChange>(async () => {});
    // The value stays null, as it does after a failed save.
    const trigger = render(null, onchange);
    await chooseOption(trigger, 'Gupy');
    await chooseOption(trigger, 'Gupy');
    expect(onchange.mock.calls).toEqual([['gupy'], ['gupy']]);
    expect(trigger.textContent).toContain('Onde encontrou a vaga?');
  });

  it('waits for a choice to be saved before it takes another', async () => {
    let saved!: () => void;
    const trigger = render(null, () => new Promise((resolve) => (saved = resolve)));
    await chooseOption(trigger, 'LinkedIn');
    expect(trigger.disabled).toBe(true);
    saved();
    await vi.waitFor(() => expect(trigger.disabled).toBe(false));
  });

  it('shows an application without the field as not informed', () => {
    const trigger = render(undefined as unknown as null, () => {});
    expect(trigger.textContent).toContain('Onde encontrou a vaga?');
  });
});
