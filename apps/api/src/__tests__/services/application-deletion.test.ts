import fs from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApplication, messagesOf, parseEvents, startApplication } from '../chat-helpers.js';
import {
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

describe('Deleting an application', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
    await populateTestProfile(ctx.app);
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const remove = (id: string) =>
    ctx.app.inject({ method: 'DELETE', url: `/api/applications/${id}` });
  const get = (path: string) => ctx.app.inject({ method: 'GET', url: `/api/applications${path}` });
  const storedFiles = () => fs.readdir(ctx.tempArtifactsDir);

  it('takes its chat, versions and files with it, and nothing of the others', async () => {
    const { id } = await startApplication(ctx.app);
    const { id: kept } = await startApplication(ctx.app);
    for (const each of [id, kept]) {
      await propose(ctx.applications, each);
      await ctx.applications.generate(each, {});
      // Opening the chat stores the plan as its first version.
      await get(`/${each}/chat`);
    }
    expect(await storedFiles()).toHaveLength(4);

    expect((await remove(id)).json()).toEqual({ ok: true });

    expect((await get(`/${id}`)).statusCode).toBe(404);
    expect((await get('')).json().map((item: { id: string }) => item.id)).toEqual([kept]);
    const ofApplication = { where: { applicationId: id } };
    expect(await ctx.db.applicationMessage.count(ofApplication)).toBe(0);
    expect(await ctx.db.applicationCheckpoint.count(ofApplication)).toBe(0);
    expect(await storedFiles()).toHaveLength(2);
    expect((await get(`/${kept}/download/pdf`)).statusCode).toBe(200);
    expect((await get(`/${kept}/chat`)).json().messages.length).toBeGreaterThan(0);
  });

  it('keeps the Master Profile, which other applications use', async () => {
    const before = (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json();
    await remove(await createApplication(ctx.app));
    expect((await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json()).toEqual(before);
  });

  it('answers 404 the second time', async () => {
    const id = await createApplication(ctx.app);
    expect((await remove(id)).statusCode).toBe(200);
    expect((await remove(id)).statusCode).toBe(404);
  });

  it('waits for a generation in progress, so its files do not stay behind', async () => {
    const id = await createApplication(ctx.app);
    await propose(ctx.applications, id);
    let finishPdf!: () => void;
    const pdfReady = new Promise<void>((resolve) => (finishPdf = resolve));
    vi.mocked(ctx.pdfExporter).mockImplementationOnce(async () => {
      await pdfReady;
      return { buffer: Buffer.from('%PDF-1.4'), pageCount: 1 };
    });

    const generating = ctx.applications.generate(id, {});
    await vi.waitFor(() => expect(ctx.pdfExporter).toHaveBeenCalled());
    const deleting = ctx.applications.deleteById(id);
    finishPdf();
    await expect(generating).resolves.toMatchObject({ application: { status: 'generated' } });
    await deleting;

    expect(await storedFiles()).toEqual([]);
    expect((await get(`/${id}`)).statusCode).toBe(404);
  });

  it('ends a chat turn that is still running for it with an error, and the server goes on', async () => {
    const id = await createApplication(ctx.app);
    await propose(ctx.applications, id);
    const answer = vi.mocked(ctx.ai.chatEdit).getMockImplementation()!;
    vi.mocked(ctx.ai.chatEdit).mockImplementationOnce(async (...args) => {
      await remove(id);
      return answer(...args);
    });

    const turn = await ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${id}/chat`,
      payload: { text: 'encurte o resumo', intent: 'edit' }
    });
    const events = parseEvents(turn.body);
    expect(messagesOf(events).map(({ role }) => role)).toEqual(['user']);
    expect(events.at(-1)).toMatchObject({ type: 'error', message: expect.any(String) });
    expect((await get('')).json()).toEqual([]);
  });
});
