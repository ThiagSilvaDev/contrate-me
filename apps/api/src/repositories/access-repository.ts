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

/** The account behind an invite, once the person signed in. */
export interface AccessAccount {
  id: string;
  name: string;
  lastSeenAt: Date | null;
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

/** Everyone invited or removed, oldest first, with the account of who already signed in. */
export async function listAccess(
  db: AppDatabase
): Promise<Array<AccessRecord & { account: AccessAccount | null }>> {
  const rows = await db.invite.findMany({ orderBy: [{ createdAt: 'asc' }, { email: 'asc' }] });
  const users = await db.user.findMany({
    select: { id: true, email: true, name: true, lastSeenAt: true }
  });
  const byEmail = new Map(users.map(({ email, ...account }) => [email, account]));
  return rows.map((row) => ({ ...toAccessRecord(row), account: byEmail.get(row.email) ?? null }));
}

/**
 * Invites an email, or lets a removed person back in with the data they had and, unless
 * another one is given, the limit too.
 */
export async function grantAccess(
  db: AppDatabase,
  email: string,
  role: UserRole,
  limit?: UserLimit
): Promise<AccessRecord> {
  const columns = { role, ...(limit ? limitColumns(limit) : {}) };
  const row = await db.invite.upsert({
    where: { email },
    create: { id: crypto.randomUUID(), email, createdAt: new Date().toISOString(), ...columns },
    update: { ...columns, removedAt: null }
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
 * their user id, or null when they never signed in: that invite leaves nothing behind.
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
    else await db.invite.deleteMany({ where: { id } });
    return user?.id ?? null;
  });
}

/**
 * Deletes for good a removed person and everything they own. Their AI calls stay without
 * an owner or an application, because the money was spent. Returns false, changing
 * nothing, when the person has access again.
 */
export async function deleteRemovedPerson(
  db: AppDatabase,
  { id, email }: Pick<AccessRecord, 'id' | 'email'>
): Promise<boolean> {
  return await withTransaction(db, async () => {
    // First, so inviting them again waits for the end and finds a new person.
    const { count } = await db.invite.deleteMany({ where: { id, removedAt: { not: null } } });
    if (count === 0) return false;
    await db.verification.deleteMany({ where: { identifier: `sign-in-otp-${email}` } });
    await db.rateLimit.deleteMany({ where: { key: codeRateLimitKey(email) } });
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return true;
    const owned = { where: { userId: user.id } };
    await db.aiCall.updateMany({
      ...owned,
      data: { userId: null, applicationId: null, chatMessageId: null }
    });
    // The rest goes with the profile (applications, chats) and the user (sessions, accounts…).
    await db.profile.deleteMany(owned);
    await db.instructionSkill.deleteMany(owned);
    await db.user.delete({ where: { id: user.id } });
    return true;
  });
}

export async function recordLastSeen(db: AppDatabase, userId: string, at: Date): Promise<void> {
  await db.user.updateMany({ where: { id: userId }, data: { lastSeenAt: at } });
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

/** The counter of codes sent to an address. */
export function codeRateLimitKey(email: string): string {
  return `code:${email}`;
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
