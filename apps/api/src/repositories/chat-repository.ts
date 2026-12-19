import crypto from 'node:crypto';
import { and, asc, desc, eq, max } from 'drizzle-orm';
import {
  ChatCardSchema,
  ChatMessageStatusSchema,
  ChatReferenceSchema,
  ChatRequestSchema,
  ChatRoleSchema,
  CheckpointOriginSchema,
  TailoringPlanSchema,
  type ChatCard,
  type ChatCheckpoint,
  type ChatMessage,
  type ChatMessageStatus,
  type ChatReference,
  type ChatRequest,
  type ChatRole,
  type CheckpointOrigin,
  type TailoringPlan
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { firstRow, withTransaction } from '../db/transaction.js';
import { applicationCheckpoints, applicationMessages, applications } from '../db/schema.js';

type MessageRow = typeof applicationMessages.$inferSelect;
type CheckpointRow = typeof applicationCheckpoints.$inferSelect;

function parseArray<T>(
  raw: string,
  item: { safeParse(value: unknown): { success: boolean; data?: T } }
): T[] {
  let values: unknown;
  try {
    values = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(values)) return [];
  // Cards from an older contract are dropped rather than failing the whole thread.
  return values.flatMap((value) => {
    const parsed = item.safeParse(value);
    return parsed.success ? [parsed.data as T] : [];
  });
}

function toMessage(row: MessageRow): ChatMessage {
  const role = ChatRoleSchema.safeParse(row.role);
  const status = ChatMessageStatusSchema.safeParse(row.status);
  return {
    id: row.id,
    applicationId: row.applicationId,
    role: role.success ? role.data : 'note',
    text: row.text,
    status: status.success ? status.data : 'ok',
    cards: parseArray<ChatCard>(row.cardsJson, ChatCardSchema),
    references: parseArray<ChatReference>(row.referencesJson, ChatReferenceSchema),
    createdAt: row.createdAt
  };
}

function toCheckpoint(row: CheckpointRow): ChatCheckpoint {
  const origin = CheckpointOriginSchema.safeParse(row.origin);
  return {
    id: row.id,
    applicationId: row.applicationId,
    messageId: row.messageId,
    origin: origin.success ? origin.data : 'ai',
    label: row.label,
    changeCount: row.changeCount,
    createdAt: row.createdAt
  };
}

export async function listMessages(db: AppDatabase, applicationId: string): Promise<ChatMessage[]> {
  return (
    await db
      .select()
      .from(applicationMessages)
      .where(eq(applicationMessages.applicationId, applicationId))
      .orderBy(asc(applicationMessages.seq))
  ).map(toMessage);
}

/** The latest messages, oldest first: the window the model sees each turn. */
export async function recentMessages(
  db: AppDatabase,
  applicationId: string,
  limit: number
): Promise<ChatMessage[]> {
  return (
    await db
      .select()
      .from(applicationMessages)
      .where(eq(applicationMessages.applicationId, applicationId))
      .orderBy(desc(applicationMessages.seq))
      .limit(limit)
  )
    .reverse()
    .map(toMessage);
}

/**
 * The next number in an application's thread. Call it inside a transaction: it locks the
 * application row, so two writers never take the same number.
 */
async function nextSeq(
  db: AppDatabase,
  table: typeof applicationMessages | typeof applicationCheckpoints,
  applicationId: string
): Promise<number> {
  await db
    .select({ id: applications.id })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .for('update');
  const row = firstRow(
    await db
      .select({ value: max(table.seq) })
      .from(table)
      .where(eq(table.applicationId, applicationId))
  );
  return (row?.value ?? 0) + 1;
}

export interface NewChatMessage {
  /** Pre-generated id so calls made before storing the message can still link to it. */
  id?: string;
  role: ChatRole;
  text: string;
  status?: ChatMessageStatus;
  cards?: ChatCard[];
  references?: ChatReference[];
  /** What a user message asked for; a retry reads it back. */
  request?: ChatRequest;
}

export async function insertMessage(
  db: AppDatabase,
  applicationId: string,
  message: NewChatMessage
): Promise<ChatMessage> {
  const id = message.id ?? crypto.randomUUID();
  await withTransaction(db, async () =>
    db.insert(applicationMessages).values({
      id,
      applicationId,
      seq: await nextSeq(db, applicationMessages, applicationId),
      role: message.role,
      text: message.text,
      status: message.status ?? 'ok',
      cardsJson: JSON.stringify(message.cards ?? []),
      referencesJson: JSON.stringify(message.references ?? []),
      requestJson: message.request ? JSON.stringify(message.request) : null,
      createdAt: new Date().toISOString()
    })
  );
  return toMessage(
    firstRow(await db.select().from(applicationMessages).where(eq(applicationMessages.id, id)))!
  );
}

/** What a stored message asked for; null for messages older than the guided chat. */
export async function messageRequest(
  db: AppDatabase,
  messageId: string
): Promise<ChatRequest | null> {
  const row = firstRow(
    await db
      .select({ requestJson: applicationMessages.requestJson })
      .from(applicationMessages)
      .where(eq(applicationMessages.id, messageId))
  );
  if (!row?.requestJson) return null;
  try {
    const parsed = ChatRequestSchema.safeParse(JSON.parse(row.requestJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function updateMessageStatus(
  db: AppDatabase,
  messageId: string,
  status: ChatMessageStatus
): Promise<void> {
  await db.update(applicationMessages).set({ status }).where(eq(applicationMessages.id, messageId));
}

export async function listCheckpoints(
  db: AppDatabase,
  applicationId: string
): Promise<ChatCheckpoint[]> {
  return (
    await db
      .select()
      .from(applicationCheckpoints)
      .where(eq(applicationCheckpoints.applicationId, applicationId))
      .orderBy(asc(applicationCheckpoints.seq))
  ).map(toCheckpoint);
}

export async function latestCheckpoint(
  db: AppDatabase,
  applicationId: string
): Promise<ChatCheckpoint | null> {
  const row = firstRow(
    await db
      .select()
      .from(applicationCheckpoints)
      .where(eq(applicationCheckpoints.applicationId, applicationId))
      .orderBy(desc(applicationCheckpoints.seq))
      .limit(1)
  );
  return row ? toCheckpoint(row) : null;
}

export async function checkpointPlan(
  db: AppDatabase,
  applicationId: string,
  checkpointId: string
): Promise<TailoringPlan | null> {
  const row = firstRow(
    await db
      .select()
      .from(applicationCheckpoints)
      .where(
        and(
          eq(applicationCheckpoints.id, checkpointId),
          eq(applicationCheckpoints.applicationId, applicationId)
        )
      )
  );
  if (!row) return null;
  try {
    const parsed = TailoringPlanSchema.safeParse(JSON.parse(row.planJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function findCheckpoint(
  db: AppDatabase,
  applicationId: string,
  checkpointId: string
): Promise<ChatCheckpoint | null> {
  const row = firstRow(
    await db
      .select()
      .from(applicationCheckpoints)
      .where(
        and(
          eq(applicationCheckpoints.id, checkpointId),
          eq(applicationCheckpoints.applicationId, applicationId)
        )
      )
  );
  return row ? toCheckpoint(row) : null;
}

export interface NewCheckpoint {
  origin: CheckpointOrigin;
  label: string;
  changeCount: number;
  plan: TailoringPlan;
  messageId?: string | null;
}

export async function insertCheckpoint(
  db: AppDatabase,
  applicationId: string,
  checkpoint: NewCheckpoint
): Promise<ChatCheckpoint> {
  const id = crypto.randomUUID();
  await withTransaction(db, async () =>
    db.insert(applicationCheckpoints).values({
      id,
      applicationId,
      messageId: checkpoint.messageId ?? null,
      seq: await nextSeq(db, applicationCheckpoints, applicationId),
      origin: checkpoint.origin,
      label: checkpoint.label,
      changeCount: checkpoint.changeCount,
      planJson: JSON.stringify(checkpoint.plan),
      createdAt: new Date().toISOString()
    })
  );
  return (await findCheckpoint(db, applicationId, id))!;
}

/** Links a checkpoint to the message that announced it (stored after the checkpoint). */
export async function linkCheckpointMessage(
  db: AppDatabase,
  checkpointId: string,
  messageId: string
): Promise<void> {
  await db
    .update(applicationCheckpoints)
    .set({ messageId })
    .where(eq(applicationCheckpoints.id, checkpointId));
}
