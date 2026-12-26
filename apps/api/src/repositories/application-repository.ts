import { createHash } from 'node:crypto';
import {
  AppliedInstructionSkillSnapshotSchema,
  ApplicationOutcomeSchema,
  ApplicationSourceSchema,
  DEFAULT_MODEL_CHOICE,
  AiModelSchema,
  EvidenceQuestionSetSchema,
  JobAnalysisSchema,
  ReasoningEffortSchema,
  normalizeModelChoice,
  fitMatchScore,
  planMatchScore
} from '@vitfolio/shared';
import type {
  AppliedInstructionSkillSnapshot,
  ApplicationDetail,
  ApplicationOutcome,
  ApplicationSource,
  ApplicationTracking,
  FitAssessment,
  ApplicationStatus,
  ApplicationSummary,
  DensityPreset,
  EvidenceQuestionSet,
  JobAnalysis,
  ModelChoice,
  TailoredResumeData,
  TailoringPlan
} from '@vitfolio/shared';
import type { AppDatabase } from '../db/client.js';
import type { Application, Prisma } from '../generated/prisma/client.js';
import { parseJsonOrNull } from '../lib/json.js';

export type ApplicationRow = Application;
export type NewApplicationRow = Prisma.ApplicationUncheckedCreateInput;
export type UpdateApplicationRow = Prisma.ApplicationUncheckedUpdateManyInput;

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

function parseSource(value: string | null): ApplicationSource | null {
  const parsed = ApplicationSourceSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The columns a summary is built from, so the list query skips the large JSON ones. */
const summarySelect = {
  id: true,
  jobUrl: true,
  jobTitle: true,
  companyName: true,
  matchScore: true,
  pageCount: true,
  densityPreset: true,
  modelUsed: true,
  reasoningUsed: true,
  status: true,
  pdfPath: true,
  docxPath: true,
  submittedAt: true,
  respondedAt: true,
  interviewAt: true,
  offerAt: true,
  interviewDate: true,
  followedUpAt: true,
  remindAt: true,
  outcome: true,
  outcomeAt: true,
  source: true,
  createdAt: true,
  updatedAt: true
} as const satisfies Prisma.ApplicationSelect;

type SummaryRow = Pick<ApplicationRow, keyof typeof summarySelect>;

/** What the user registered about the application since it was ready to send. */
export function rowTracking(row: SummaryRow): ApplicationTracking {
  return {
    submittedAt: row.submittedAt,
    respondedAt: row.respondedAt,
    interviewAt: row.interviewAt,
    offerAt: row.offerAt,
    interviewDate: row.interviewDate,
    followedUpAt: row.followedUpAt,
    remindAt: row.remindAt,
    outcome: parseOutcome(row.outcome),
    outcomeAt: row.outcomeAt
  };
}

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
    tracking: rowTracking(row),
    source: parseSource(row.source),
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

/** Applications of one user. Every query by id carries it, so ids of others match nothing. */
const ownedBy = (userId: string) => ({ profile: { userId } });

export async function listSummaries(
  db: AppDatabase,
  userId: string
): Promise<ApplicationSummary[]> {
  const rows = await db.application.findMany({
    where: ownedBy(userId),
    select: summarySelect,
    orderBy: { updatedAt: 'desc' }
  });
  return rows.map(toSummary);
}

export async function listAssessmentArtifacts(db: AppDatabase, userId: string) {
  return db.application.findMany({
    where: ownedBy(userId),
    select: {
      jobAnalysisJson: true,
      fitAssessmentJson: true,
      tailoringPlanJson: true,
      matchScore: true
    }
  });
}

export async function hasAny(db: AppDatabase): Promise<boolean> {
  const row = await db.application.findFirst({ select: { id: true } });
  return row !== null;
}

/**
 * Every generated file an application points to: of any user for the startup sweep, or of
 * one user before their data is deleted.
 */
export async function listArtifactPaths(db: AppDatabase, userId?: string): Promise<string[]> {
  const rows = await db.application.findMany({
    ...(userId === undefined ? {} : { where: { profile: { userId } } }),
    select: { pdfPath: true, docxPath: true }
  });
  return rows
    .flatMap(({ pdfPath, docxPath }) => [pdfPath, docxPath])
    .filter((filePath): filePath is string => Boolean(filePath));
}

export async function findById(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<ApplicationRow | undefined> {
  return (await db.application.findFirst({ where: { id, ...ownedBy(userId) } })) ?? undefined;
}

/**
 * Reads an application and locks its row until the transaction ends, so a check made on
 * it still holds when the transaction writes. Call it inside `withTransaction`.
 */
export async function findByIdForUpdate(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<ApplicationRow | undefined> {
  const locked = await db.$queryRaw<{ id: string }[]>`
    SELECT a.id FROM applications a
    JOIN profiles p ON p.id = a.profile_id
    WHERE a.id = ${id} AND p.user_id = ${userId}
    FOR UPDATE OF a
  `;
  return locked[0] ? await findById(db, userId, id) : undefined;
}

export async function findDetailById(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<ApplicationDetail | null> {
  const row = await findById(db, userId, id);
  return row ? toDetail(row) : null;
}

export async function insert(db: AppDatabase, values: NewApplicationRow): Promise<ApplicationRow> {
  return db.application.create({ data: values });
}

export async function updateById(
  db: AppDatabase,
  userId: string,
  id: string,
  values: UpdateApplicationRow
): Promise<ApplicationRow | undefined> {
  const rows = await db.application.updateManyAndReturn({
    where: { id, ...ownedBy(userId) },
    data: values
  });
  return rows[0];
}

export async function deleteById(db: AppDatabase, userId: string, id: string): Promise<void> {
  await db.application.deleteMany({ where: { id, ...ownedBy(userId) } });
}
