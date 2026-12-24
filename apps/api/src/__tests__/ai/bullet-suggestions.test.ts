import { describe, expect, it, vi } from 'vitest';
import {
  ImproveBulletsInputSchema,
  MAX_BULLET_CONTENT_LENGTH,
  MAX_NEW_BULLET_SUGGESTIONS,
  type ImproveBulletsInput
} from '@vitfolio/shared';
import { checkBulletSuggestions, improveBulletsPrompt } from '../../services/ai/index.js';
import { expandKnownTerms } from '../../services/ai/evidence-guard.js';
import { KNOWN_TOOLS } from '../../services/ai/known-tools.js';
import { completion, FLASH, mockService, profileWithProject } from './ai-fixtures.js';

/** What the person says. The profile also lists Docker and PostgreSQL, absent from here. */
const input: ImproveBulletsInput = ImproveBulletsInputSchema.parse({
  record: {
    kind: 'experience',
    role: 'Assistente',
    company: 'Fintech X',
    startDate: 'Jan 2022',
    isCurrent: true,
    bullets: [
      { key: 'b1', content: 'Fui responsável por relatórios em planilhas.' },
      { key: 'b2', content: 'Atendeu clientes por telefone.' }
    ]
  },
  notes: 'reduzi o fechamento de 6 para 2 dias com node e js',
  answers: [{ question: 'Você usou Docker com 50 pessoas?', answer: 'eram 12 pessoas' }]
});
const KNOWN = ['docker', 'node.js', 'nodejs', 'javascript', 'js', 'postgresql', 'postgres'];

const check = (text: string, key = '') =>
  checkBulletSuggestions({ suggestions: [{ key, text, reason: '' }], questions: [] }, input, KNOWN);
const accepted = (text: string) => check(text).suggestions.length === 1;
const problems = (text: string) => check(text, 'b1').rejections;

describe('the guard of bullet suggestions', () => {
  it('accepts facts from the record, the notes and the answers', () => {
    for (const text of [
      'Elaborou relatórios em planilhas para a equipe.',
      'Reduziu o fechamento de 6 para 2 dias.',
      'Apoiou 12 pessoas na Fintech X desde 2022.',
      // Another spelling of what the person wrote.
      'Automatizou o fechamento com JavaScript.'
    ]) {
      expect(accepted(text), text).toBe(true);
    }
  });

  it('refuses a number nobody stated', () => {
    expect(problems('Reduziu o fechamento em 67%.')).toEqual([
      { id: 'b1', reason: 'number', values: ['67%'] }
    ]);
    // It is in the question, which is the model's own text.
    expect(accepted('Apoiou 50 pessoas.')).toBe(false);
  });

  it('refuses a skill of the profile that this record does not mention', () => {
    expect(problems('Publicou relatórios com Docker e Postgres.')).toEqual([
      { id: 'b1', reason: 'term', values: ['docker', 'postgres'] }
    ]);
  });

  it('refuses blanks in the place of a figure, but not the same text in the source', () => {
    for (const text of [
      'Reduziu o fechamento em X%.',
      'Reduziu o fechamento em xx %.',
      'Reduziu o fechamento em [número] dias.',
      'Atendeu N clientes por telefone.',
      'Atendeu XX clientes por telefone.',
      'Atendeu ___ clientes por telefone.'
    ]) {
      expect(problems(text), text).toEqual([expect.objectContaining({ reason: 'number' })]);
    }
    expect(accepted('Elaborou relatórios para a Fintech X.')).toBe(true);
  });

  it('refuses a text that does not fit in a bullet', () => {
    expect(problems('a'.repeat(MAX_BULLET_CONTENT_LENGTH + 1))).toEqual([
      { id: 'b1', reason: 'length', limit: MAX_BULLET_CONTENT_LENGTH }
    ]);
  });

  it('ignores unknown keys, a second text for a bullet and texts that change nothing', () => {
    const { suggestions, rejections } = checkBulletSuggestions(
      {
        suggestions: [
          { key: 'b9', text: 'Texto para ninguém.', reason: '' },
          { key: 'b1', text: 'Elaborou relatórios em planilhas.', reason: 'Ação.' },
          { key: 'b1', text: 'Fez relatórios em planilhas.', reason: '' },
          { key: 'b2', text: 'Atendeu  clientes por telefone. ', reason: '' },
          { key: '', text: 'Atendeu clientes por telefone.', reason: '' },
          { key: '', text: '', reason: 'Vazio.' }
        ],
        questions: []
      },
      input,
      KNOWN
    );
    expect(suggestions).toEqual([
      { bulletKey: 'b1', text: 'Elaborou relatórios em planilhas.', reason: 'Ação.' }
    ]);
    expect(rejections).toEqual([]);
  });
});

