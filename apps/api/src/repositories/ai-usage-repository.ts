import {
  AiCallRecordSchema,
  MICROS_PER_USD,
  MODEL_PRICING,
  REWRITE_REJECTION_REASONS,
  type AiCallRecord,
  type AiCallRejections,
  type AiModel,
  type AiStep,
  type ApplicationUsageSummary,
  type UsageGroupBy,
  type UsageQualityRow,
  type UsageQuery,
  type UsageRow,
  type UsageSummary,
  type UsageTotals
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { Prisma, type AiCall } from '../generated/prisma/client.js';
import { parseJsonOrNull } from '../lib/json.js';

export type NewAiCallRow = Prisma.AiCallUncheckedCreateInput;
export type AiCallRow = AiCall;

const PRICING_AS_OF = Object.values(MODEL_PRICING)
  .map((price) => price.asOf)
  .sort()
  .at(-1)!;

function toRecord(row: AiCallRow): AiCallRecord {
  const rejections = row.rejectionsJson
    ? parseJsonOrNull<AiCallRejections>(row.rejectionsJson)
    : null;
  return AiCallRecordSchema.parse({
    id: row.id,
    createdAt: row.createdAt,
    applicationId: row.applicationId,
    chatMessageId: row.chatMessageId,
    step: row.step,
    provider: row.provider,
    model: row.model,
    reasoning: row.reasoning,
    attempt: row.attempt,
    transportAttempt: row.transportAttempt,
    outcome: row.outcome,
    errorKind: row.errorKind,
    httpStatus: row.httpStatus,
    durationMs: row.durationMs,
    promptTokens: row.promptTokens,
    cachedTokens: row.cachedTokens,
    cacheMissTokens: row.cacheMissTokens,
    completionTokens: row.completionTokens,
    reasoningTokens: row.reasoningTokens,
    retryReason: row.retryReason,
    schemaIssues: row.schemaIssues,
    rejections,
    estCostMicros: row.estCostMicros
  });
}

function normalizeStartBound(value: string | undefined): string | null {
  if (!value) return null;
  const iso = value.length === 10 ? `${value}T00:00:00.000Z` : value;
  return new Date(iso).toISOString();
}

function normalizeEndBound(value: string | undefined): string | null {
  if (!value) return null;
  const iso = value.length === 10 ? `${value}T23:59:59.999Z` : value;
  return new Date(iso).toISOString();
}

interface RawGroupedRow {
  key: string | null;
  calls: bigint | number | string;
  failedCalls: bigint | number | string;
  abortedCalls: bigint | number | string;
  retriedCalls: bigint | number | string;
  promptTokens: bigint | number | string;
  cachedTokens: bigint | number | string;
  completionTokens: bigint | number | string;
  reasoningTokens: bigint | number | string;
  estCostMicros: bigint | number | string;
}

interface RawQualityRow {
  step: string;
  model: string;
  calls: bigint | number | string;
  retriedCalls: bigint | number | string;
  invalidJsonCalls: bigint | number | string;
}

interface RawRejectionRow {
  step: string;
  model: string;
  rejectionsJson: string | null;
}

function mapUsageRow(raw: RawGroupedRow, fallbackKey: string): UsageRow {
  const estCostMicros = Number(raw.estCostMicros ?? 0);
  return {
    key: raw.key || fallbackKey,
    calls: Number(raw.calls ?? 0),
    failedCalls: Number(raw.failedCalls ?? 0),
    abortedCalls: Number(raw.abortedCalls ?? 0),
    retriedCalls: Number(raw.retriedCalls ?? 0),
    promptTokens: Number(raw.promptTokens ?? 0),
    cachedTokens: Number(raw.cachedTokens ?? 0),
    completionTokens: Number(raw.completionTokens ?? 0),
    reasoningTokens: Number(raw.reasoningTokens ?? 0),
    estCostMicros,
    estCostUsd: estCostMicros / MICROS_PER_USD
  };
}

function sumTotals(rows: UsageRow[]): UsageTotals {
  let calls = 0;
  let failedCalls = 0;
  let abortedCalls = 0;
  let retriedCalls = 0;
  let promptTokens = 0;
  let cachedTokens = 0;
  let completionTokens = 0;
  let reasoningTokens = 0;
  let estCostMicros = 0;

  for (const row of rows) {
    calls += row.calls;
    failedCalls += row.failedCalls;
    abortedCalls += row.abortedCalls;
    retriedCalls += row.retriedCalls;
    promptTokens += row.promptTokens;
    cachedTokens += row.cachedTokens;
    completionTokens += row.completionTokens;
    reasoningTokens += row.reasoningTokens;
    estCostMicros += row.estCostMicros;
  }

  return {
    calls,
    failedCalls,
    abortedCalls,
    retriedCalls,
    promptTokens,
    cachedTokens,
    completionTokens,
    reasoningTokens,
    estCostMicros,
    estCostUsd: estCostMicros / MICROS_PER_USD
  };
}

function groupExpression(groupBy: UsageGroupBy): Prisma.Sql {
  switch (groupBy) {
    case 'model':
      return Prisma.sql`model`;
    case 'step':
      return Prisma.sql`step`;
    case 'application':
      return Prisma.sql`coalesce(application_id, '')`;
    case 'day':
      return Prisma.sql`substring(created_at from 1 for 10)`;
  }
}

function buildWhereClause(conditions: Prisma.Sql[]): Prisma.Sql {
  return conditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
    : Prisma.empty;
}

function sortRows(rows: UsageRow[], groupBy: UsageGroupBy): UsageRow[] {
  if (groupBy === 'day') {
    return [...rows].sort((a, b) => a.key.localeCompare(b.key));
  }
  return [...rows].sort(
    (a, b) => b.estCostMicros - a.estCostMicros || b.calls - a.calls || a.key.localeCompare(b.key)
  );
}

async function queryGroupedRows(
  db: AppDatabase,
  groupBy: UsageGroupBy,
  conditions: Prisma.Sql[]
): Promise<UsageRow[]> {
  const keyExpr = groupExpression(groupBy);
  const whereClause = buildWhereClause(conditions);
  const rawRows = await db.$queryRaw<RawGroupedRow[]>(Prisma.sql`
    SELECT
      ${keyExpr} AS key,
      count(*) AS calls,
      count(*) FILTER (WHERE outcome = 'failed') AS "failedCalls",
      count(*) FILTER (WHERE outcome = 'aborted') AS "abortedCalls",
      count(*) FILTER (WHERE outcome = 'retried') AS "retriedCalls",
      coalesce(sum(prompt_tokens), 0) AS "promptTokens",
      coalesce(sum(cached_tokens), 0) AS "cachedTokens",
      coalesce(sum(completion_tokens), 0) AS "completionTokens",
      coalesce(sum(reasoning_tokens), 0) AS "reasoningTokens",
      coalesce(sum(est_cost_micros), 0) AS "estCostMicros"
    FROM ai_calls
    ${whereClause}
    GROUP BY ${keyExpr}
  `);

  const fallback = groupBy === 'application' ? 'unassigned' : 'unknown';
  return sortRows(
    rawRows.map((row) => mapUsageRow(row, fallback)),
    groupBy
  );
}

export async function insertAiCall(db: AppDatabase, row: NewAiCallRow): Promise<void> {
  await db.aiCall.create({ data: row });
}

export async function listAiCallsByApplication(
  db: AppDatabase,
  applicationId: string
): Promise<AiCallRecord[]> {
  const rows = await db.aiCall.findMany({
    where: { applicationId },
    orderBy: { createdAt: 'asc' }
  });
  return rows.map(toRecord);
}

async function queryStepQuality(
  db: AppDatabase,
  conditions: Prisma.Sql[]
): Promise<UsageQualityRow[]> {
  const whereClause = buildWhereClause(conditions);
  const rejectionWhereClause = buildWhereClause([
    ...conditions,
    Prisma.sql`rejections_json IS NOT NULL`
  ]);

  const [grouped, rejectionRows] = await Promise.all([
    db.$queryRaw<RawQualityRow[]>(Prisma.sql`
      SELECT
        step,
        model,
        count(*) AS calls,
        count(*) FILTER (WHERE outcome = 'retried') AS "retriedCalls",
        count(*) FILTER (WHERE retry_reason = 'invalid_json') AS "invalidJsonCalls"
      FROM ai_calls
      ${whereClause}
      GROUP BY step, model
    `),
    db.$queryRaw<RawRejectionRow[]>(Prisma.sql`
      SELECT
        step,
        model,
        rejections_json AS "rejectionsJson"
      FROM ai_calls
      ${rejectionWhereClause}
    `)
  ]);

  const rejectionsByKey = new Map<string, AiCallRejections>();
  for (const row of rejectionRows) {
    if (!row.rejectionsJson) continue;
    const parsed = parseJsonOrNull<Record<string, unknown>>(row.rejectionsJson);
    if (!parsed || typeof parsed !== 'object') continue;
    const composite = `${row.step}\0${row.model}`;
    const target = rejectionsByKey.get(composite) ?? {};
    for (const reason of REWRITE_REJECTION_REASONS) {
      const count = parsed[reason];
      if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
        target[reason] = (target[reason] ?? 0) + Math.trunc(count);
      }
    }
    rejectionsByKey.set(composite, target);
  }

  return grouped
    .map((row) => {
      const calls = Number(row.calls ?? 0);
      const retriedCalls = Number(row.retriedCalls ?? 0);
      const invalidJsonCalls = Number(row.invalidJsonCalls ?? 0);
      return {
        step: row.step as AiStep,
        model: row.model as AiModel,
        calls,
        retriedCalls,
        invalidJsonCalls,
        retryRate: calls > 0 ? retriedCalls / calls : 0,
        invalidJsonRate: calls > 0 ? invalidJsonCalls / calls : 0,
        rejections: rejectionsByKey.get(`${row.step}\0${row.model}`) ?? {}
      };
    })
    .sort(
      (a, b) => b.calls - a.calls || a.step.localeCompare(b.step) || a.model.localeCompare(b.model)
    );
}

