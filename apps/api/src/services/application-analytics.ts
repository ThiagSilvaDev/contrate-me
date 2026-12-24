import {
  FitAssessmentSchema,
  JobAnalysisSchema,
  TailoringPlanSchema,
  normalizeLookupKey,
  normalizeSearchText,
  type ApplicationAnalytics,
  type RequirementAssessment
} from '@vitfolio/shared';
import { listAssessmentArtifacts, listSummaries } from '../repositories/application-repository.js';
import type { AppDatabase } from '../db/client.js';
import { parseJsonOrNull } from '../lib/json.js';

const SenioritySchema = JobAnalysisSchema.pick({ seniority: true });
const AssessmentsSchema = TailoringPlanSchema.pick({ requirementAssessments: true });
const FitRequirementsSchema = FitAssessmentSchema.pick({ requirements: true });

const SENIORITY_LABELS: Record<string, string> = {
  estagio: 'Estágio',
  estagiario: 'Estágio',
  intern: 'Estágio',
  internship: 'Estágio',
  junior: 'Júnior',
  jr: 'Júnior',
  pleno: 'Pleno',
  mid: 'Pleno',
  'mid-level': 'Pleno',
  senior: 'Sênior',
  sr: 'Sênior'
};

const EVIDENCE_RANK = { missing: 0, partial: 1, supported: 2 };

/** The most common gaps are the useful ones; the tail only makes the response bigger. */
const MAX_GAPS = 50;

type RequirementGap = ApplicationAnalytics['requirements'][number];

/** Gaps that repeat first, then the ones more jobs ask for as must-haves, then the most common. */
function byImportance(a: RequirementGap, b: RequirementGap): number {
  return (
    Number(b.gaps > 1) - Number(a.gaps > 1) ||
    b.required - a.required ||
    b.gaps - a.gaps ||
    a.label.localeCompare(b.label, 'pt-BR')
  );
}

function distinctRequirements(assessments: RequirementAssessment[]) {
  const byText = new Map<string, RequirementAssessment>();
  for (const item of assessments) {
    const key = normalizeSearchText(item.text);
    if (!key) continue;

    const previous = byText.get(key);
    if (
      !previous ||
      (item.priority === 'required' && previous.priority !== 'required') ||
      (item.priority === previous.priority &&
        EVIDENCE_RANK[item.status] > EVIDENCE_RANK[previous.status])
    ) {
      byText.set(key, item);
    }
  }
  return byText;
}

export async function applicationAnalytics(
  db: AppDatabase,
  userId: string
): Promise<ApplicationAnalytics> {
  const requirements = new Map<string, RequirementGap>();
  const seniorities = new Map<string, { label: string; scored: number; total: number }>();
  let assessedApplications = 0;

  for (const row of await listAssessmentArtifacts(db, userId)) {
    if (row.matchScore !== null) {
      const analysis = SenioritySchema.safeParse(parseJsonOrNull(row.jobAnalysisJson));
      const raw = analysis.data?.seniority.trim();
      const normalized = normalizeSearchText(raw ?? '').replace(/\.$/, '');
      const label = Object.hasOwn(SENIORITY_LABELS, normalized)
        ? SENIORITY_LABELS[normalized]
        : raw || 'Não informada';
      const key = normalizeLookupKey(label);
      const group = seniorities.get(key) ?? { label, scored: 0, total: 0 };
      group.scored++;
      group.total += row.matchScore;
      seniorities.set(key, group);
    }

    // The diagnosis is the latest assessment; older applications only have the plan's copy.
    const fit = FitRequirementsSchema.safeParse(parseJsonOrNull(row.fitAssessmentJson));
    const plan = AssessmentsSchema.safeParse(parseJsonOrNull(row.tailoringPlanJson));
    const distinct = distinctRequirements(
      fit.data?.requirements ?? plan.data?.requirementAssessments ?? []
    );
    if (distinct.size > 0) assessedApplications++;

    for (const [key, item] of distinct) {
      if (item.status === 'supported') continue;
      const group = requirements.get(key) ?? {
        label: item.text.trim(),
        gaps: 0,
        required: 0,
        partial: 0
      };
      group.gaps++;
      if (item.priority === 'required') group.required++;
      if (item.status === 'partial') group.partial++;
      requirements.set(key, group);
    }
  }

  return {
    applications: await listSummaries(db, userId),
    assessedApplications,
    requirements: [...requirements.values()].sort(byImportance).slice(0, MAX_GAPS),
    seniorities: [...seniorities.values()]
      .map(({ label, scored, total }) => ({ label, scored, average: Math.round(total / scored) }))
      .sort((a, b) => b.scored - a.scored || a.label.localeCompare(b.label, 'pt-BR'))
  };
}