/** Whether a new bullet passes for a record with these notes. */
function supports(
  notes: string,
  text: string,
  { record = {}, known = [] }: { record?: object; known?: string[] } = {}
): boolean {
  const facts = ImproveBulletsInputSchema.parse({
    record: { kind: 'experience', ...record },
    notes
  });
  const raw = { suggestions: [{ key: '', text, reason: '' }], questions: [] };
  return checkBulletSuggestions(raw, facts, known).suggestions.length === 1;
}

describe('the reason of a suggestion', () => {
  const reasonFor = (reason: string) =>
    checkBulletSuggestions(
      {
        suggestions: [{ key: 'b2', text: 'Orientou clientes por telefone.', reason }],
        questions: []
      },
      input,
      KNOWN
    ).suggestions[0]!.reason;

  it('is left blank when it states what the person did not', () => {
    expect(reasonFor('Destaca o contato com clientes.')).toBe('Destaca o contato com clientes.');
    for (const reason of [
      'Mostra que você reduziu 40% do tempo.',
      'Destaca o seu trabalho com Docker.',
      'Mostra que você dobrou o atendimento.',
      'Deixa claro que foram X clientes.'
    ]) {
      expect(reasonFor(reason), reason).toBe('');
    }
  });
});

describe('quantities', () => {
  it.each([
    // The number is there, but not its size.
    ['atendi 10 clientes', 'Atendeu 10 mil clientes.'],
    ['atendi 10 clientes', 'Atendeu 10k clientes.'],
    ['atendi 10 mil clientes', 'Atendeu 10 clientes.'],
    ['fiz em 2 dias', 'Gerou R$ 2 milhões em vendas.'],
    ['fiz em 2 dias', 'Gerou US$ 2M em vendas.'],
    ['served 3 users', 'Served 3 million users.'],
    ['fiz em 3 dias', 'Deixou o processo 3x mais rápido.'],
    ['usei o S3', 'Treinou 3 pessoas.'],
    // Told in words.
    ['cuidava das vendas', 'Dobrou as vendas.'],
    ['cuidava das vendas em 2 lojas', 'Triplicou as vendas.'],
    ['reduzi o prazo', 'Reduziu o prazo pela metade.'],
    ['reduzi o prazo', 'Reduziu o prazo em cinquenta por cento.'],
    ['treinei pessoas', 'Treinou vinte pessoas.'],
    ['treinei pessoas', 'Treinou centenas de pessoas.'],
    ['handled sales', 'Doubled sales.'],
    ['trained people', 'Trained twenty-five people.'],
    ['cut costs', 'Cut costs in half.']
  ])('from %j does not take %j', (notes, text) => {
    expect(supports(notes, text)).toBe(false);
  });

  it.each([
    ['treinei vinte e cinco pessoas', 'Treinou 25 pessoas.'],
    ['treinei 25 pessoas', 'Treinou vinte e cinco pessoas.'],
    ['trained 21 people', 'Trained twenty-one people.'],
    ['atendi dois mil e quinhentos clientes', 'Atendeu 2.500 clientes.'],
    ['atendi mil clientes', 'Atendeu 1000 clientes.'],
    ['vendi 1 milhão e meio', 'Vendeu R$ 1,5 milhão.'],
    ['vendi um milhão', 'Vendeu 1 milhão.'],
    ['reduzi cinquenta por cento', 'Reduziu os custos em 50%.'],
    ['reduzi 50%', 'Reduziu os custos pela metade.'],
    ['a venda foi 2x maior', 'Dobrou as vendas.'],
    ['ia 3x por semana', 'Visitou clientes 3 vezes por semana.'],
    ['cuidava de 05 lojas', 'Cuidou de 5 lojas.'],
    // An article is not a number.
    ['cuidava da equipe', 'Coordenou uma equipe e um projeto.']
  ])('from %j takes %j', (notes, text) => {
    expect(supports(notes, text)).toBe(true);
  });

  it('takes the period of the record as dates only', () => {
    const record = { startDate: '12/2021', endDate: 'Dez 2023' };
    const fits = (text: string) => supports('coordenei a loja', text, { record });
    for (const text of [
      'Coordenou a loja desde 12/2021.',
      'Coordenou a loja em 2021.',
      'Coordenou a loja de 2021 a 2023.',
      'Coordenou a loja até dez/2023.',
      'Coordenou a loja entre 2021 e 2023 com a equipe.'
    ]) {
      expect(fits(text), text).toBe(true);
    }
    for (const text of [
      'Coordenou 12 pessoas.',
      'Coordenou dez pessoas.',
      'Atendeu 2021 clientes.',
      'Atendeu mais de 2021 clientes.',
      'Coordenou a loja em 2019.'
    ]) {
      expect(fits(text), text).toBe(false);
    }
  });

  it('takes no amount from a period, however it is written', () => {
    for (const [startDate, text] of [
      ['2021', 'Atendeu 2021 clientes.'],
      ['12 2021', 'Coordenou 12 pessoas.'],
      ['10 de março de 2021', 'Coordenou dez pessoas.']
    ]) {
      expect(supports('coordenei a loja', text!, { record: { startDate } }), text).toBe(false);
    }
  });
});

