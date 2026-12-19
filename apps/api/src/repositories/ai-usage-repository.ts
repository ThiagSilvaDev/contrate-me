import { asc, eq } from 'drizzle-orm';
import { AiCallRecordSchema, type AiCallRecord, type AiCallRejections } from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { aiCalls } from '../db/schema.js';
import { parseJsonOrNull } from '../lib/json.js';

export type NewAiCallRow = typeof aiCalls.$inferInsert;
export type AiCallRow = typeof aiCalls.$inferSelect;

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
