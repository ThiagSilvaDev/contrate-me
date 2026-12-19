import { and, asc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import {
  AiCallRecordSchema,
  MICROS_PER_USD,
  MODEL_PRICING,
  type AiCallRecord,
  type AiCallRejections,
  type ApplicationUsageSummary,
  type UsageGroupBy,
  type UsageQuery,
  type UsageRow,
  type UsageSummary,
  type UsageTotals
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { aiCalls } from '../db/schema.js';
import { parseJsonOrNull } from '../lib/json.js';

export type NewAiCallRow = typeof aiCalls.$inferInsert;
export type AiCallRow = typeof aiCalls.$inferSelect;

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
  calls: number | string;
  failedCalls: number | string;
  abortedCalls: number | string;
  retriedCalls: number | string;
  promptTokens: number | string;
  cachedTokens: number | string;
  completionTokens: number | string;
  reasoningTokens: number | string;
  estCostMicros: number | string;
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

function groupExpression(groupBy: UsageGroupBy) {
  switch (groupBy) {
    case 'model':
      return aiCalls.model;
    case 'step':
      return aiCalls.step;
    case 'application':
      return sql<string>`coalesce(${aiCalls.applicationId}, '')`;
    case 'day':
      return sql<string>`substring(${aiCalls.createdAt} from 1 for 10)`;
  }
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
  where: SQL | undefined
): Promise<UsageRow[]> {
  const keyExpr = groupExpression(groupBy);
  const rawRows = await db
    .select({
      key: keyExpr,
      calls: sql<number>`count(*)`,
      failedCalls: sql<number>`count(*) filter (where ${aiCalls.outcome} = 'failed')`,
      abortedCalls: sql<number>`count(*) filter (where ${aiCalls.outcome} = 'aborted')`,
      retriedCalls: sql<number>`count(*) filter (where ${aiCalls.outcome} = 'retried')`,
      promptTokens: sql<number>`coalesce(sum(${aiCalls.promptTokens}), 0)`,
      cachedTokens: sql<number>`coalesce(sum(${aiCalls.cachedTokens}), 0)`,
      completionTokens: sql<number>`coalesce(sum(${aiCalls.completionTokens}), 0)`,
      reasoningTokens: sql<number>`coalesce(sum(${aiCalls.reasoningTokens}), 0)`,
      estCostMicros: sql<number>`coalesce(sum(${aiCalls.estCostMicros}), 0)`
    })
    .from(aiCalls)
    .where(where)
    .groupBy(keyExpr);

  const fallback = groupBy === 'application' ? 'unassigned' : 'unknown';
  return sortRows(
    rawRows.map((row) => mapUsageRow(row, fallback)),
    groupBy
  );
}

export async function insertAiCall(db: AppDatabase, row: NewAiCallRow): Promise<void> {
  await db.insert(aiCalls).values(row);
}

export async function listAiCallsByApplication(
  db: AppDatabase,
  applicationId: string
): Promise<AiCallRecord[]> {
  const rows = await db
    .select()
    .from(aiCalls)
    .where(eq(aiCalls.applicationId, applicationId))
    .orderBy(asc(aiCalls.createdAt));
  return rows.map(toRecord);
}

export async function summarizeUsage(db: AppDatabase, query: UsageQuery): Promise<UsageSummary> {
  const from = normalizeStartBound(query.from);
  const to = normalizeEndBound(query.to);
  const conditions: SQL[] = [];
  if (from) conditions.push(gte(aiCalls.createdAt, from));
  if (to) conditions.push(lte(aiCalls.createdAt, to));
  const where = conditions.length ? and(...conditions) : undefined;

  const rows = await queryGroupedRows(db, query.groupBy, where);
  return {
    from,
    to,
    groupBy: query.groupBy,
    totals: sumTotals(rows),
    rows,
    pricingAsOf: PRICING_AS_OF
  };
}

export async function summaryForApplication(
  db: AppDatabase,
  applicationId: string
): Promise<ApplicationUsageSummary> {
  const rows = await queryGroupedRows(db, 'model', eq(aiCalls.applicationId, applicationId));
  return {
    applicationId,
    totals: sumTotals(rows),
    rows,
    pricingAsOf: PRICING_AS_OF
  };
}
