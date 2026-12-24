// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  NOTHING_TO_IMPROVE_MESSAGE,
  type BulletSuggestions,
  type SettingsResponse
} from '@vitfolio/shared';
import {
  BulletWriter,
  type WritableBullet,
  type WritingContext
} from '../../features/profile/writing/state/bullet-writer.svelte.js';
import { ApiError } from '../../lib/api/http.js';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';

const experience: WritingContext = {
  kind: 'experience',
  role: 'Assistente',
  company: 'Padaria Sol',
  subtitle: '',
  startDate: '2022',
  endDate: '',
  isCurrent: true
};
const answer = (
  suggestions: Array<{ bulletKey?: string; text: string }>,
  questions: string[] = []
): BulletSuggestions => ({
  suggestions: suggestions.map((item) => ({ reason: 'Mais claro.', ...item })),
  questions: questions.map((question) => ({ question, why: '' }))
});

/** An answer that arrives when the test says so. */
function later() {
  let resolve!: (value: BulletSuggestions) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<BulletSuggestions>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe('BulletWriter', () => {
  let bullets: WritableBullet[];
  let context: WritingContext;
  let focusNotes: ReturnType<typeof vi.fn<() => void>>;
  let improve: MockInstance<typeof api.improveBullets>;
  let writer: BulletWriter;

  const texts = () => bullets.map(({ content }) => content);
  const offered = () => writer.suggestions.map(({ text }) => text);
  const sent = (call = 0) => improve.mock.calls[call]![0];

  beforeEach(() => {
    bullets = [{ content: 'Fazia o caixa.' }, { content: '   ' }, { content: 'Atendia clientes.' }];
    context = { ...experience };
    focusNotes = vi.fn<() => void>();
    improve = vi.spyOn(api, 'improveBullets');
    writer = new BulletWriter({
      context: () => context,
      bullets: () => bullets,
      add: (text) => void bullets.push({ content: text }),
      focusNotes
    });
    writer.openPanel();
  });

  afterEach(() => {
    appState.settings = null;
    vi.restoreAllMocks();
  });

  /** Asks and gets two rewrites and a new bullet. */
  async function suggestThree(questions: string[] = []) {
    improve.mockResolvedValueOnce(
      answer(
        [
          { bulletKey: 'b1', text: 'Fechou o caixa todos os dias.' },
          { bulletKey: 'b2', text: 'Atendeu clientes no balcão.' },
          { text: 'Organizou o estoque.' }
        ],
        questions
      )
    );
    await writer.ask();
  }

  it('sends the draft as it is, without its blank rows', async () => {
    writer.notes = '  organizei o estoque ';
    await suggestThree();
    expect(sent()).toEqual({
      record: {
        ...experience,
        bullets: [
          { key: 'b1', content: 'Fazia o caixa.' },
          { key: 'b2', content: 'Atendia clientes.' }
        ]
      },
      notes: 'organizei o estoque',
      answers: []
    });
    expect(writer.suggestions.map(({ original }) => original)).toEqual([
      'Fazia o caixa.',
      'Atendia clientes.',
      ''
    ]);
    expect(texts()).toEqual(['Fazia o caixa.', '   ', 'Atendia clientes.']);
  });

  it('asks for a few words instead of calling the AI with nothing', async () => {
    bullets = [{ content: '' }];
    await writer.ask();
    expect(improve).not.toHaveBeenCalled();
    expect(writer.notesError).toBe(NOTHING_TO_IMPROVE_MESSAGE);
    expect(focusNotes).toHaveBeenCalledOnce();

    writer.notes = 'fiz pães';
    improve.mockResolvedValueOnce(answer([{ text: 'Produziu pães.' }]));
    await writer.ask();
    expect([writer.notesError, offered()]).toEqual(['', ['Produziu pães.']]);
  });

  it('accepts, with the edits of the person, or discards one by one', async () => {
    await suggestThree();
    const [cashier, customers, stock] = writer.suggestions;
    cashier!.text = 'Fechou o caixa da loja.  ';
    expect(writer.accept(cashier!)).toBe(true);
    writer.discard(customers!);
    expect(writer.accept(stock!)).toBe(true);
    expect(texts()).toEqual([
      'Fechou o caixa da loja.',
      '   ',
      'Atendia clientes.',
      'Organizou o estoque.'
    ]);
    expect([writer.suggestions, writer.used]).toEqual([[], 2]);
  });

  it('accepts all, but keeps the ones without text', async () => {
    await suggestThree();
    writer.suggestions[1]!.text = ' ';
    writer.acceptAll();
    expect(texts()).toEqual([
      'Fechou o caixa todos os dias.',
      '   ',
      'Atendia clientes.',
      'Organizou o estoque.'
    ]);
    expect(writer.suggestions).toHaveLength(1);
    expect(writer.suggestions[0]!.error).not.toBe('');
    expect(writer.used).toBe(2);
  });

  it('sends the answers in the next round and keeps them', async () => {
    await suggestThree(['Quem era atendido?', 'Com que frequência?']);
    writer.questions[0]!.answer = ' moradores do bairro ';
    improve.mockResolvedValueOnce(
      answer([{ text: 'Atendeu moradores do bairro.' }], ['quem era atendido?', 'O que mudou?'])
    );
    await writer.ask();
    expect(sent(1).answers).toEqual([
      { question: 'Quem era atendido?', answer: 'moradores do bairro' }
    ]);
    expect(offered()).toEqual(['Atendeu moradores do bairro.']);
    expect(writer.questions.map(({ question }) => question)).toEqual([
      'Quem era atendido?',
      'O que mudou?'
    ]);
  });

  it('does not throw away a suggestion the person was working on', async () => {
    await suggestThree();
    writer.suggestions[0]!.text = 'Fechou o caixa, com cuidado.';
    await suggestThree();
    expect(offered()).toEqual([
      'Fechou o caixa, com cuidado.',
      'Atendeu clientes no balcão.',
      'Organizou o estoque.'
    ]);
  });

  it('ignores a key it did not send', async () => {
    improve.mockResolvedValueOnce(answer([{ bulletKey: 'b9', text: 'De ninguém.' }]));
    await writer.ask();
    expect([offered(), writer.answered]).toEqual([[], true]);
  });

  it('ignores an answer that arrives after the panel closed, or after "Parar"', async () => {
    for (const leave of [() => writer.close(), () => writer.cancel()]) {
      const { promise, resolve } = later();
      improve.mockReturnValueOnce(promise);
      writer.openPanel();
      const asking = writer.ask();
      expect(writer.loading).toBe(true);
      leave();
      expect(improve.mock.lastCall![1]!.aborted).toBe(true);
      resolve(answer([{ text: 'Tarde demais.' }]));
      await asking;
      expect([writer.loading, writer.error, offered()]).toEqual([false, null, []]);
    }
  });

  it('does not let a cancelled request end the one that followed it', async () => {
    const first = later();
    const second = later();
    improve.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const asking = writer.ask();
    writer.cancel();
    const askingAgain = writer.ask();
    first.reject(new DOMException('Aborted', 'AbortError'));
    await asking;
    expect([writer.loading, writer.error]).toEqual([true, null]);
    second.resolve(answer([{ text: 'Organizou o estoque.' }]));
    await askingAgain;
    expect([writer.loading, offered()]).toEqual([false, ['Organizou o estoque.']]);
  });

  it('does not show suggestions for a record that changed meanwhile', async () => {
    const { promise, resolve } = later();
    improve.mockReturnValueOnce(promise);
    const asking = writer.ask();
    context = { ...experience, role: 'Gerente' };
    resolve(answer([{ bulletKey: 'b1', text: 'Fechou o caixa.' }]));
    await asking;
    expect(offered()).toEqual([]);
    expect(writer.error).toMatchObject({ retryable: true });
  });

  it('does not show suggestions when a row is removed or edited while the AI writes', async () => {
    const [first] = bullets;
    for (const change of [
      () => void (first!.content = 'Fechava o caixa.'),
      () => void bullets.splice(0, 1),
      () => void bullets.push({ content: 'Abria a loja.' })
    ]) {
      const { promise, resolve } = later();
      improve.mockReturnValueOnce(promise);
      const asking = writer.ask();
      change();
      const before = texts();
      resolve(answer([{ bulletKey: 'b1', text: 'Texto para a linha antiga.' }]));
      await asking;
      expect([offered(), writer.loading]).toEqual([[], false]);
      expect(writer.error).toMatchObject({ retryable: true });
      expect(texts()).toEqual(before);
    }
  });

  it('is not disturbed by blank rows that come and go meanwhile', async () => {
    const { promise, resolve } = later();
    improve.mockReturnValueOnce(promise);
    const asking = writer.ask();
    bullets.splice(1, 1);
    resolve(answer([{ bulletKey: 'b2', text: 'Atendeu clientes no balcão.' }]));
    await asking;
    writer.acceptAll();
    expect(texts()).toEqual(['Fazia o caixa.', 'Atendeu clientes no balcão.']);
  });

  it('knows when it holds text that exists nowhere else', async () => {
    expect(writer.hasTypedText).toBe(false);
    await suggestThree(['Quem era atendido?']);
    expect(writer.hasTypedText).toBe(false);
    writer.questions[0]!.answer = 'moradores';
    expect(writer.hasTypedText).toBe(true);
    writer.questions[0]!.answer = ' ';
    writer.suggestions[0]!.text = 'Fechou o caixa da loja.';
    expect(writer.hasTypedText).toBe(true);
    // Once in the draft, the editor itself knows about it.
    writer.accept(writer.suggestions[0]!);
    expect(writer.hasTypedText).toBe(false);
    writer.notes = 'abria a loja';
    expect(writer.hasTypedText).toBe(true);
  });

  it('keeps everything the person typed after an error', async () => {
    await suggestThree(['Quem era atendido?']);
    writer.notes = 'fechava o caixa';
    writer.questions[0]!.answer = 'moradores';
    improve.mockRejectedValueOnce(new ApiError('O serviço caiu.', 502));
    await writer.ask();
    expect(writer.error).toEqual({ message: 'O serviço caiu.', retryable: true });
    expect([writer.notes, writer.questions[0]!.answer]).toEqual(['fechava o caixa', 'moradores']);
    expect(offered()).toHaveLength(3);

    improve.mockRejectedValueOnce(new ApiError('Limite do mês.', 402, 'BUDGET_EXCEEDED'));
    await writer.ask();
    expect(writer.error).toEqual({ message: 'Limite do mês.', retryable: false });
    improve.mockRejectedValueOnce(new TypeError('x is undefined'));
    await writer.ask();
    expect(writer.error).toMatchObject({ retryable: true });
    expect(writer.error!.message).not.toContain('undefined');
  });

  it('keeps the text while the editor is open, and drops what no longer applies', async () => {
    writer.notes = 'organizei o estoque';
    await suggestThree();
    writer.close();
    bullets[0]!.content = 'Fechava o caixa e abria a loja.';
    writer.openPanel();
    expect(writer.notes).toBe('organizei o estoque');
    expect(offered()).toEqual(['Atendeu clientes no balcão.', 'Organizou o estoque.']);
  });

  it('explains why it cannot run without a key, and does not open', async () => {
    writer.close();
    appState.settings = {
      defaultModel: 'deepseek-flash',
      providers: { deepseek: false, openai: false }
    } as SettingsResponse;
    writer.openPanel();
    await writer.ask();
    expect(writer.open).toBe(false);
    expect(writer.blockedReason).toContain('DeepSeek');
    expect(improve).not.toHaveBeenCalled();
  });
});