describe('letters and marks in the place of a figure', () => {
  const record = { company: 'Fintech X' };

  it.each(['xx', 'NN', 'Xx', 'XXXXX', 'X', 'x', 'N', '??', '[número]', '<número>', '___'])(
    'does not take "Atendeu %s clientes", even at Fintech X',
    (blank) => {
      expect(supports('atendia clientes', `Atendeu ${blank} clientes.`, { record })).toBe(false);
    }
  );

  it.each([
    ['atendia clientes', 'Atendeu clientes da Fintech X.'],
    ['operava o raio-x', 'Operou o aparelho de raio X.'],
    ['modelei relações N:N', 'Modelou relações N:N.'],
    ['criei a List<T> do projeto', 'Criou a coleção List<T> do projeto.'],
    ['usei Array<string>', 'Tipou listas como Array<string>.'],
    ['escrevi o __init__ da classe', 'Escreveu o método __init__ da classe.'],
    ['latência < 2s e disponibilidade > 99%', 'Manteve latência < 2s e disponibilidade > 99%.'],
    ['latência < 2s e disponibilidade > 99%', 'Manteve latência < 2s com disponibilidade > 99%.']
  ])('from %j takes %j', (notes, text) => {
    expect(supports(notes, text, { record })).toBe(true);
  });

  it('takes a name that is only the letter', () => {
    const only = { record: { company: 'X' } };
    expect(supports('atendia clientes', 'Atendeu clientes na X.', only)).toBe(true);
    expect(supports('atendia clientes', 'Atendeu X clientes.', only)).toBe(false);
  });
});