export async function summarizeUsage(
  db: AppDatabase,
  userId: string,
  query: UsageQuery
): Promise<UsageSummary> {
  const from = normalizeStartBound(query.from);
  const to = normalizeEndBound(query.to);
  const conditions: Prisma.Sql[] = [Prisma.sql`user_id = ${userId}`];
  if (from) conditions.push(Prisma.sql`created_at >= ${from}`);
  if (to) conditions.push(Prisma.sql`created_at <= ${to}`);

  const rows = await queryGroupedRows(db, query.groupBy, conditions);
  const quality = query.groupBy === 'step' ? await queryStepQuality(db, conditions) : undefined;
  return {
    from,
    to,
    groupBy: query.groupBy,
    totals: sumTotals(rows),
    rows,
    ...(quality !== undefined ? { quality } : {}),
    pricingAsOf: PRICING_AS_OF
  };
}

export async function summaryForApplication(
  db: AppDatabase,
  userId: string,
  applicationId: string
): Promise<ApplicationUsageSummary> {
  const rows = await queryGroupedRows(db, 'model', [
    Prisma.sql`user_id = ${userId}`,
    Prisma.sql`application_id = ${applicationId}`
  ]);
  return {
    applicationId,
    totals: sumTotals(rows),
    rows,
    pricingAsOf: PRICING_AS_OF
  };
}

