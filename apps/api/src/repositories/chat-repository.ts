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
import { applicationCheckpoints, applicationMessages } from '../db/schema.js';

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

export function listMessages(db: AppDatabase, applicationId: string): ChatMessage[] {
  return db
    .select()
    .from(applicationMessages)
    .where(eq(applicationMessages.applicationId, applicationId))
    .orderBy(asc(applicationMessages.seq))
    .all()
    .map(toMessage);
}

/** The latest messages, oldest first: the window the model sees each turn. */
export function recentMessages(
  db: AppDatabase,
  applicationId: string,
  limit: number
): ChatMessage[] {
  return db
    .select()
    .from(applicationMessages)
    .where(eq(applicationMessages.applicationId, applicationId))
    .orderBy(desc(applicationMessages.seq))
    .limit(limit)
    .all()
    .reverse()
    .map(toMessage);
}

function nextSeq(
  db: AppDatabase,
  table: typeof applicationMessages | typeof applicationCheckpoints,
  applicationId: string
): number {
  const row = db
    .select({ value: max(table.seq) })
    .from(table)
    .where(eq(table.applicationId, applicationId))
    .get();
  return (row?.value ?? 0) + 1;
}

export interface NewChatMessage {
  role: ChatRole;
  text: string;
  status?: ChatMessageStatus;
  cards?: ChatCard[];
  references?: ChatReference[];
  /** What a user message asked for; a retry reads it back. */
  request?: ChatRequest;
}

export function insertMessage(
  db: AppDatabase,
  applicationId: string,
  message: NewChatMessage
): ChatMessage {
  const id = crypto.randomUUID();
  db.insert(applicationMessages)
    .values({
      id,
      applicationId,
      seq: nextSeq(db, applicationMessages, applicationId),
      role: message.role,
      text: message.text,
      status: message.status ?? 'ok',
      cardsJson: JSON.stringify(message.cards ?? []),
      referencesJson: JSON.stringify(message.references ?? []),
      requestJson: message.request ? JSON.stringify(message.request) : null,
      createdAt: new Date().toISOString()
    })
    .run();
  return toMessage(
    db.select().from(applicationMessages).where(eq(applicationMessages.id, id)).get()!
  );
}

/** What a stored message asked for; null for messages older than the guided chat. */
export function messageRequest(db: AppDatabase, messageId: string): ChatRequest | null {
  const row = db
    .select({ requestJson: applicationMessages.requestJson })
    .from(applicationMessages)
    .where(eq(applicationMessages.id, messageId))
    .get();
  if (!row?.requestJson) return null;
  try {
    const parsed = ChatRequestSchema.safeParse(JSON.parse(row.requestJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function updateMessageStatus(
  db: AppDatabase,
  messageId: string,
  status: ChatMessageStatus
): void {
  db.update(applicationMessages).set({ status }).where(eq(applicationMessages.id, messageId)).run();
}

export function listCheckpoints(db: AppDatabase, applicationId: string): ChatCheckpoint[] {
  return db
    .select()
    .from(applicationCheckpoints)
    .where(eq(applicationCheckpoints.applicationId, applicationId))
    .orderBy(asc(applicationCheckpoints.seq))
    .all()
    .map(toCheckpoint);
}

export function latestCheckpoint(db: AppDatabase, applicationId: string): ChatCheckpoint | null {
  const row = db
    .select()
    .from(applicationCheckpoints)
    .where(eq(applicationCheckpoints.applicationId, applicationId))
    .orderBy(desc(applicationCheckpoints.seq))
    .limit(1)
    .get();
  return row ? toCheckpoint(row) : null;
}

export function checkpointPlan(
  db: AppDatabase,
  applicationId: string,
  checkpointId: string
): TailoringPlan | null {
  const row = db
    .select()
    .from(applicationCheckpoints)
    .where(
      and(
        eq(applicationCheckpoints.id, checkpointId),
        eq(applicationCheckpoints.applicationId, applicationId)
      )
    )
    .get();
  if (!row) return null;
  try {
    const parsed = TailoringPlanSchema.safeParse(JSON.parse(row.planJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function findCheckpoint(
  db: AppDatabase,
  applicationId: string,
  checkpointId: string
): ChatCheckpoint | null {
  const row = db
    .select()
    .from(applicationCheckpoints)
    .where(
      and(
        eq(applicationCheckpoints.id, checkpointId),
        eq(applicationCheckpoints.applicationId, applicationId)
      )
    )
    .get();
  return row ? toCheckpoint(row) : null;
}

export interface NewCheckpoint {
  origin: CheckpointOrigin;
  label: string;
  changeCount: number;
  plan: TailoringPlan;
  messageId?: string | null;
}

export function insertCheckpoint(
  db: AppDatabase,
  applicationId: string,
  checkpoint: NewCheckpoint
): ChatCheckpoint {
  const id = crypto.randomUUID();
  db.insert(applicationCheckpoints)
    .values({
      id,
      applicationId,
      messageId: checkpoint.messageId ?? null,
      seq: nextSeq(db, applicationCheckpoints, applicationId),
      origin: checkpoint.origin,
      label: checkpoint.label,
      changeCount: checkpoint.changeCount,
      planJson: JSON.stringify(checkpoint.plan),
      createdAt: new Date().toISOString()
    })
    .run();
  return findCheckpoint(db, applicationId, id)!;
}

/** Links a checkpoint to the message that announced it (stored after the checkpoint). */
export function linkCheckpointMessage(
  db: AppDatabase,
  checkpointId: string,
  messageId: string
): void {
  db.update(applicationCheckpoints)
    .set({ messageId })
    .where(eq(applicationCheckpoints.id, checkpointId))
    .run();
}
