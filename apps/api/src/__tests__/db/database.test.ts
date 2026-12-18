import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase, IN_MEMORY_DATABASE_URL } from '../../db/client.js';
import { withTransaction } from '../../db/transaction.js';
import { createLanguage, getFullProfile } from '../../repositories/profile-repository.js';

describe('createDatabase', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it('migrates a new database and creates the default profile', async () => {
    const handle = await createDatabase(IN_MEMORY_DATABASE_URL);
    try {
      expect((await getFullProfile(handle.db)).basics.id).toBe('default-profile');
    } finally {
      await handle.close();
    }
  });

  it('opens an existing database again without losing its data', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'contrate-me-db-'));
    dirs.push(dir);
    const first = await createDatabase(`pglite:${dir}`);
    await createLanguage(first.db, { name: 'Inglês', proficiency: 'Fluente', sortOrder: 0 });
    await first.close();

    const second = await createDatabase(`pglite:${dir}`);
    try {
      expect((await getFullProfile(second.db)).languages).toMatchObject([{ name: 'Inglês' }]);
    } finally {
      await second.close();
    }
  });
});

describe('withTransaction', () => {
  it('rolls back every write made through db when the work throws', async () => {
    const handle = await createDatabase(IN_MEMORY_DATABASE_URL);
    try {
      await expect(
        withTransaction(handle.db, async () => {
          await createLanguage(handle.db, { name: 'Inglês', proficiency: 'Fluente', sortOrder: 0 });
          throw new Error('stop');
        })
      ).rejects.toThrow('stop');
      expect((await getFullProfile(handle.db)).languages).toEqual([]);
    } finally {
      await handle.close();
    }
  });
});