/** Sums `est_cost_micros` for rows in `[fromIso, toIso]`, of one user or of everyone (null). */
export async function sumCostMicrosInRange(
  db: AppDatabase,
  userId: string | null,
  fromIso: string,
  toIso: string
): Promise<number> {
  const rows = await db.$queryRaw<Array<{ total: bigint | number | string }>>(Prisma.sql`
    SELECT coalesce(sum(est_cost_micros), 0) AS total
    FROM ai_calls
    WHERE created_at >= ${fromIso} AND created_at <= ${toIso}
      ${userId === null ? Prisma.empty : Prisma.sql`AND user_id = ${userId}`}
  `);
  return Number(rows[0]?.total ?? 0);
}

/** Estimated spend per user id for rows in `[fromIso, toIso]`; deleted people are left out. */
export async function costMicrosByUser(
  db: AppDatabase,
  fromIso: string,
  toIso: string
): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<Array<{ userId: string; total: bigint | number | string }>>(
    Prisma.sql`
      SELECT user_id AS "userId", coalesce(sum(est_cost_micros), 0) AS total
      FROM ai_calls
      WHERE created_at >= ${fromIso} AND created_at <= ${toIso} AND user_id IS NOT NULL
      GROUP BY user_id
    `
  );
  return new Map(rows.map(({ userId, total }) => [userId, Number(total)]));
}

/** Deletes `ai_calls` rows older than `cutoffIso` and returns how many rows were removed. */
export async function deleteAiCallsOlderThan(db: AppDatabase, cutoffIso: string): Promise<number> {
  const { count } = await db.aiCall.deleteMany({
    where: { createdAt: { lt: cutoffIso } }
  });
  return count;
}
