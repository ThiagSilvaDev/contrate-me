// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { FitAssessment } from '@contrate-me/shared';
import FitScoreSummary from '../../features/chat/panel/FitScoreSummary.svelte';

function createFit(overrides: Partial<FitAssessment> = {}): FitAssessment {
  return {
    matchScore: 79,
    requirements: [
      {
        id: 'req-1',
        text: 'Node.js e TypeScript',
        priority: 'required',
        status: 'supported',
        evidenceIds: ['exp-1'],
        focus: 'normal',
        note: ''
      },
      {
        id: 'req-2',
        text: 'Arquitetura distribuída',
        priority: 'required',
        status: 'supported',
        evidenceIds: ['exp-1'],
        focus: 'normal',
        note: ''
      },
      {
        id: 'req-3',
        text: 'Kubernetes em produção',
        priority: 'preferred',
        status: 'partial',
        evidenceIds: [],
        focus: 'normal',
        note: ''
      },
      {
        id: 'req-4',
        text: 'Go',
        priority: 'preferred',
        status: 'missing',
        evidenceIds: [],
        focus: 'normal',
        note: ''
      }
    ],
    strategySummary: 'Destacar sistemas críticos em Node.js e TypeScript.',
    assessedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

let components: ReturnType<typeof mount>[] = [];

function renderSummary(overrides: Partial<FitAssessment> = {}, answersOutsideProfile = false) {
  const container = document.createElement('div');
  document.body.append(container);
  components.push(
    mount(FitScoreSummary, {
      target: container,
      props: { fit: createFit(overrides), titleId: 'test-fit-title', answersOutsideProfile }
    })
  );
  flushSync();
  return container;
}

afterEach(() => {
  for (const component of components) void unmount(component);
  components = [];
  document.body.innerHTML = '';
});

const textOf = (root: Element) => (root.textContent ?? '').replace(/\s+/g, ' ');
const ringLabel = (root: Element) => root.querySelector('[role="img"]')?.getAttribute('aria-label');
const [supported, , partial, missing] = createFit().requirements;

describe('FitScoreSummary', () => {
  it('renders the rounded score, its label, one breakdown and the strategy', () => {
    const root = renderSummary({ matchScore: 79.4 });
    const text = textOf(root);

    expect(ringLabel(root)).toBe('Aderência de 79%');
    expect(text).toContain('79%');
    expect(root.querySelector('#test-fit-title')?.textContent).toContain('Boa aderência');
    expect(text).toContain('2 de 4 requisitos comprovados · 1 parcial · 1 sem evidência');
    expect(text).toContain('Destacar sistemas críticos em Node.js e TypeScript.');
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('names the tiers', () => {
    expect(textOf(renderSummary({ matchScore: 86 }))).toContain('Alta aderência');
    expect(textOf(renderSummary({ matchScore: 48 }))).toContain('Aderência parcial');
  });

  it('agrees in number and leaves out empty counts', () => {
    expect(textOf(renderSummary({ requirements: [supported!] }))).toContain(
      '1 de 1 requisito comprovado '
    );
    const many = textOf(
      renderSummary({ requirements: [partial!, { ...partial!, id: 'p2' }, missing!] })
    );
    expect(many).toContain('0 de 3 requisitos comprovados · 2 parciais · 1 sem evidência');
    expect(textOf(renderSummary({ requirements: [supported!] }))).not.toContain('sem evidência');
  });

  it('says there is nothing to assess instead of showing 0%', () => {
    const root = renderSummary({ matchScore: 0, requirements: [], strategySummary: '   ' });
    expect(textOf(root)).toContain('Sem requisitos para avaliar');
    expect(textOf(root)).not.toContain('0%');
    expect(root.querySelector('[role="img"]')).toBeNull();
    expect(textOf(root)).not.toContain('Estratégia:');
  });

  it('clamps scores out of range', () => {
    const above = renderSummary({ matchScore: 130 });
    expect(ringLabel(above)).toBe('Aderência de 100%');
    expect(above.querySelectorAll('circle')[1]?.getAttribute('stroke-dashoffset')).toBe('0');
    const below = renderSummary({ matchScore: -12 });
    expect(ringLabel(below)).toBe('Aderência de 0%');
    expect(below.querySelectorAll('circle')).toHaveLength(1);
  });

  it('explains answers that the score does not count yet', () => {
    const note = 'Suas respostas já entram neste currículo.';
    expect(textOf(renderSummary())).not.toContain(note);
    expect(textOf(renderSummary({}, true))).toContain(note);
  });
});
