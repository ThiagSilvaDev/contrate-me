import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';

export const APPLICATION_NOT_FOUND_MESSAGE = 'Candidatura não encontrada';

/**
 * The stored application, or a 404 the routes pass on as is. Someone else's application
 * answers the same as one that does not exist.
 */
export async function requireApplicationRow(
  db: AppDatabase,
  userId: string,
  id: string
): Promise<ApplicationRow> {
  const row = await applicationRepo.findById(db, userId, id);
  if (!row) {
    throw new HttpError(404, APPLICATION_NOT_FOUND_MESSAGE);
  }
  return row;
}
