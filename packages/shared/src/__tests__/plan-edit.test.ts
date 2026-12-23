import { describe, expect, it } from 'vitest';
import {
  applyManualPlanEdit,
  applyPlanVisibility,
  movePlanBullet,
  type TailoringPlan
} from '../index.js';
import { buildPlan, buildProfile, planBullet, planExperience, planText } from './fixtures.js';

const education = (id: string) => ({
  id,
  profileId: 'default-profile',
  institution: 'USP',
  degree: 'Bacharelado',
  fieldOfStudy: '',
  startDate: '',
  endDate: '',
  sortOrder: 0
});
const certification = (id: string) => ({
  id,
  profileId: 'default-profile',
  name: id,
  issuer: '',
  issueDate: '',
  url: '',
  sortOrder: 0
});
const language = (id: string) => ({
  id,
  profileId: 'default-profile',
  name: id,
  proficiency: 'Avançado',
  sortOrder: 0
});

const profile = buildProfile({
  educations: [education('edu-1'), education('edu-2')],
  certifications: [certification('cert-1')],
  languages: [language('lang-1')]
});

const plan = buildPlan({
  headline: { ...planText('Dev'), included: true },
  summary: { ...planText('Resumo.'), reason: 'Alinhado à vaga', evidenceIds: ['b-1'] },
  experiences: [
    planExperience('exp-1', [
      planBullet('b-1', 'Primeiro.'),
      planBullet('b-2', 'Oculto.', false),
      planBullet('b-3', 'Terceiro.')
    ]),
    planExperience('exp-2', [planBullet('b-4', 'Quarto.')], { reason: 'Mais recente' })
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'Contrate-me',
      techStack: [],
      period: '2025',
      included: true,
      reason: '',
      bullets: [planBullet('pb-1', 'Projeto A.'), planBullet('pb-2', 'Projeto B.')]
    }
  ],
  skillCategories: [
    {
      id: 'sk-1',
      name: 'Backend',
      originalSkills: ['Go'],
      proposedSkills: ['Go'],
      included: true,
      reason: 'Pedido na vaga'
    }
  ],
  selectedEducationIds: ['edu-1']
});

/** A deep copy to compare with, so a test notices when a helper changes its input. */
const snapshot = structuredClone(plan);
const bulletIds = (from: TailoringPlan | null, index = 0) =>
  from?.experiences[index]?.bullets.map(({ id }) => id);

describe('applyManualPlanEdit', () => {
  it('stores the text of the user as an edited decision that cites nothing', () => {
    const summary = applyManualPlanEdit(plan, 'summary', 'Meu resumo.')?.summary;
    expect(summary).toMatchObject({ decision: 'edited', finalText: 'Meu resumo.' });
    expect(summary?.evidenceIds).toBeUndefined();
    // What the AI proposed stays, so the review can still show it.
    expect(summary?.proposed).toBe('Resumo.');
  });

  it('edits a bullet of an experience or a project and leaves the others as they were', () => {
    const inExperience = applyManualPlanEdit(plan, 'b-3', 'Novo.')!;
    expect(inExperience.experiences[0]!.bullets.map(({ finalText }) => finalText)).toEqual([
      'Primeiro.',
      'Oculto.',
      'Novo.'
    ]);
    expect(inExperience.experiences[1]).toBe(plan.experiences[1]);

    const inProject = applyManualPlanEdit(plan, 'pb-2', 'Novo.')!;
    expect(inProject.projects[0]!.bullets.map(({ finalText }) => finalText)).toEqual([
      'Projeto A.',
      'Novo.'
    ]);
  });

  it('shows a hidden passage again when the user writes it', () => {
    const edited = applyManualPlanEdit(plan, 'b-2', 'Agora aparece.')!;
    expect(edited.experiences[0]!.bullets[1]).toMatchObject({
      included: true,
      finalText: 'Agora aparece.'
    });
  });

  it('gives null for an item the plan does not have', () => {
    expect(applyManualPlanEdit(plan, 'gone', 'x')).toBeNull();
    expect(applyManualPlanEdit(buildPlan(), 'headline', 'x')).toBeNull();
  });
});

