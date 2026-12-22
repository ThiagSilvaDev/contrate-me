import crypto from 'node:crypto';
import {
  UserLimitSchema,
  UserRoleSchema,
  type UserLimit,
  type UserRole
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import type { Invite as InviteRow } from '../generated/prisma/client.js';

/** The user the login migration gives existing data to, until `ADMIN_EMAIL` claims it. */
const OWNER_ID = 'owner';
const OWNER_PLACEHOLDER_EMAIL = 'owner@contrate-me.invalid';

export interface AccessRecord {
  id: string;
  email: string;
  role: UserRole;
  limit: UserLimit;
  createdAt: string;
  removed: boolean;
}

function toAccessRecord(row: InviteRow): AccessRecord {
  const role = UserRoleSchema.safeParse(row.role);
  const limit = UserLimitSchema.safeParse({ kind: row.limitKind, usd: row.limitUsd });
  return {
    id: row.id,
    email: row.email,
    // An unreadable role or limit falls back to the most restrictive meaning.
    role: role.success ? role.data : 'member',
    limit: limit.success ? limit.data : { kind: 'default' },
    createdAt: row.createdAt,
    removed: row.removedAt !== null
  };
}

function limitColumns(limit: UserLimit): Pick<InviteRow, 'limitKind' | 'limitUsd'> {
  return { limitKind: limit.kind, limitUsd: limit.kind === 'custom' ? limit.usd : null };
}

/** The invite that lets this email in; null when it has none or was removed. */
export async function findActiveAccess(
  db: AppDatabase,
  email: string
): Promise<AccessRecord | null> {
  const row = await db.invite.findFirst({ where: { email: email.toLowerCase(), removedAt: null } });
  return row ? toAccessRecord(row) : null;
}

export async function findAccessByUserId(
  db: AppDatabase,
  userId: string
): Promise<AccessRecord | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  return user ? await findActiveAccess(db, user.email) : null;
}

export async function findAccessById(db: AppDatabase, id: string): Promise<AccessRecord | null> {
  const row = await db.invite.findUnique({ where: { id } });
  return row ? toAccessRecord(row) : null;
}

/** Everyone invited or removed, oldest first, with the user id of who already signed in. */
export async function listAccess(
  db: AppDatabase
): Promise<Array<AccessRecord & { userId: string | null }>> {
  const rows = await db.invite.findMany({ orderBy: [{ createdAt: 'asc' }, { email: 'asc' }] });
  const users = await db.user.findMany({ select: { id: true, email: true } });
  const idByEmail = new Map(users.map(({ id, email }) => [email, id]));
  return rows.map((row) => ({ ...toAccessRecord(row), userId: idByEmail.get(row.email) ?? null }));
}

/** Invites an email, or lets a removed person back in with the data and limit they had. */
export async function grantAccess(
  db: AppDatabase,
  email: string,
  role: UserRole
): Promise<AccessRecord> {
  const row = await db.invite.upsert({
    where: { email },
    create: { id: crypto.randomUUID(), email, role, createdAt: new Date().toISOString() },
    update: { role, removedAt: null }
  });
  return toAccessRecord(row);
}

export async function updateAccess(
  db: AppDatabase,
  id: string,
  { role, limit }: { role?: UserRole; limit?: UserLimit }
): Promise<void> {
  await db.invite.updateMany({
    where: { id },
    data: { ...(role ? { role } : {}), ...(limit ? limitColumns(limit) : {}) }
  });
}

/**
 * Takes access away and ends the person's sessions together. Their data stays. Returns
 * their user id, or null when they never signed in.
 */
export async function revokeAccess(
  db: AppDatabase,
  { id, email }: Pick<AccessRecord, 'id' | 'email'>
): Promise<string | null> {
  return await withTransaction(db, async () => {
    await db.invite.updateMany({
      where: { id, removedAt: null },
      data: { removedAt: new Date().toISOString() }
    });
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (user) await db.session.deleteMany({ where: { userId: user.id } });
    return user?.id ?? null;
  });
}

export async function hasActiveAdmin(db: AppDatabase): Promise<boolean> {
  return (await db.invite.count({ where: { role: 'admin', removedAt: null } })) > 0;
}

/**
 * Makes sure the configured admin can sign in, and hands them the data stored before
 * login existed. Their account starts without a personal limit, so spend from before
 * cannot block it; an admin can change that later.
 */
export async function ensureAdmin(db: AppDatabase, email: string): Promise<void> {
  await withTransaction(db, async () => {
    await db.invite.upsert({
      where: { email },
      create: {
        id: crypto.randomUUID(),
        email,
        role: 'admin',
        limitKind: 'none',
        createdAt: new Date().toISOString()
      },
      update: { role: 'admin', removedAt: null }
    });
    const known = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (known) return;
    // Verified because whoever runs the server vouches for this address.
    await db.user.updateMany({
      where: { id: OWNER_ID, email: OWNER_PLACEHOLDER_EMAIL },
      data: { email, emailVerified: true }
    });
  });
}

/**
 * Counts one use of `key` and says whether it stays within `max` per window. One
 * statement, so concurrent requests cannot both take the last use.
 */
export async function consumeRateLimit(
  db: AppDatabase,
  key: string,
  { windowMs, max }: { windowMs: number; max: number },
  now = Date.now()
): Promise<boolean> {
  const windowStart = BigInt(now - windowMs);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (id, key, count, last_request)
    VALUES (${crypto.randomUUID()}, ${key}, 1, ${BigInt(now)})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.last_request <= ${windowStart} THEN 1 ELSE rate_limits.count + 1 END,
      last_request = CASE WHEN rate_limits.last_request <= ${windowStart} THEN ${BigInt(now)} ELSE rate_limits.last_request END
    RETURNING count
  `;
  return Number(rows[0]?.count ?? max + 1) <= max;
}

/** Drops sign-in leftovers that no longer mean anything: old counters, codes and sessions. */
export async function deleteExpiredAuthRecords(db: AppDatabase, now = new Date()): Promise<void> {
  const dayAgo = BigInt(now.getTime() - 24 * 60 * 60 * 1000);
  await db.rateLimit.deleteMany({ where: { lastRequest: { lt: dayAgo } } });
  await db.verification.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
}
