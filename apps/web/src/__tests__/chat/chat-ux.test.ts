// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyPlanVisibility,
  movePlanBullet,
  undoneChanges,
  type ApplicationDetail,
  type ChatCheckpoint,
  type ChatMessage,
  type FullProfile,
  type PlanChange,
  type TailoringPlan
} from '@contrate-me/shared';
import {
  changesSummary,
  chatActions,
  prioritiesInstruction,
  redoTarget,
  timeDivider
} from '../../features/chat/state/chat-model.js';
import { loadDrafts, saveDrafts, type ChatDrafts } from '../../features/chat/state/draft-store.js';
import { planItemGroups } from '../../features/chat/dialogs/plan-items.js';
import { chatTitle } from '../../features/chat/state/turn-alerts.js';

const drafts = (edit: string): ChatDrafts => ({
  texts: { job: '', edit, question: '' },
  answers: {},
  passages: {}
});

const bullet = (id: string, included = true) => ({
  id,
  original: id,
  proposed: id,
  finalText: id,
  reason: 'IA',
  decision: 'approved' as const,
  included
});

const plan = {
  summary: { ...bullet('summary'), finalText: 'Resumo' },
  experiences: [
    {
      id: 'exp',
      company: 'Acme',
      role: 'Dev',
      period: '',
      included: true,
      reason: '',
      bullets: [bullet('a'), bullet('b', false), bullet('c')]
    }
  ],
  projects: [],
  skillCategories: [],
  selectedEducationIds: [],
  selectedCertificationIds: ['cert-1'],
  selectedLanguageIds: []
} as unknown as TailoringPlan;

const profile = {
  experiences: [],
  projects: [],
  skillCategories: [],
  educations: [],
  certifications: [
    { id: 'cert-1', name: 'AWS' },
    { id: 'cert-2', name: 'Scrum' }
  ],
  languages: []
} as unknown as FullProfile;

describe('drafts kept in the browser', () => {
  beforeEach(() => localStorage.clear());

  it('keeps each chat apart and forgets an empty one', () => {
    saveDrafts(null, drafts('novo'));
    saveDrafts('app', drafts('encurte'));
    expect(loadDrafts('app')?.texts.edit).toBe('encurte');
    expect(loadDrafts(null)?.texts.edit).toBe('novo');
    saveDrafts('app', drafts('  '));
    expect(loadDrafts('app')).toBeNull();
  });

  it('survives storage it cannot read', () => {
    localStorage.setItem('contrate-me:chat-drafts', '{oops');
    expect(loadDrafts('app')).toBeNull();
  });
});

describe('what to do after the export', () => {
  const exported = {
    tailoringPlan: plan,
    status: 'generated',
    hasPdf: true,
    hasDocx: true,
    pdfMatchesPlan: true,
    docxMatchesPlan: true,
    pageCount: 1,
    tracking: {}
  } as unknown as ApplicationDetail;
  const primary = (app: ApplicationDetail) =>
    chatActions(app, false).find((action) => action.primary)?.id;
  const ids = (app: ApplicationDetail) => chatActions(app, false).map(({ id }) => id);

  it('offers the files and then the tracking, until they go stale', () => {
    expect(primary(exported)).toBe('download');
    expect(ids(exported)).toContain('mark_sent');
    expect(ids(exported)).not.toContain('one_page');
    expect(primary({ ...exported, pdfMatchesPlan: false })).toBe('generate');
  });

  it('has nothing left to push once it was sent', () => {
    const sent = { ...exported, tracking: { submittedAt: '2026-12-16' } } as ApplicationDetail;
    expect(primary(sent)).toBeUndefined();
    expect(ids(sent)).not.toContain('mark_sent');
  });
});

describe('items picked by hand', () => {
  it('lists hidden items too and changes only what was asked', () => {
    const groups = planItemGroups(plan, profile);
    expect(groups.map(({ title }) => title)).toEqual(['Resumo', 'Experiências', 'Certificações']);
    const next = applyPlanVisibility(plan, profile, [
      { itemId: 'b', included: true },
      { itemId: 'cert-1', included: false },
      { itemId: 'cert-2', included: true }
    ])!;
    expect(next.experiences[0]!.bullets.map(({ included }) => included)).toEqual([
      true,
      true,
      true
    ]);
    expect(next.selectedCertificationIds).toEqual(['cert-2']);
    expect(applyPlanVisibility(plan, profile, [{ itemId: 'x', included: true }])).toBeNull();
  });

  it('moves a bullet past the hidden ones', () => {
    const moved = movePlanBullet(plan, 'c', 'up')!;
    expect(moved.experiences[0]!.bullets.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
    expect(movePlanBullet(plan, 'b', 'up')).toBeNull();
  });
});

describe('undo and redo', () => {
  const message = (id: string, cards: unknown[]) => ({ id, cards }) as unknown as ChatMessage;
  const changes = message('m1', [{ kind: 'changes', checkpointId: 'v1', changes: [] }]);
  const undo = (id: string, checkpointId: string, index: number) =>
    message(id, [
      { kind: 'undo', messageId: 'm1', changeIndexes: [index], kept: [], checkpointId }
    ]);
  const versions = (...ids: string[]) => ids.map((id) => ({ id }) as ChatCheckpoint);

  it('redoes only the latest change', () => {
    expect(redoTarget(undo('m2', 'v2', 0), versions('v1', 'v2'))).toBe('v1');
    expect(redoTarget(undo('m2', 'v2', 0), versions('v1', 'v2', 'v3'))).toBeNull();
  });

  it('keeps an earlier undo after the later one is redone', () => {
    const restored = message('m4', [
      { kind: 'restore', restoredCheckpointId: 'v2', label: '' },
      { kind: 'changes', checkpointId: 'v4', changes: [] }
    ]);
    const undone = undoneChanges([changes, undo('m2', 'v2', 0), undo('m3', 'v3', 1), restored]);
    expect([...undone.get('m1')!]).toEqual([0]);
  });
});

describe('texts', () => {
  it('sums up a long list of changes', () => {
    const change = (scope: string, after = 'x') => ({ scope, after }) as PlanChange;
    expect(
      changesSummary([
        change('summary'),
        change('bullet'),
        change('bullet', '(oculto)'),
        change('order'),
        change('skills')
      ])
    ).toBe('2 textos · 1 lista · 1 mudança de ordem · 1 item oculto');
  });

  it('shows the time only when the conversation picks up again', () => {
    const at = (time: string) => ({ createdAt: new Date(`2026-12-16T${time}:00`).toISOString() });
    const now = new Date('2026-12-16T20:00:00');
    expect(timeDivider(undefined, at('10:00'), now)).toBe('Hoje, 10:00');
    expect(timeDivider(at('10:00'), at('10:05'), now)).toBeNull();
    expect(timeDivider(at('10:00'), at('11:00'), now)).toBe('Hoje, 11:00');
  });

  it('names the priorities and what the tab is doing', () => {
    const app = {
      fitAssessment: {
        requirements: [
          { text: 'Node.js', focus: 'highlight' },
          { text: 'PHP', focus: 'ignore' }
        ]
      }
    } as ApplicationDetail;
    expect(prioritiesInstruction(app)).toContain('Destaque: Node.js. Deixe de lado: PHP.');
    expect(chatTitle('Dev', true, null)).toBe('Trabalhando… · Dev · Contrate-me');
    expect(chatTitle('Dev', false, 'done')).toBe('✓ Pronto · Dev · Contrate-me');
  });
});
