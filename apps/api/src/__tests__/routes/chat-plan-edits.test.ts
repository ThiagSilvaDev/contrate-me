import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMutationResult, FullProfile, TailoringPlan } from '@contrate-me/shared';
import { findByIdForUpdate } from '../../repositories/application-repository.js';
import { createApplication, messagesOf, runTurn, threadOf } from '../chat-helpers.js';
import {
  collide,
  createTestApp,
  populateTestProfile,
  propose,
  type TestAppContext
} from '../test-helpers.js';

/** Changes the user makes without the AI: what is refused, and what must stay as it was. */
describe('Changing the résumé by hand', () => {
  let ctx: TestAppContext;
  let id: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await populateTestProfile(ctx.app);
    // An experience with topics that can be moved and hidden.
    await ctx.app.inject({
      method: 'POST',
      url: '/api/profile/experiences',
      payload: {
        company: 'Beta Labs',
        role: 'Desenvolvedora',
        startDate: 'Jan 2019',
        endDate: 'Dez 2021',
        sortOrder: 1,
        bullets: [{ content: 'Primeiro tópico.' }, { content: 'Segundo tópico.' }]
      }
    });
    id = await createApplication(ctx.app);
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const chat = (action: string, payload: object, application = id) =>
    ctx.app.inject({
      method: 'POST',
      url: `/api/applications/${application}/chat/${action}`,
      payload
    });
  const plan = async () => (await ctx.applications.getById(id)).tailoringPlan as TailoringPlan;
  const thread = () => threadOf(ctx.app, id);
  const bullets = async () =>
    (await plan()).experiences.find(({ company }) => company === 'Beta Labs')!.bullets;

  /** The status and the message of a refused request, checking that it stored nothing. */
  async function refusalOf(request: () => ReturnType<typeof chat>) {
    const before = { plan: await plan(), thread: await thread() };
    const res = await request();
    expect({ plan: await plan(), thread: await thread() }).toEqual(before);
    return [res.statusCode, res.json().error];
  }

  it('needs a draft first', async () => {
    const expected = [400, 'Ainda não há um rascunho para editar.'];
    expect(
      await refusalOf(() => chat('manual-edit', { itemId: 'summary', text: 'Novo.' }))
    ).toEqual(expected);
    expect(
      await refusalOf(() =>
        chat('manual-items', { visibility: [{ itemId: 'summary', included: false }] })
      )
    ).toEqual(expected);
  });

  it('refuses an item that is not in the résumé', async () => {
    await propose(ctx.applications, id);
    expect(await refusalOf(() => chat('manual-edit', { itemId: 'gone', text: 'Novo.' }))).toEqual([
      404,
      'Item não encontrado no currículo.'
    ]);
  });

  it('stores no version when the text stays the same', async () => {
    await propose(ctx.applications, id);
    const { summary } = await plan();
    const { checkpoints } = await thread();
    const res = await chat('manual-edit', { itemId: 'summary', text: ` ${summary.finalText} ` });
    expect(res.json<ChatMutationResult>()).toMatchObject({ messages: [], checkpoints });
    expect((await thread()).messages).toEqual([]);
  });

  it('moves a topic and says where the order changed', async () => {
    await propose(ctx.applications, id);
    const [first, second] = await bullets();
    const moved = (
      await chat('manual-items', { move: { itemId: second!.id, direction: 'up' } })
    ).json<ChatMutationResult>();
    expect((await bullets()).map((bullet) => bullet.id)).toEqual([second!.id, first!.id]);
    expect(moved.messages[0]!.text).toBe(
      'Você mudou a ordem dos tópicos em Desenvolvedora · Beta Labs.'
    );
    expect(moved.checkpoints.at(-1)).toMatchObject({
      origin: 'manual',
      label: 'Ordem manual: Desenvolvedora · Beta Labs'
    });
  });

  it('hides several items as one version', async () => {
    await propose(ctx.applications, id);
    const hidden = (
      await chat('manual-items', {
        visibility: (await bullets()).map((bullet) => ({ itemId: bullet.id, included: false }))
      })
    ).json<ChatMutationResult>();
    expect((await bullets()).map(({ included }) => included)).toEqual([false, false]);
    expect(hidden.checkpoints.at(-1)).toMatchObject({
      label: 'Seleção manual: 2 itens',
      changeCount: 2
    });
  });

  describe('Undoing', () => {
    /** One message that changes the summary and a topic. */
    async function editTwoItems() {
      const original = (await propose(ctx.applications, id)).tailoringPlan!;
      vi.mocked(ctx.ai.chatEdit).mockImplementationOnce(async ({ plan: current }) => {
        const next = structuredClone(current);
        next.summary.finalText = 'Resumo da IA.';
        next.experiences[0]!.bullets[0]!.finalText = 'Tópico da IA.';
        return {
          action: 'edit',
          reply: 'Pronto.',
          plan: next,
          rejections: [],
          answers: [],
          focus: {}
        };
      });
      const events = await runTurn(ctx.app, `/api/applications/${id}/chat`, {
        text: 'melhore',
        intent: 'edit'
      });
      return { messageId: messagesOf(events).at(-1)!.id, original };
    }

    it('undoes each change once', async () => {
      const { messageId, original } = await editTwoItems();
      expect((await chat('undo', { messageId, changeIndexes: [0] })).statusCode).toBe(200);
      expect((await plan()).summary.finalText).toBe(original.summary.finalText);
      expect(await refusalOf(() => chat('undo', { messageId, changeIndexes: [0] }))).toEqual([
        409,
        'Essas alterações já foram desfeitas.'
      ]);
      // The other change of the same message can still go.
      expect((await plan()).experiences[0]!.bullets[0]!.finalText).toBe('Tópico da IA.');
      expect((await chat('undo', { messageId })).statusCode).toBe(200);
      expect((await plan()).experiences[0]!.bullets[0]!.finalText).toBe(
        original.experiences[0]!.bullets[0]!.finalText
      );
    });

    it('refuses when the version it goes back to is gone', async () => {
      const { messageId } = await editTwoItems();
      await ctx.db.applicationCheckpoint.deleteMany({
        where: { applicationId: id, origin: 'initial' }
      });
      expect(await refusalOf(() => chat('undo', { messageId }))).toEqual([
        404,
        'Versão não encontrada.'
      ]);
    });
  });

  describe('Restoring', () => {
    it('only reaches versions of the same application', async () => {
      await propose(ctx.applications, id);
      const other = await createApplication(ctx.app);
      await propose(ctx.applications, other);
      const [theirs] = (await threadOf(ctx.app, other)).checkpoints;
      const missing = [404, 'Versão não encontrada.'];
      expect(await refusalOf(() => chat('restore', { checkpointId: theirs!.id }))).toEqual(missing);
      expect(await refusalOf(() => chat('restore', { checkpointId: 'gone' }))).toEqual(missing);
      const [mine] = (await thread()).checkpoints;
      const compared = await ctx.app.inject({
        method: 'GET',
        url: `/api/applications/${id}/chat/compare?from=${mine!.id}&to=${theirs!.id}`
      });
      expect(compared.statusCode).toBe(404);
    });

    it('ends the message with one full stop, also for a label that has its own', async () => {
      await propose(ctx.applications, id);
      await chat('manual-edit', { itemId: 'summary', text: 'Resumo meu.' });
      const [initial, manual] = (await thread()).checkpoints;
      const textOf = async (checkpointId: string) =>
        (await chat('restore', { checkpointId })).json<ChatMutationResult>().messages[0]!.text;
      expect(await textOf(initial!.id)).toBe('Versão restaurada: Versão salva antes do chat.');

      await ctx.db.applicationCheckpoint.update({
        where: { id: manual!.id },
        data: { label: 'encurte o resumo!' }
      });
      expect(await textOf(manual!.id)).toBe('Versão restaurada: encurte o resumo!');
    });
  });

  it('stores one first version when several pages open the chat at once', async () => {
    await propose(ctx.applications, id);
    const lock = () => findByIdForUpdate(ctx.db, ctx.userId, id);
    const opened = await collide(ctx.db, lock, [thread, thread, thread]);
    for (const { checkpoints } of opened) {
      expect(checkpoints).toEqual([expect.objectContaining({ origin: 'initial' })]);
    }
    expect((await thread()).checkpoints).toHaveLength(1);
  });

  it('never changes the Master Profile', async () => {
    const profile = async () =>
      (await ctx.app.inject({ method: 'GET', url: '/api/profile' })).json<FullProfile>();
    const before = await profile();
    await propose(ctx.applications, id);
    const [bullet] = await bullets();
    await chat('manual-edit', { itemId: bullet!.id, text: 'Só para esta vaga.' });
    await chat('manual-items', { visibility: [{ itemId: bullet!.id, included: false }] });
    expect(await profile()).toEqual(before);
  });
});
