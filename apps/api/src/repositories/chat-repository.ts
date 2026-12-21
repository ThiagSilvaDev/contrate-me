import crypto from 'node:crypto';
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
import { withTransaction } from '../db/transaction.js';
import type { ApplicationCheckpoint, ApplicationMessage } from '../generated/prisma/client.js';

type MessageRow = ApplicationMessage;
type CheckpointRow = ApplicationCheckpoint;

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
  const rows = await db.applicationMessage.findMany({
    where: { applicationId },
    orderBy: { seq: 'asc' }
  });
  return rows.map(toMessage);
}

/** The latest messages, oldest first: the window the model sees each turn. */
export async function recentMessages(
  db: AppDatabase,
  applicationId: string,
  limit: number
): Promise<ChatMessage[]> {
  const rows = await db.applicationMessage.findMany({
    where: { applicationId },
    orderBy: { seq: 'desc' },
    take: limit
  });
  return rows.reverse().map(toMessage);
}

/**
 * The next number in an application's thread. Call it inside a transaction: it locks the
 * application row, so two writers never take the same number.
 */
async function nextSeq(
  db: AppDatabase,
  table: 'messages' | 'checkpoints',
  applicationId: string
): Promise<number> {
  await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM applications WHERE id = ${applicationId} FOR UPDATE
  `;
  const agg =
    table === 'messages'
      ? await db.applicationMessage.aggregate({
          where: { applicationId },
          _max: { seq: true }
        })
      : await db.applicationCheckpoint.aggregate({
          where: { applicationId },
          _max: { seq: true }
        });
  return (agg._max.seq ?? 0) + 1;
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
  const row = await withTransaction(db, async () =>
    db.applicationMessage.create({
      data: {
        id,
        applicationId,
        seq: await nextSeq(db, 'messages', applicationId),
        role: message.role,
        text: message.text,
        status: message.status ?? 'ok',
        cardsJson: JSON.stringify(message.cards ?? []),
        referencesJson: JSON.stringify(message.references ?? []),
        requestJson: message.request ? JSON.stringify(message.request) : null,
        createdAt: new Date().toISOString()
      }
    })
  );
  return toMessage(row);
}

/** What a stored message asked for; null for messages older than the guided chat. */
export async function messageRequest(
  db: AppDatabase,
  messageId: string
): Promise<ChatRequest | null> {
  const row = await db.applicationMessage.findUnique({
    where: { id: messageId },
    select: { requestJson: true }
  });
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
  await db.applicationMessage.updateMany({
    where: { id: messageId },
    data: { status }
  });
}

export async function listCheckpoints(
  db: AppDatabase,
  applicationId: string
): Promise<ChatCheckpoint[]> {
  const rows = await db.applicationCheckpoint.findMany({
    where: { applicationId },
    orderBy: { seq: 'asc' }
  });
  return rows.map(toCheckpoint);
}

export async function latestCheckpoint(
  db: AppDatabase,
  applicationId: string
): Promise<ChatCheckpoint | null> {
  const row = await db.applicationCheckpoint.findFirst({
    where: { applicationId },
    orderBy: { seq: 'desc' }
  });
  return row ? toCheckpoint(row) : null;
}

export async function checkpointPlan(
  db: AppDatabase,
  applicationId: string,
  checkpointId: string
): Promise<TailoringPlan | null> {
  const row = await db.applicationCheckpoint.findFirst({
    where: { id: checkpointId, applicationId },
    select: { planJson: true }
  });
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
  const row = await db.applicationCheckpoint.findFirst({
    where: { id: checkpointId, applicationId }
  });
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
  const row = await withTransaction(db, async () =>
    db.applicationCheckpoint.create({
      data: {
        id,
        applicationId,
        messageId: checkpoint.messageId ?? null,
        seq: await nextSeq(db, 'checkpoints', applicationId),
        origin: checkpoint.origin,
        label: checkpoint.label,
        changeCount: checkpoint.changeCount,
        planJson: JSON.stringify(checkpoint.plan),
        createdAt: new Date().toISOString()
      }
    })
  );
  return toCheckpoint(row);
}

/** Links a checkpoint to the message that announced it (stored after the checkpoint). */
export async function linkCheckpointMessage(
  db: AppDatabase,
  checkpointId: string,
  messageId: string
): Promise<void> {
  await db.applicationCheckpoint.updateMany({
    where: { id: checkpointId },
    data: { messageId }
  });
}
