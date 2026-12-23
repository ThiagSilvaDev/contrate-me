import { describe, expect, it } from 'vitest';
import {
  diffPlans,
  revertPlanChanges,
  undoneChanges,
  type ChatCard,
  type PlanChange,
  type SkillCategoryProposal,
  type TailoringPlan
} from '../index.js';
import { buildPlan, buildProfile, planBullet, planExperience, planText } from './fixtures.js';

// The undo of each kind of change. How changes are listed, and the undo of several at once,
// is in plan-diff.test.ts.

const profile = buildProfile();

const skills = (finalSkills: string[], included = true): SkillCategoryProposal => ({
  id: 'sk-1',
  name: 'Backend',
  originalSkills: ['Node.js', 'Go'],
  proposedSkills: ['Node.js', 'Go'],
  finalSkills,
  included,
  reason: ''
});

const project = (included: boolean, reason = ''): TailoringPlan['projects'][number] => ({
  id: 'proj-1',
  name: 'Contrate-me',
  techStack: [],
  period: '2025',
  included,
  reason,
  bullets: []
});

const before = buildPlan({
  headline: { ...planText('Dev'), included: true },
  experiences: [
    planExperience('exp-1', [
      planBullet('b-1', 'Um.'),
      planBullet('b-2', 'Dois.'),
      planBullet('b-3', 'Três.')
    ]),
    planExperience('exp-2', [planBullet('b-4', 'Quatro.')])
  ],
  projects: [project(true, 'Relevante')],
  skillCategories: [skills(['Node.js', 'Go'])],
  selectedLanguageIds: ['lang-1', 'lang-2'],
  sectionOrder: ['summary', 'experiences']
});

/** Undoes everything `after` changed, on top of what the plan is `now`. */
function undo(after: TailoringPlan, now: TailoringPlan = after) {
  const changes = diffPlans(before, after, profile);
  expect(changes).not.toEqual([]);
  return revertPlanChanges(now, before, after, changes);
}

const reordered = (...ids: string[]): TailoringPlan => ({
  ...before,
  experiences: [
    {
      ...before.experiences[0]!,
      bullets: ids.map((id) => before.experiences[0]!.bullets.find((item) => item.id === id)!)
    },
    before.experiences[1]!
  ]
});
const orderOf = (plan: TailoringPlan) => plan.experiences[0]!.bullets.map(({ id }) => id);

describe('undoing one kind of change', () => {
  it('puts the headline back, unless it was edited since', () => {
    const after = { ...before, headline: { ...planText('Dev Sênior'), included: true as const } };
    expect(undo(after).plan.headline).toEqual(before.headline);

    const edited = { ...before, headline: { ...planText('Outro'), included: true as const } };
    const { plan, kept } = undo(after, edited);
    expect(plan.headline?.finalText).toBe('Outro');
    expect(kept.map(({ itemId }) => itemId)).toEqual(['headline']);
  });

  it('shows a hidden record again with the reason it had', () => {
    const after = { ...before, projects: [project(false, 'Menos relevante')] };
    expect(undo(after).plan.projects).toEqual(before.projects);
  });

  it('keeps a record that was shown again by hand', () => {
    const after = { ...before, projects: [project(false)] };
    const { plan, reverted, kept } = undo(after, { ...before, projects: [project(true)] });
    expect(reverted).toEqual([]);
    expect(kept).toHaveLength(1);
    expect(plan.projects[0]!.included).toBe(true);
  });

  it('restores the order of the bullets of that record only', () => {
    const { plan } = undo(reordered('b-3', 'b-1', 'b-2'));
    expect(orderOf(plan)).toEqual(['b-1', 'b-2', 'b-3']);
    expect(plan.experiences[1]).toBe(before.experiences[1]);
  });

  it('keeps an order that changed again', () => {
    const { plan, kept } = undo(reordered('b-3', 'b-1', 'b-2'), reordered('b-2', 'b-3', 'b-1'));
    expect(orderOf(plan)).toEqual(['b-2', 'b-3', 'b-1']);
    expect(kept.map(({ scope }) => scope)).toEqual(['order']);
  });

  it('restores the order of the sections, unless it changed again', () => {
    const after: TailoringPlan = { ...before, sectionOrder: ['experiences', 'summary'] };
    expect(undo(after).plan.sectionOrder).toEqual(['summary', 'experiences']);

    const again: TailoringPlan = { ...before, sectionOrder: ['skills', 'summary'] };
    expect(undo(after, again).plan.sectionOrder).toEqual(['skills', 'summary']);
  });

  it('restores a skill list, unless it was picked again or hidden since', () => {
    const after = { ...before, skillCategories: [skills(['Go'])] };
    expect(undo(after).plan.skillCategories).toEqual(before.skillCategories);
    // A category added since is not part of the change.
    const added = { ...skills(['SQL']), id: 'sk-2' };
    expect(
      undo(after, { ...after, skillCategories: [...after.skillCategories, added] }).plan
        .skillCategories
    ).toEqual([...before.skillCategories, added]);

    for (const later of [skills(['Node.js']), skills(['Go'], false)]) {
      const { plan, reverted } = undo(after, { ...before, skillCategories: [later] });
      expect(reverted).toEqual([]);
      expect(plan.skillCategories).toEqual([later]);
    }
  });

  it('brings a selection back in its first order, keeping what was picked since', () => {
    const after = { ...before, selectedLanguageIds: ['lang-3'] };
    const now = { ...before, selectedLanguageIds: ['lang-3', 'lang-4'] };
    expect(undo(after, now).plan.selectedLanguageIds).toEqual(['lang-1', 'lang-2', 'lang-4']);
  });
});

