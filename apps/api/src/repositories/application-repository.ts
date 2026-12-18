import { createHash } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import {
  AppliedInstructionSkillSnapshotSchema,
  ApplicationOutcomeSchema,
  DEFAULT_MODEL_CHOICE,
  AiModelSchema,
  EvidenceQuestionSetSchema,
  JobAnalysisSchema,
  ReasoningEffortSchema,
  normalizeModelChoice,
  fitMatchScore,
  planMatchScore
} from '@contrate-me/shared';
import type {
  AppliedInstructionSkillSnapshot,
  ApplicationDetail,
  ApplicationOutcome,
  FitAssessment,
  ApplicationStatus,
  ApplicationSummary,
  DensityPreset,
  EvidenceQuestionSet,
  JobAnalysis,
  ModelChoice,
  TailoredResumeData,
  TailoringPlan
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { firstRow } from '../db/transaction.js';
import { applications } from '../db/schema.js';
import { parseJsonOrNull } from '../lib/json.js';

export type ApplicationRow = typeof applications.$inferSelect;
export type NewApplicationRow = typeof applications.$inferInsert;
export type UpdateApplicationRow = Partial<NewApplicationRow>;

// Re-exported for callers that read stored JSON through this module.
export { parseJsonOrNull };

/**
 * Reads a stored analysis through the current schema, so analyses saved before a
 * contract change (plain-string requirements, no eligibility) keep working.
 */
export function parseJobAnalysis(raw: string | null): JobAnalysis | null {
  const parsed = JobAnalysisSchema.safeParse(parseJsonOrNull<unknown>(raw));
  return parsed.success ? parsed.data : null;
}

/** Stored evidence questions; unreadable JSON counts as none. */
export function parseEvidenceQuestions(raw: string | null): EvidenceQuestionSet | null {
  const parsed = EvidenceQuestionSetSchema.safeParse(parseJsonOrNull<unknown>(raw));
  return parsed.success ? parsed.data : null;
}

/**
 * Columns that must change together whenever a plan is stored. The diagnosis,
 * when present, is the latest assessment and owns the listed score.
 */
export function planColumns(
  plan: TailoringPlan,
  fit?: FitAssessment | null
): Pick<NewApplicationRow, 'tailoringPlanJson' | 'matchScore'> {
  return {
    tailoringPlanJson: JSON.stringify(plan),
    matchScore: fit ? fitMatchScore(fit) : planMatchScore(plan)
  };
}

/** Columns that must change together whenever a diagnosis is stored without a plan. */
export function fitColumns(
  fit: FitAssessment
): Pick<NewApplicationRow, 'fitAssessmentJson' | 'matchScore'> {
  return { fitAssessmentJson: JSON.stringify(fit), matchScore: fitMatchScore(fit) };
}

/**
 * Identifies the plan a document was made from. The sources of a rewrite are not
 * printed, so they never make a document stale.
 */
export function planHash(planJson: string | null): string | null {
  if (planJson === null) return null;
  const plan = parseJsonOrNull<unknown>(planJson);
  const printed = plan
    ? JSON.stringify(plan, (_key, value: unknown) => {
        if (!value || typeof value !== 'object' || !('finalText' in value)) return value;
        return { ...value, evidenceIds: undefined };
      })
    : planJson;
  return createHash('sha256').update(printed).digest('hex');
}

/** Skills frozen on the application at creation; older rows have none. */
export function appliedInstructionSkillSnapshots(
  row: ApplicationRow
): AppliedInstructionSkillSnapshot[] {
  const parsed = AppliedInstructionSkillSnapshotSchema.array().safeParse(
    parseJsonOrNull<unknown>(row.instructionSkillsJson)
  );
  return parsed.success ? parsed.data : [];
}

/** The model choice stored on an application; unknown values fall back to the default. */
export function rowModelChoice(
  row: Pick<ApplicationRow, 'modelUsed' | 'reasoningUsed'>
): ModelChoice {
  const model = AiModelSchema.safeParse(row.modelUsed);
  const reasoning = ReasoningEffortSchema.safeParse(row.reasoningUsed);
  return normalizeModelChoice({
    model: model.success ? model.data : DEFAULT_MODEL_CHOICE.model,
    reasoning: reasoning.success ? reasoning.data : DEFAULT_MODEL_CHOICE.reasoning
  });
}

function parseOutcome(value: string | null): ApplicationOutcome | null {
  const parsed = ApplicationOutcomeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The columns a summary is built from, so the list query skips the large JSON ones. */
const summaryColumns = {
  id: applications.id,
  jobUrl: applications.jobUrl,
  jobTitle: applications.jobTitle,
  companyName: applications.companyName,
  matchScore: applications.matchScore,
  pageCount: applications.pageCount,
  densityPreset: applications.densityPreset,
  modelUsed: applications.modelUsed,
  reasoningUsed: applications.reasoningUsed,
  status: applications.status,
  pdfPath: applications.pdfPath,
  docxPath: applications.docxPath,
  submittedAt: applications.submittedAt,
  respondedAt: applications.respondedAt,
  interviewAt: applications.interviewAt,
  offerAt: applications.offerAt,
  outcome: applications.outcome,
  outcomeAt: applications.outcomeAt,
  createdAt: applications.createdAt,
  updatedAt: applications.updatedAt
} as const;

type SummaryRow = Pick<ApplicationRow, keyof typeof summaryColumns>;

export function toSummary(row: SummaryRow): ApplicationSummary {
  const model = rowModelChoice(row);
  return {
    id: row.id,
    jobUrl: row.jobUrl,
    jobTitle: row.jobTitle,
    companyName: row.companyName,
    matchScore: row.matchScore,
    pageCount: row.pageCount,
    densityPreset: (row.densityPreset as DensityPreset) || 'normal',
    modelUsed: model.model,
    reasoningUsed: model.reasoning,
    status: (row.status as ApplicationStatus) || 'draft',
    hasPdf: Boolean(row.pdfPath),
    hasDocx: Boolean(row.docxPath),
    tracking: {
      submittedAt: row.submittedAt,
      respondedAt: row.respondedAt,
      interviewAt: row.interviewAt,
      offerAt: row.offerAt,
      outcome: parseOutcome(row.outcome),
      outcomeAt: row.outcomeAt
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export function toDetail(row: ApplicationRow): ApplicationDetail {
  return {
    ...toSummary(row),
    docxMatchesPlan: row.docxPlanHash ? row.docxPlanHash === planHash(row.tailoringPlanJson) : null,
    pdfExportError: row.pdfExportError,
    pdfMatchesPlan: row.pdfPlanHash ? row.pdfPlanHash === planHash(row.tailoringPlanJson) : null,
    rawJobText: row.rawJobText,
    jobAnalysis: parseJobAnalysis(row.jobAnalysisJson),
    fitAssessment: parseJsonOrNull<FitAssessment>(row.fitAssessmentJson),
    tailoringPlan: parseJsonOrNull<TailoringPlan>(row.tailoringPlanJson),
    tailoredData: parseJsonOrNull<TailoredResumeData>(row.tailoredDataJson),
    appliedInstructionSkills: appliedInstructionSkillSnapshots(row).map(({ id, name }) => ({
      id,
      name
    })),
    evidenceQuestions: parseEvidenceQuestions(row.evidenceQuestionsJson)
  };
}

export async function listSummaries(db: AppDatabase): Promise<ApplicationSummary[]> {
  const rows = await db
    .select(summaryColumns)
    .from(applications)
    .orderBy(desc(applications.updatedAt));
  return rows.map(toSummary);
}

export async function listAssessmentArtifacts(db: AppDatabase) {
  return await db
    .select({
      jobAnalysisJson: applications.jobAnalysisJson,
      fitAssessmentJson: applications.fitAssessmentJson,
      tailoringPlanJson: applications.tailoringPlanJson,
      matchScore: applications.matchScore
    })
    .from(applications);
}

/** Every generated file an application points to. */
export async function hasAny(db: AppDatabase): Promise<boolean> {
  return (
    firstRow(await db.select({ id: applications.id }).from(applications).limit(1)) !== undefined
  );
}

export async function listArtifactPaths(db: AppDatabase): Promise<string[]> {
  return (
    await db
      .select({ pdfPath: applications.pdfPath, docxPath: applications.docxPath })
      .from(applications)
  )
    .flatMap(({ pdfPath, docxPath }) => [pdfPath, docxPath])
    .filter((filePath): filePath is string => Boolean(filePath));
}

export async function findById(db: AppDatabase, id: string): Promise<ApplicationRow | undefined> {
  return firstRow(await db.select().from(applications).where(eq(applications.id, id)));
}

/**
 * Reads an application and locks its row until the transaction ends, so a check made on
 * it still holds when the transaction writes. Call it inside `withTransaction`.
 */
export async function findByIdForUpdate(
  db: AppDatabase,
  id: string
): Promise<ApplicationRow | undefined> {
  return firstRow(
    await db.select().from(applications).where(eq(applications.id, id)).for('update')
  );
}

export async function findDetailById(
  db: AppDatabase,
  id: string
): Promise<ApplicationDetail | null> {
  const row = await findById(db, id);
  return row ? toDetail(row) : null;
}

export async function insert(db: AppDatabase, values: NewApplicationRow): Promise<ApplicationRow> {
  await db.insert(applications).values(values);
  return (await findById(db, values.id))!;
}

export async function updateById(
  db: AppDatabase,
  id: string,
  values: UpdateApplicationRow
): Promise<ApplicationRow | undefined> {
  await db.update(applications).set(values).where(eq(applications.id, id));
  return await findById(db, id);
}

export async function deleteById(db: AppDatabase, id: string): Promise<void> {
  await db.delete(applications).where(eq(applications.id, id));
}
