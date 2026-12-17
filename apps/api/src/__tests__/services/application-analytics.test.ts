import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseHandle } from '../../db/client.js';
import { DEFAULT_PROFILE_ID } from '../../db/seed.js';
import { insert } from '../../repositories/application-repository.js';
import { applicationAnalytics } from '../../services/application-analytics.js';
import { FIXED_TIMESTAMP } from '../fixtures.js';

type Priority = 'required' | 'preferred';
type Status = 'supported' | 'partial' | 'missing';

const requirement = (text: string, priority: Priority, status: Status) => ({
  text,
  priority,
  status,
  evidenceIds: []
});

describe('applicationAnalytics', () => {
  let handle: DatabaseHandle;
  let count = 0;

  beforeEach(() => {
    handle = createDatabase(':memory:');
  });

  afterEach(() => {
    handle.close();
  });

  /** Stores an application with the given assessment artifacts. */
  function add(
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
    insert(handle.db, {
      id,
      profileId: DEFAULT_PROFILE_ID,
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

  it('returns empty analytics without applications', () => {
    expect(applicationAnalytics(handle.db)).toEqual({
      applications: [],
      assessedApplications: 0,
      requirements: [],
      seniorities: []
    });
  });

  it('groups scored applications by normalized seniority and averages their scores', () => {
    add({ seniority: 'Senior', matchScore: 80 });
    add({ seniority: ' sênior. ', matchScore: 71 });
    add({ seniority: 'Sr', matchScore: 60 });
    add({ seniority: 'Jr', matchScore: 50 });
    add({ seniority: 'Especialista', matchScore: 90 });
    add({ seniority: '', matchScore: 40 });
    add({ jobAnalysisJson: 'not json', matchScore: 30 });
    // Without a score the application stays out of the seniority averages.
    add({ seniority: 'Pleno', matchScore: null });

    // Most scored first; ties in pt-BR alphabetical order.
    expect(applicationAnalytics(handle.db).seniorities).toEqual([
      { label: 'Sênior', scored: 3, average: 70 },
      { label: 'Não informada', scored: 2, average: 35 },
      { label: 'Especialista', scored: 1, average: 90 },
      { label: 'Júnior', scored: 1, average: 50 }
    ]);
  });

  it('counts each requirement once per application, keeping its strongest version', () => {
    add({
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
    add({
      matchScore: 60,
      fit: [
        requirement('Ingles', 'required', 'missing'),
        requirement('Docker', 'required', 'partial')
      ]
    });

    const analytics = applicationAnalytics(handle.db);
    expect(analytics.assessedApplications).toBe(2);
    // Fully supported requirements are left out; labels come from the first application.
    expect([...analytics.requirements].sort((a, b) => a.label.localeCompare(b.label))).toEqual([
      { label: 'Docker', evaluated: 2, required: 2, missing: 1, partial: 1 },
      { label: 'Inglês', evaluated: 2, required: 1, missing: 1, partial: 1 },
      { label: 'Kubernetes', evaluated: 1, required: 1, missing: 0, partial: 1 }
    ]);
  });

  it('prefers the stored diagnosis over the plan copy and falls back to the plan', () => {
    add({
      fit: [requirement('Go', 'required', 'missing')],
      plan: [requirement('Rust', 'required', 'missing')]
    });
    add({ plan: [requirement('Rust', 'required', 'partial')] });
    add({});

    const analytics = applicationAnalytics(handle.db);
    expect(analytics.assessedApplications).toBe(2);
    expect(analytics.requirements).toEqual([
      { label: 'Go', evaluated: 1, required: 1, missing: 1, partial: 0 },
      { label: 'Rust', evaluated: 1, required: 1, missing: 0, partial: 1 }
    ]);
  });

  it('lists every application, most recently updated first', () => {
    const older = add({ updatedAt: '2026-01-01T00:00:00.000Z' });
    const newer = add({ updatedAt: '2026-03-01T00:00:00.000Z' });
    expect(applicationAnalytics(handle.db).applications.map(({ id }) => id)).toEqual([
      newer,
      older
    ]);
  });
});
