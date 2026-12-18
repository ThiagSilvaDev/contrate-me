import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';

export const APPLICATION_NOT_FOUND_MESSAGE = 'Candidatura não encontrada';

/** The stored application, or a 404 the routes pass on as is. */
export async function requireApplicationRow(db: AppDatabase, id: string): Promise<ApplicationRow> {
  const row = await applicationRepo.findById(db, id);
  if (!row) {
    throw new HttpError(404, APPLICATION_NOT_FOUND_MESSAGE);
  }
  return row;
}
