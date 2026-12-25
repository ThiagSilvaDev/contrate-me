import crypto from 'node:crypto';
import type { InviteRequest } from '@vitfolio/shared';
import type { AppDatabase } from '../db/client.js';

/** Stores a request. Asking again keeps the first one, and with it the place in line. */
export async function addInviteRequest(db: AppDatabase, email: string): Promise<void> {
  await db.inviteRequest.createMany({
    data: [{ id: crypto.randomUUID(), email, requestedAt: new Date() }],
    skipDuplicates: true
  });
}

/** Everyone waiting, oldest first. */
export async function listInviteRequests(db: AppDatabase): Promise<InviteRequest[]> {
  const rows = await db.inviteRequest.findMany({
    orderBy: [{ requestedAt: 'asc' }, { email: 'asc' }]
  });
  return rows.map((row) => ({ ...row, requestedAt: row.requestedAt.toISOString() }));
}

export async function deleteInviteRequest(
  db: AppDatabase,
  where: { id: string } | { email: string }
): Promise<void> {
  await db.inviteRequest.deleteMany({ where });
}
