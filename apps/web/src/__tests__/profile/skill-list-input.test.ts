// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import SkillListInput from '../../features/profile/editors/SkillListInput.svelte';

let component: ReturnType<typeof mount> | null = null;

function render(skills: string[]) {
  component = mount(SkillListInput, {
    target: document.body,
    props: { skills, draft: '', otherSkillCategories: [] }
  });
  flushSync();
}

const order = () =>
  [...document.querySelectorAll('[aria-label="Habilidades da categoria"] > li')].map((item) =>
    item.textContent?.trim()
  );

function control(label: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!element) throw new Error(`"${label}" not found`);
  return element;
}

async function press(label: string) {
  control(label).click();
  flushSync();
  await tick();
}

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  document.body.innerHTML = '';
});

describe('SkillListInput order', () => {
  it('moves a skill with the arrows, keeping the focus and saying the new position', async () => {
    render(['React', 'Svelte', 'CSS', 'HTML']);

    await press('Mover habilidade React');
    await press('Mover React para depois');

    expect(order()).toEqual(['Svelte', 'React', 'CSS', 'HTML']);
    expect(document.activeElement).toBe(control('Mover React para depois'));
    expect(document.querySelector('[role="status"]')?.textContent).toBe('React: posição 2 de 4');
  });

  it('focuses the other arrow when the skill reaches the end', async () => {
    render(['React', 'Svelte']);

    await press('Mover habilidade React');
    await press('Mover React para depois');

    expect(order()).toEqual(['Svelte', 'React']);
    expect(document.activeElement).toBe(control('Mover React para antes'));
  });

  it('opens the arrows with the keyboard', () => {
    render(['React', 'Svelte']);

    control('Mover habilidade Svelte').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    flushSync();

    expect(control('Mover Svelte para antes')).toBeTruthy();
  });

  it('closes the arrows when a skill is removed, so they never point at another one', async () => {
    render(['React', 'Svelte', 'CSS']);

    await press('Mover habilidade Svelte');
    await press('Remover habilidade React');

    expect(order()).toEqual(['Svelte', 'CSS']);
    expect(document.querySelector('[data-move]')).toBeNull();
  });
});