describe('changes that cannot be undone', () => {
  it('leaves alone what is no longer in the plan', () => {
    const after: TailoringPlan = {
      ...before,
      experiences: [
        planExperience('exp-1', [
          planBullet('b-1', 'Um, melhor.'),
          ...before.experiences[0]!.bullets.slice(1)
        ]),
        before.experiences[1]!
      ],
      skillCategories: [skills(['Go'])]
    };
    const now = { ...before, experiences: [], skillCategories: [] };
    const { plan, reverted, kept } = undo(after, now);
    expect(reverted).toEqual([]);
    expect(kept.map(({ itemId }) => itemId)).toEqual(['b-1', 'sk-1']);
    expect(plan).toEqual(now);
  });

  it('leaves alone a selection the plan does not have, and one already as it was', () => {
    const selection = (itemId: string): PlanChange => ({
      itemId,
      scope: 'selection',
      label: '',
      before: '',
      after: '',
      reason: ''
    });
    const changes = [selection('unknown'), selection('languages')];
    expect(revertPlanChanges(before, before, before, changes)).toEqual({
      plan: before,
      reverted: [],
      kept: changes
    });
  });
});

describe('undoneChanges', () => {
  const changes = (checkpointId: string): ChatCard => ({
    kind: 'changes',
    beforeCheckpointId: null,
    checkpointId,
    draft: false,
    changes: [],
    rejected: []
  });
  const undone = (messageId: string, changeIndexes: number[], checkpointId?: string): ChatCard => ({
    kind: 'undo',
    messageId,
    changeIndexes,
    kept: [],
    checkpointId
  });
  const restore = (restoredCheckpointId: string): ChatCard => ({
    kind: 'restore',
    restoredCheckpointId,
    label: ''
  });
  /** The undone positions by message, for one card per message. */
  const read = (...cards: ChatCard[]) =>
    Object.fromEntries(
      [...undoneChanges(cards.map((card) => ({ cards: [card] })))].map(([id, positions]) => [
        id,
        [...positions]
      ])
    );

  it('adds up the undos of each message', () => {
    expect(
      read(
        changes('v1'),
        undone('m1', [0], 'v2'),
        undone('m1', [0, 2], 'v3'),
        undone('m2', [1], 'v4')
      )
    ).toEqual({ m1: [0, 2], m2: [1] });
  });

  it('goes back to what was undone when the restored version was stored', () => {
    const history = [changes('v1'), undone('m1', [0], 'v2'), undone('m1', [1], 'v3')];
    expect(read(...history, restore('v2'))).toEqual({ m1: [0] });
    expect(read(...history, restore('v1'))).toEqual({});
    // An undo after the restore counts on top of it.
    expect(read(...history, restore('v2'), undone('m1', [4], 'v4'))).toEqual({ m1: [0, 4] });
  });

  it('forgets every undo when the messages do not say what the version had', () => {
    expect(read(undone('m1', [0]), restore('old'))).toEqual({});
  });
});
