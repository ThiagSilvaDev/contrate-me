// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import type {
  ApplicationAnalytics,
  ApplicationSummary,
  ApplicationTracking
} from '@vitfolio/shared';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { router } from '../../lib/router.svelte.js';
import AnalyticsPage from '../../pages/AnalyticsPage.svelte';
import { buildApplicationDetail } from '../fixtures.js';
import { buildFilledProfile } from '../profile/import/import-fixtures.js';

// The chart library reads it while it loads, and jsdom has none.
vi.hoisted(() => {
  window.matchMedia ??= (media) =>
    ({
      matches: false,
      media,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as MediaQueryList;
});

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

let count = 0;
const application = (
  tracking: Partial<ApplicationTracking> = {},
  overrides: Partial<ApplicationSummary> = {}
): ApplicationSummary => {
  const base = buildApplicationDetail();
  return {
    ...base,
    id: `app-${++count}`,
    status: 'generated',
    tracking: { ...base.tracking, ...tracking },
    ...overrides
  };
};
const analytics = (overrides: Partial<ApplicationAnalytics> = {}): ApplicationAnalytics => ({
  applications: [],
  assessedApplications: 0,
  requirements: [],
  seniorities: [],
  ...overrides
});

let component: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 3; i++) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  flushSync();
}

async function render(data: ApplicationAnalytics) {
  vi.spyOn(api, 'getApplicationAnalytics').mockResolvedValue(data);
  component = mount(AnalyticsPage, { target: document.body });
  await settle();
}

const text = () => document.body.textContent!.replace(/\s+/g, ' ');
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === name)!;
/** The text of the metric with this label. */
const metric = (label: string) =>
  [...document.querySelectorAll('dt')]
    .find((item) => item.textContent?.trim() === label)!
    .parentElement!.querySelector('dd')!
    .textContent!.replace(/\s+/g, ' ')
    .trim();

describe('AnalyticsPage', () => {
  it('invites to create the first application when there is nothing', async () => {
    await render(analytics());
    expect(text()).toContain('Ainda não há dados para análise');
  });

  it('offers to try again after a failure', async () => {
    const load = vi
      .spyOn(api, 'getApplicationAnalytics')
      .mockRejectedValueOnce(new Error('Sem conexão'))
      .mockResolvedValue(analytics({ applications: [application()] }));
    component = mount(AnalyticsPage, { target: document.body });
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    await settle();
    expect(text()).toContain('Sem conexão');
    document.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    // Nothing was sent yet, so there is a next step instead of zeros.
    expect(text()).toContain('Marque uma candidatura como enviada');
    expect(text()).not.toContain('NaN');
  });

  it('shows only counts of a small group, with a rejection among the replies', async () => {
    await render(
      analytics({
        applications: [
          application({ submittedAt: daysAgo(9), outcome: 'rejected', outcomeAt: daysAgo(2) }),
          application({ submittedAt: daysAgo(3) })
        ]
      })
    );
    expect(metric('Respostas')).toBe('1 de 2');
    expect(metric('Enviadas')).toContain('1 aguardando resposta');
    expect(text()).toContain('mostramos só as contagens');
    expect(text()).not.toContain('Tempo até a primeira resposta');
  });

  it('follows the period and shows percentages of a large enough one', async () => {
    const sent = (days: number, replied: boolean) =>
      application({
        submittedAt: daysAgo(days),
        respondedAt: replied ? daysAgo(days - 4) : null
      });
    await render(
      analytics({
        applications: [
          ...Array.from({ length: 12 }, (_, index) => sent(10, index < 6)),
          ...Array.from({ length: 10 }, (_, index) => sent(45, index < 2)),
          sent(200, true)
        ]
      })
    );
    expect(metric('Respostas')).toContain('8 de 22 36% das enviadas');

    button('30 dias').click();
    await settle();
    expect(metric('Respostas')).toContain('6 de 12 50% das enviadas');
    expect(metric('Respostas')).toContain('30 pontos acima dos 30 dias anteriores');
    expect(metric('Enviadas')).toContain('10 no período anterior');
    expect(text()).toContain('cerca de 4 dias');

    button('Tudo').click();
    await settle();
    expect(metric('Respostas')).toContain('9 de 23');
    expect(metric('Respostas')).not.toContain('anteriores');
    // Pressing the active period keeps it.
    button('Tudo').click();
    await settle();
    expect(metric('Respostas')).toContain('9 de 23');
  });

  it('breaks the results down by source, the ones without it last', async () => {
    await render(
      analytics({
        applications: [
          application({ submittedAt: daysAgo(9) }),
          application({ submittedAt: daysAgo(9) }),
          application(
            { submittedAt: daysAgo(9), respondedAt: daysAgo(5), interviewAt: daysAgo(4) },
            { source: 'linkedin' }
          )
        ]
      })
    );
    const rows = [...document.querySelectorAll('[data-slot="table-body"] tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim())
    );
    expect(rows).toEqual([
      ['LinkedIn', '1', '1', '1'],
      ['Sem origem informada', '2', '0', '0']
    ]);
  });

  it('lists gaps that repeat over the assessed jobs and leads to the profile', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await render(
      analytics({
        applications: [application()],
        assessedApplications: 12,
        requirements: [
          { label: 'Kafka', gaps: 5, required: 3, partial: 0 },
          { label: 'Scrum', gaps: 2, required: 0, partial: 2 },
          { label: 'Go', gaps: 1, required: 1, partial: 0 }
        ]
      })
    );
    expect(text()).toContain('Aparece em 5 de 12 vagas · obrigatório em 3');
    expect(text()).toContain('Aparece em 2 de 12 vagas · seu perfil comprova em parte');
    expect(text()).not.toContain('Aparece em 1 de 12');

    document.querySelector<HTMLButtonElement>('[role="checkbox"]')!.click();
    await settle();
    expect(text()).toContain('Aparece em 1 de 12 vagas');

    button('Adicionar ao perfil : Kafka').click();
    expect(navigate).toHaveBeenCalledWith('/profile/evidence/Kafka?secao=experiencias');

    // Those jobs are not compared again, so the list says what the profile has by now.
    const profile = buildFilledProfile();
    profile.skillCategories[0]!.skills = ['Kafka', 'Scrum'];
    appState.profile = profile;
    await settle();
    expect(text()).toContain('Já está no seu perfil');
    expect(button('Adicionar ao perfil : Kafka')).toBeUndefined();
    expect(button('Adicionar ao perfil : Scrum')).toBeDefined();
    appState.profile = null;
  });

  it('explains each number on a click, which touch screens also have', async () => {
    await render(analytics({ applications: [application({ submittedAt: daysAgo(3) })] }));
    document.querySelector<HTMLButtonElement>('[aria-label="Entenda: Respostas"]')!.click();
    await settle();
    expect(text()).toContain('mesmo que com uma recusa');
  });
});