describe('tools the profile does not list', () => {
  it('are refused by name, whatever the profession', () => {
    for (const text of [
      'Publicou o site com Docker.',
      'Montou painéis no Power BI.',
      'Desenhou plantas no AutoCAD.',
      'Lançou notas no SAP.',
      'Automatizou testes com JS.'
    ]) {
      expect(supports('fazia o trabalho da equipe', text), text).toBe(false);
    }
  });

  it.each([
    ['fiz painel no powerbi', 'Montou painéis no Power BI.'],
    ['desenhava no auto cad', 'Desenhou plantas no AutoCAD.'],
    ['atendia pelo zap', 'Atendeu clientes pelo WhatsApp.'],
    ['controle em planilhas do google', 'Controlou pedidos no Google Sheets.'],
    ['fiz a api em nodejs', 'Criou a API em Node.js.']
  ])('are fine when the person said %j', (notes, text) => {
    expect(supports(notes, text, { known: expandKnownTerms(['JavaScript']) })).toBe(true);
  });

  it('do not include ordinary words', () => {
    for (const text of [
      'Prestou um excelente atendimento.',
      'Deu acesso e zoom às imagens.',
      'Melhorou a experiência do usuário.',
      'Fez reuniões com teams internos and gave access to go further.'
    ]) {
      expect(supports('fazia o trabalho da equipe', text), text).toBe(true);
    }
    const names = KNOWN_TOOLS.map((name) => name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThanOrEqual(100);
    expect(names.length).toBeLessThanOrEqual(150);
    for (const word of ['go', 'react', 'word', 'access', 'notion', 'slack', 'swift', 'ml', 'ia']) {
      expect(names).not.toContain(word);
    }
  });
});

describe('improveBullets', () => {
  const improve = ({ service }: ReturnType<typeof mockService>, facts = input) =>
    service.improveBullets({ ...facts, profile: profileWithProject }, FLASH);
  const answer = (
    suggestions: Array<{ key?: string; text: string; reason?: string }>,
    questions: Array<{ question: string; why?: string }> = []
  ) => completion({ suggestions, questions });

  it('sends only the record and what the person told, from stable to volatile', async () => {
    const model = mockService(answer([]));
    await improve(model);
    const [{ messages }] = model.create.mock.calls[0] as [{ messages: { content: string }[] }];
    expect(messages[0]!.content).toBe(improveBulletsPrompt);
    const sent = messages[1]!.content;
    expect(Object.keys(JSON.parse(sent))).toEqual(['record', 'notes', 'answers']);
    for (const text of ['Ana Costa', 'ana@example.com', 'PulseMetrics', 'https://']) {
      expect(sent).not.toContain(text);
    }
  });

  it('asks once for a better answer, naming what was invented', async () => {
    const model = mockService(
      answer([
        { key: 'b1', text: 'Reduziu custos em 40% com Docker.' },
        { key: 'b2', text: 'Orientou clientes por telefone.', reason: 'Ação mais clara.' }
      ]),
      answer([{ key: 'b1', text: 'Elaborou relatórios em planilhas.', reason: 'Vai direto.' }])
    );
    const { suggestions } = await improve(model);
    expect(model.create).toHaveBeenCalledTimes(2);
    const [{ messages }] = model.create.mock.calls[1] as [{ messages: { content: string }[] }];
    const feedback = messages.at(-1)!.content;
    expect(feedback).toContain('b1: numbers missing from the cited sources: "40%"');
    expect(feedback).toContain('docker');
    expect(feedback).not.toContain('b2');
    // The rewrite the retry left out was fine, so it stays.
    expect(suggestions).toEqual([
      { bulletKey: 'b1', text: 'Elaborou relatórios em planilhas.', reason: 'Vai direto.' },
      { bulletKey: 'b2', text: 'Orientou clientes por telefone.', reason: 'Ação mais clara.' }
    ]);
  });

  it('never shows what failed twice, and does not ask a third time', async () => {
    const invented = { key: 'b1', text: 'Reduziu custos em X%.' };
    const model = mockService(
      answer([invented, { text: 'Reduziu o fechamento de 6 para 2 dias.' }]),
      answer([invented])
    );
    const { suggestions } = await improve(model);
    expect(model.create).toHaveBeenCalledTimes(2);
    expect(suggestions).toEqual([{ text: 'Reduziu o fechamento de 6 para 2 dias.', reason: '' }]);
  });

  it('keeps the good new bullets of both answers, without repeating them', async () => {
    const model = mockService(
      answer([
        { text: 'Conferiu os pedidos da equipe.' },
        { text: 'Anotou os pedidos da equipe.' },
        { text: 'Reduziu os erros em 40%.' }
      ]),
      answer([{ text: 'Reduziu os erros.' }, { text: 'anotou os pedidos da equipe' }])
    );
    const { suggestions } = await improve(model);
    expect(suggestions.map(({ text }) => text)).toEqual([
      'Reduziu os erros.',
      'anotou os pedidos da equipe',
      'Conferiu os pedidos da equipe.'
    ]);
  });

  it('polices tools for someone whose profile is still empty', async () => {
    const model = mockService(answer([{ text: 'Publicou o site com Docker.' }]), answer([]));
    const { suggestions } = await model.service.improveBullets(
      {
        ...ImproveBulletsInputSchema.parse({ record: { kind: 'project' }, notes: 'fiz o site' }),
        profile: { ...profileWithProject, experiences: [], projects: [], skillCategories: [] }
      },
      FLASH
    );
    expect(model.create).toHaveBeenCalledTimes(2);
    expect(suggestions).toEqual([]);
  });

  it('accepts a good answer at once and keeps the number of new bullets small', async () => {
    const texts = ['Anotou', 'Conferiu', 'Enviou', 'Guardou', 'Ligou', 'Pagou', 'Somou'].map(
      (verb) => ({ text: `${verb} os pedidos da equipe todos os dias.` })
    );
    const model = mockService(answer(texts));
    const { suggestions } = await improve(model);
    expect(model.create).toHaveBeenCalledTimes(1);
    expect(suggestions).toHaveLength(MAX_NEW_BULLET_SUGGESTIONS);
  });

  it('counts a current job until today', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 4, 10) });
    try {
      const model = mockService(answer([{ text: 'Atende clientes há 4 anos.' }]));
      expect((await improve(model)).suggestions).toHaveLength(1);
      expect(model.create).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps up to three neutral questions that were not answered yet', async () => {
    const model = mockService(
      answer(
        [],
        [
          { question: 'Você usou Docker com 50 pessoas?' },
          { question: 'Você reduziu os custos em 30%?' },
          { question: 'Como você usou PostgreSQL?' },
          { question: 'Quem lia os relatórios?', why: 'Uns 200 leitores impressionam.' },
          { question: 'quem lia os relatórios?' },
          { question: 'Com que frequência você fazia isso?', why: 'Mostra a rotina.' },
          { question: 'O que mudou depois?' },
          { question: 'Que ferramentas você usava?' }
        ]
      )
    );
    expect((await improve(model)).questions).toEqual([
      { question: 'Quem lia os relatórios?', why: '' },
      { question: 'Com que frequência você fazia isso?', why: 'Mostra a rotina.' },
      { question: 'O que mudou depois?', why: '' }
    ]);
  });

  it('works from notes alone', async () => {
    const model = mockService(answer([{ text: 'Organizou a feira da escola com a turma.' }]));
    const facts = ImproveBulletsInputSchema.parse({
      record: { kind: 'project', name: 'Feira' },
      notes: 'organizei a feira da escola com a turma'
    });
    expect((await improve(model, facts)).suggestions).toHaveLength(1);
  });
});
