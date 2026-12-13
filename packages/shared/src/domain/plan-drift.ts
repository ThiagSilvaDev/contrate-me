import type { TailoringPlan } from '../schemas/application.js';
import type { FullProfile } from '../schemas/profile.js';
import { normalizeLookupKey } from './formatting.js';
import { normalizeProposalText } from './proposal.js';

/**
 * How the Master Profile moved since a plan was proposed. A plan keeps the texts
 * it was built from, so these changes reach the résumé only through a new proposal.
 */
export interface PlanProfileDrift {
  /** Headline, summary, bullets and skill lists whose profile text differs from the plan's original. */
  changed: number;
  /** Records, bullets and non-empty skill categories added to the profile. */
  added: number;
  /** Records, bullets and skill categories the profile no longer has. */
  removed: number;
}

type PlanRecord = TailoringPlan['experiences'][number] | TailoringPlan['projects'][number];
type ProfileRecord = FullProfile['experiences'][number] | FullProfile['projects'][number];

const sameText = (a: string, b: string) => normalizeProposalText(a) === normalizeProposalText(b);

const sameSkills = (a: string[], b: string[]) => {
  const key = (skills: string[]) => [...new Set(skills.map(normalizeLookupKey))].sort().join('\n');
  return key(a) === key(b);
};

export function planProfileDrift(plan: TailoringPlan, profile: FullProfile): PlanProfileDrift {
  const drift: PlanProfileDrift = { changed: 0, added: 0, removed: 0 };
  if (!sameText(plan.summary.original, profile.basics.summary)) drift.changed += 1;
  // Plans without a headline item print the profile headline, so they cannot drift.
  if (plan.headline && !sameText(plan.headline.original, profile.basics.headline)) {
    drift.changed += 1;
  }

  const compareRecords = (planned: PlanRecord[], current: ProfileRecord[]) => {
    const currentById = new Map(current.map((record) => [record.id, record]));
    const plannedIds = new Set(planned.map(({ id }) => id));
    drift.added += current.filter(({ id }) => !plannedIds.has(id)).length;
    for (const record of planned) {
      const source = currentById.get(record.id);
      if (!source) {
        drift.removed += 1;
        continue;
      }
      const sourceBullets = new Map(source.bullets.map(({ id, content }) => [id, content]));
      const plannedBullets = new Set(record.bullets.map(({ id }) => id));
      drift.added += source.bullets.filter(({ id }) => !plannedBullets.has(id)).length;
      for (const bullet of record.bullets) {
        const content = sourceBullets.get(bullet.id);
        if (content === undefined) drift.removed += 1;
        else if (!sameText(bullet.original, content)) drift.changed += 1;
      }
    }
  };
  compareRecords(plan.experiences, profile.experiences);
  compareRecords(plan.projects, profile.projects);

  const categories = new Map(profile.skillCategories.map((category) => [category.id, category]));
  const plannedCategories = new Set(plan.skillCategories.map(({ id }) => id));
  drift.added += profile.skillCategories.filter(
    ({ id, skills }) => skills.length > 0 && !plannedCategories.has(id)
  ).length;
  for (const category of plan.skillCategories) {
    const source = categories.get(category.id);
    if (!source) drift.removed += 1;
    else if (!sameSkills(category.originalSkills, source.skills)) drift.changed += 1;
  }
  return drift;
}

export function hasPlanProfileDrift({ changed, added, removed }: PlanProfileDrift): boolean {
  return changed + added + removed > 0;
}
