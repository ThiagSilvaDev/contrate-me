import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { insert } from '../../repositories/application-repository.js';
import { getProfileId } from '../../repositories/profile-repository.js';
import { applicationAnalytics } from '../../services/application-analytics.js';
import { FIXED_TIMESTAMP } from '../fixtures.js';
import { createTestDatabase, type TestDatabaseHandle } from '../test-helpers.js';

type Priority = 'required' | 'preferred';
type Status = 'supported' | 'partial' | 'missing';

const requirement = (text: string, priority: Priority, status: Status) => ({
  text,
  priority,
  status,
  evidenceIds: []
});

describe('applicationAnalytics', () => {
  let handle: TestDatabaseHandle;
  let count = 0;

  beforeEach(async () => {
    handle = await createTestDatabase();
  });

  afterEach(async () => {
    await handle.close();
  });

  /** Stores an application with the given assessment artifacts. */
  async function add(
    options: {
      seniority?: string;
      matchScore?: number | null;
      fit?: ReturnType<typeof requirement>[];
      plan?: ReturnType<typeof requirement>[];
      jobAnalysisJson?: string;
      updatedAt?: string;
    } = {}
  ) {
    const id = `app-${++count}`;
    await insert(handle.db, {
      id,
      profileId: await getProfileId(handle.db, handle.userId),
      rawJobText: 'Vaga',
      jobAnalysisJson:
        options.jobAnalysisJson ??
        (options.seniority === undefined
          ? null
          : JSON.stringify({ title: 'Vaga', seniority: options.seniority })),
      fitAssessmentJson: options.fit
        ? JSON.stringify({
            matchScore: options.matchScore ?? 0,
            assessedAt: FIXED_TIMESTAMP,
            requirements: options.fit.map((item, index) => ({ ...item, id: `r-${index}` }))
          })
        : null,
      tailoringPlanJson: options.plan
        ? JSON.stringify({ requirementAssessments: options.plan })
        : null,
      matchScore: options.matchScore ?? null,
      createdAt: FIXED_TIMESTAMP,
      updatedAt: options.updatedAt ?? FIXED_TIMESTAMP
    });
    return id;
  }

  it('returns empty analytics without applications', async () => {
    expect(await applicationAnalytics(handle.db, handle.userId)).toEqual({
      applications: [],
      assessedApplications: 0,
      requirements: [],
      seniorities: []
    });
  });

  it('groups scored applications by normalized seniority and averages their scores', async () => {
    await add({ seniority: 'Senior', matchScore: 80 });
    await add({ seniority: ' sênior. ', matchScore: 71 });
    await add({ seniority: 'Sr', matchScore: 60 });
    await add({ seniority: 'Jr', matchScore: 50 });
    await add({ seniority: 'Especialista', matchScore: 90 });
    await add({ seniority: '', matchScore: 40 });
    await add({ jobAnalysisJson: 'not json', matchScore: 30 });
    // Without a score the application stays out of the seniority averages.
    await add({ seniority: 'Pleno', matchScore: null });

    // Most scored first; ties in pt-BR alphabetical order.
    expect((await applicationAnalytics(handle.db, handle.userId)).seniorities).toEqual([
      { label: 'Sênior', scored: 3, average: 70 },
      { label: 'Não informada', scored: 2, average: 35 },
      { label: 'Especialista', scored: 1, average: 90 },
      { label: 'Júnior', scored: 1, average: 50 }
    ]);
  });

  it('counts each requirement once per application, keeping its strongest version', async () => {
    await add({
      matchScore: 70,
      fit: [
        // Same requirement, written differently: the required version wins over a later one.
        requirement('Docker', 'required', 'missing'),
        requirement(' docker ', 'preferred', 'supported'),
        // Same priority: the best-supported version wins, whatever the order.
        requirement('Kubernetes', 'required', 'partial'),
        requirement('Kubernetes', 'required', 'missing'),
        requirement('Inglês', 'preferred', 'partial'),
        requirement('TypeScript', 'required', 'supported'),
        requirement('   ', 'required', 'missing')
      ]
    });
    await add({
      matchScore: 60,
      fit: [
        requirement('Ingles', 'required', 'missing'),
        requirement('Docker', 'required', 'partial')
      ]
    });

    const analytics = await applicationAnalytics(handle.db, handle.userId);
    expect(analytics.assessedApplications).toBe(2);
    // Fully supported requirements are left out; labels come from the first application.
    expect([...analytics.requirements].sort((a, b) => a.label.localeCompare(b.label))).toEqual([
      { label: 'Docker', evaluated: 2, required: 2, missing: 1, partial: 1 },
      { label: 'Inglês', evaluated: 2, required: 1, missing: 1, partial: 1 },
      { label: 'Kubernetes', evaluated: 1, required: 1, missing: 0, partial: 1 }
    ]);
  });

  it('prefers the stored diagnosis over the plan copy and falls back to the plan', async () => {
    await add({
      fit: [requirement('Go', 'required', 'missing')],
      plan: [requirement('Rust', 'required', 'missing')]
    });
    await add({ plan: [requirement('Rust', 'required', 'partial')] });
    await add({});

    const analytics = await applicationAnalytics(handle.db, handle.userId);
    expect(analytics.assessedApplications).toBe(2);
    expect(analytics.requirements).toEqual([
      { label: 'Go', evaluated: 1, required: 1, missing: 1, partial: 0 },
      { label: 'Rust', evaluated: 1, required: 1, missing: 0, partial: 1 }
    ]);
  });

  it('lists every application, most recently updated first', async () => {
    const older = await add({ updatedAt: '2026-01-01T00:00:00.000Z' });
    const newer = await add({ updatedAt: '2026-03-01T00:00:00.000Z' });
    expect(
      (await applicationAnalytics(handle.db, handle.userId)).applications.map(({ id }) => id)
    ).toEqual([newer, older]);
  });
});
