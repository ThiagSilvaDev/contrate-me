import { describe, expect, it } from 'vitest';
import type { ApplicationSummary, FullProfile } from '@vitfolio/shared';
import type { AiAccess } from '../../features/welcome/ai-access.js';
import { firstSteps } from '../../features/welcome/first-steps.js';
import { nextStepAfterWelcome, profileCounts } from '../../features/welcome/welcome-text.js';
import { buildApplicationDetail } from '../fixtures.js';
import { buildFilledProfile, buildProfile } from '../profile/import/import-fixtures.js';

const named = (profile: FullProfile, fullName: string): FullProfile => ({
  ...profile,
  basics: { ...profile.basics, fullName }
});

const canUseAi = (): AiAccess => 'ready';

describe('firstSteps', () => {
  const done = (profile: FullProfile, applications: ApplicationSummary[] = []) =>
    firstSteps(profile, applications, canUseAi).map((step) => step.done);

  it('reads every step from what the person has', () => {
    const draft = buildApplicationDetail({ id: 'draft', status: 'reviewing' });
    const generated = buildApplicationDetail({ id: 'done', status: 'generated' });
    expect(done(buildProfile())).toEqual([false, false, false, false]);
    expect(done(named(buildProfile(), 'Ana'))).toEqual([true, false, false, false]);
    // An imported CV without a name still needs one before the AI can work.
    expect(done(named(buildFilledProfile(), ''))).toEqual([false, true, false, false]);
    expect(done(buildFilledProfile(), [draft])).toEqual([true, true, true, false]);
    expect(done(buildFilledProfile(), [draft, generated])).toEqual([true, true, true, true]);
    // Editing a résumé after generating it does not undo the step.
    const edited = buildApplicationDetail({ status: 'reviewing', hasDocx: true });
    expect(done(buildFilledProfile(), [edited])).toEqual([true, true, true, true]);
  });

  it('continues the latest application to get the first résumé', () => {
    const applications = [buildApplicationDetail({ id: 'new' }), buildApplicationDetail()];
    expect(firstSteps(buildFilledProfile(), applications, canUseAi)[3]!.path).toBe(
      '/applications/new'
    );
    expect(
      firstSteps(buildFilledProfile(), [buildApplicationDetail({ id: 'a/b' })], canUseAi)[3]!.path
    ).toBe('/applications/a%2Fb');
  });
});

describe('the first application', () => {
  const step = (ai: AiAccess) => firstSteps(buildFilledProfile(), [], () => ai)[2]!;

  it('starts in the field of the page, so the step has no button', () => {
    expect(step('ready').note).toContain('no campo abaixo');
    expect(step('ready').path).toBeUndefined();
  });

  it('comes after a model that can run', () => {
    expect(step('other-model').path).toBe('/settings/ai');
    expect(step('none').path).toBeUndefined();
    expect(step('none').note).toContain('ainda não está ligada por aqui');
  });
});

describe('the first résumé without a model that can run', () => {
  const step = (application: Partial<ApplicationSummary>, ai: AiAccess) =>
    firstSteps(
      buildFilledProfile(),
      [buildApplicationDetail({ id: 'vaga', ...application })],
      () => ai
    )[3]!;

  it('continues a draft, because generating it needs no AI', () => {
    expect(step({ status: 'reviewing' }, 'none')).toMatchObject({
      action: 'Continuar',
      path: '/applications/vaga'
    });
  });

  it('waits when the draft still has to be written', () => {
    const waiting = step({ status: 'analyzed' }, 'none');
    expect(waiting.action).toBeUndefined();
    expect(waiting.note).toContain('ainda não está ligada por aqui');
  });

  it('opens the conversation when another model runs: it is chosen there', () => {
    expect(step({ status: 'analyzed' }, 'other-model')).toMatchObject({
      action: 'Continuar',
      path: '/applications/vaga'
    });
  });
});

describe('the end of the welcome', () => {
  it('counts what the profile has, in the right number', () => {
    expect(profileCounts(buildFilledProfile())).toEqual([
      '1 experiência',
      '1 habilidade',
      '1 idioma'
    ]);
    const profile = buildFilledProfile();
    profile.experiences.push({ ...profile.experiences[0]!, id: 'exp-2' });
    expect(profileCounts(profile)[0]).toBe('2 experiências');
    expect(profileCounts(buildProfile())).toEqual([]);
  });

  it('offers a job only when the AI could use it', () => {
    const ready = nextStepAfterWelcome(buildFilledProfile(), 'ready');
    expect(ready).toMatchObject({ action: 'Colar uma vaga', path: '/applications/new' });
    expect(ready.title).toContain('Pronto, Bruno.');

    expect(nextStepAfterWelcome(buildFilledProfile(), 'none')).toMatchObject({ path: '/profile' });
    expect(nextStepAfterWelcome(buildFilledProfile(), 'other-model')).toMatchObject({
      action: 'Escolher outro modelo',
      path: '/settings/ai'
    });
    expect(nextStepAfterWelcome(named(buildFilledProfile(), ''), 'ready')).toMatchObject({
      title: 'Quase lá.',
      path: '/profile'
    });
    expect(nextStepAfterWelcome(named(buildProfile(), 'Ana Souza'), 'ready')).toMatchObject({
      title: 'Bom começo, Ana.',
      path: '/profile?secao=experiencias'
    });
  });
});