describe('applyPlanVisibility', () => {
  const change = (itemId: string, included: boolean) => ({ itemId, included });

  it('hides and shows every kind of item in one go', () => {
    const next = applyPlanVisibility(plan, profile, [
      change('summary', false),
      change('exp-2', false),
      change('b-2', true),
      change('pb-1', false),
      change('sk-1', false),
      change('edu-1', false),
      change('edu-2', true),
      change('cert-1', true),
      change('lang-1', true)
    ])!;
    expect(next.summary.included).toBe(false);
    expect(next.experiences.map(({ included }) => included)).toEqual([true, false]);
    expect(next.experiences[0]!.bullets.map(({ included }) => included)).toEqual([
      true,
      true,
      true
    ]);
    expect(next.projects[0]!.bullets.map(({ included }) => included)).toEqual([false, true]);
    expect(next.skillCategories[0]!.included).toBe(false);
    expect(next.selectedEducationIds).toEqual(['edu-2']);
    expect(next.selectedCertificationIds).toEqual(['cert-1']);
    expect(next.selectedLanguageIds).toEqual(['lang-1']);
  });

  it('drops the reason of the AI only from what the user changed', () => {
    const next = applyPlanVisibility(plan, profile, [
      change('exp-2', false),
      // Already visible: nothing changes, so the reason still explains the choice.
      change('sk-1', true)
    ])!;
    expect(next.experiences[1]!.reason).toBe('');
    expect(next.skillCategories[0]!.reason).toBe('Pedido na vaga');
    expect(next.summary.reason).toBe('Alinhado à vaga');
  });

  it('keeps the bullets of a hidden record as they were', () => {
    const next = applyPlanVisibility(plan, profile, [change('exp-1', false)])!;
    expect(next.experiences[0]!.bullets).toEqual(plan.experiences[0]!.bullets);
  });

  it('selects an item once, however many times it is asked for', () => {
    const next = applyPlanVisibility(plan, profile, [change('edu-1', true)])!;
    expect(next.selectedEducationIds).toEqual(['edu-1']);
  });

  it('gives null when one of the items does not exist, instead of applying the others', () => {
    expect(
      applyPlanVisibility(plan, profile, [change('exp-1', false), change('gone', false)])
    ).toBeNull();
    // Selected in the plan, but no longer in the profile.
    expect(applyPlanVisibility(plan, buildProfile(), [change('edu-1', false)])).toBeNull();
  });
});

describe('movePlanBullet', () => {
  it('swaps a bullet with its visible neighbour, stepping over hidden ones', () => {
    expect(bulletIds(movePlanBullet(plan, 'b-1', 'down'))).toEqual(['b-3', 'b-2', 'b-1']);
    expect(bulletIds(movePlanBullet(plan, 'b-3', 'up'))).toEqual(['b-3', 'b-2', 'b-1']);
  });

  it('moves the bullets of projects too', () => {
    const next = movePlanBullet(plan, 'pb-1', 'down')!;
    expect(next.projects[0]!.bullets.map(({ id }) => id)).toEqual(['pb-2', 'pb-1']);
    expect(next.experiences).toEqual(plan.experiences);
  });

  it('leaves the order alone at both ends of the list', () => {
    expect(bulletIds(movePlanBullet(plan, 'b-1', 'up'))).toEqual(['b-1', 'b-2', 'b-3']);
    expect(bulletIds(movePlanBullet(plan, 'b-3', 'down'))).toEqual(['b-1', 'b-2', 'b-3']);
    // The only bullet of its record.
    expect(bulletIds(movePlanBullet(plan, 'b-4', 'up'), 1)).toEqual(['b-4']);
  });

  it('gives null for a hidden or unknown bullet', () => {
    expect(movePlanBullet(plan, 'b-2', 'up')).toBeNull();
    expect(movePlanBullet(plan, 'gone', 'up')).toBeNull();
  });
});

describe('the plan passed in', () => {
  it('is never changed', () => {
    applyManualPlanEdit(plan, 'b-1', 'x');
    applyPlanVisibility(plan, profile, [
      { itemId: 'exp-1', included: false },
      { itemId: 'edu-1', included: false }
    ]);
    movePlanBullet(plan, 'b-1', 'down');
    expect(plan).toEqual(snapshot);
  });
});
