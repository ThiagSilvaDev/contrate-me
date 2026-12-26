// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import type { FullProfile } from '@vitfolio/shared';
import { profileMentions } from '../../features/profile/state/mentions.js';
import { profilePath } from '../../features/profile/state/section-slugs.js';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import ProfileImportPage from '../../pages/ProfileImportPage.svelte';
import ProfilePage from '../../pages/ProfilePage.svelte';
import { buildApplicationDetail } from '../fixtures.js';
import { stubMenuApis } from '../select-option.js';
import { buildFilledProfile, buildProfile } from './import/import-fixtures.js';

// What brought the person to the profile stays in sight until it is done.

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  stubMenuApis();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(appState, 'loadProfile').mockImplementation(async () => appState.profile!);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  appState.profile = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  flushSync();
}

async function open(page: typeof ProfilePage | typeof ProfileImportPage, from: string, to: string) {
  await router.navigate(from);
  await router.navigate(to);
  component = mount(page, { target: document.body });
  await settle();
}

const goal = () => document.querySelector('aside')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;

async function press(label: string) {
  button(label).click();
  await settle();
}

/** Only the basics, so that no section has a list to show. */
function profileWith(summary = ''): FullProfile {
  const profile = buildProfile();
  return { ...profile, basics: { ...profile.basics, fullName: 'Ana Souza', summary } };
}

describe('a requirement to add to the profile', () => {
  it('stays in sight in every section and leads back to where it came from', async () => {
    appState.profile = profileWith();
    await open(ProfilePage, '/analytics', profilePath('section-experiences', 'Kafka'));
    expect(goal()).toContain('Kafka Se você já trabalhou com isso');

    const skills = document.querySelector<HTMLElement>('#section-skills-tab')!;
    skills.click();
    await settle();
    expect(router.path).toBe('/profile/evidence/Kafka?secao=habilidades');
    expect(goal()).toContain('Kafka');

    await press('Voltar ao Desempenho');
    expect(router.path).toBe('/analytics');
  });

  it('is done once a saved change names it', async () => {
    appState.profile = profileWith();
    await open(ProfilePage, '/analytics', profilePath('section-basic', 'Kafka'));
    vi.spyOn(api, 'updateProfile').mockResolvedValue(profileWith('Filas com Kafka.'));
    document.querySelector<HTMLElement>('[aria-label^="Editar dados pessoais"]')!.click();
    await settle();
    await press('Salvar alterações');
    expect(goal()).toContain('Já está no seu perfil');
  });

  it('asks how it was used when the profile only names it', async () => {
    appState.profile = profileWith('Filas com Kafka.');
    await open(ProfilePage, '/analytics', profilePath('section-experiences', 'Kafka'));
    expect(goal()).toContain('Seu perfil já cita isso. Mostre como você usou');
  });
});

describe('a profile without an application', () => {
  beforeEach(() => {
    appState.applicationsLoaded = true;
  });

  afterEach(() => {
    appState.applicationsLoaded = false;
    appState.applications = [];
  });

  it('says what is missing for one, and then leads to it', async () => {
    appState.profile = buildProfile();
    await open(ProfilePage, '/applications/new', '/profile');
    expect(goal()).toContain('Faltam seu nome completo e uma experiência ou um projeto');

    appState.profile = buildFilledProfile();
    await settle();
    expect(goal()).toContain('Seu perfil já dá um currículo');
    await press('Colar uma vaga');
    expect(router.path).toBe('/applications/new');
  });

  it('is only a profile once there is one', async () => {
    appState.profile = buildFilledProfile();
    appState.applications = [buildApplicationDetail()];
    await open(ProfilePage, '/applications', '/profile');
    expect(document.querySelector('aside')).toBeNull();
  });

  it.each([
    ['/applications/new', '/applications/new'],
    ['/', '/profile']
  ])('goes back from the import opened from %s to %s', async (from, back) => {
    await open(ProfileImportPage, from, '/profile/import');
    await press('Cancelar');
    expect(router.path).toBe(back);
  });
});

describe('profileMentions', () => {
  it('finds the same name, whatever the case, and not a longer one', () => {
    const mentions = (summary: string, requirement: string) =>
      profileMentions(profileWith(summary), requirement);
    expect(mentions('kafka', 'Kafka')).toBe(true);
    expect(mentions('Node.js e C++', 'Node.js')).toBe(true);
    expect(mentions('JavaScript', 'Java')).toBe(false);
    expect(mentions('C++', 'C')).toBe(false);
    expect(mentions('C++', 'C++')).toBe(true);
    expect(mentions('Economia de R$ 2 mil', 'R')).toBe(false);
    expect(mentions('Kafka', ' ')).toBe(false);
    expect(profileMentions(null, 'Kafka')).toBe(false);
  });
});
