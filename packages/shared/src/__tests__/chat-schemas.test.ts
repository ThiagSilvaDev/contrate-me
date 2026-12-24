import { describe, expect, it } from 'vitest';
import type { ZodTypeAny } from 'zod';
import {
  ChatApplicationTurnInputSchema,
  ChatManualEditInputSchema,
  ChatManualItemsInputSchema,
  ChatRequestSchema,
  ChatTurnInputSchema,
  ChatUndoInputSchema,
  MAX_CHAT_MESSAGE_LENGTH,
  MAX_CHAT_REFERENCES,
  MAX_EVIDENCE_QUESTIONS
} from '../index.js';

/** Paths and messages of every issue, so a test names exactly what was rejected. */
function issues(schema: ZodTypeAny, input: unknown) {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return result.error!.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
}

const TURN_ID = '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f';

describe('ChatTurnInputSchema', () => {
  it('trims text and defaults references', () => {
    expect(ChatTurnInputSchema.parse({ text: '  Encurte o resumo  ' })).toEqual({
      text: 'Encurte o resumo',
      references: []
    });
  });

  it('accepts a command or a retry without text', () => {
    expect(ChatTurnInputSchema.parse({ command: 'continue' })).toMatchObject({ text: '' });
    expect(ChatTurnInputSchema.parse({ retry: true })).toMatchObject({ text: '', retry: true });
  });

  it('rejects an empty turn, including whitespace-only text', () => {
    for (const input of [{}, { text: '   ' }, { retry: false }]) {
      expect(issues(ChatTurnInputSchema, input)).toEqual([
        { path: '', message: 'Escreva uma mensagem.' }
      ]);
    }
  });

  it('rejects invalid fields at their paths', () => {
    expect(
      issues(ChatTurnInputSchema, {
        text: 'x'.repeat(MAX_CHAT_MESSAGE_LENGTH + 1),
        command: 'publish',
        turnId: 'not-a-uuid',
        references: [{ itemId: '' }],
        answers: [{ questionId: 'q-1', answer: '   ' }]
      }).map(({ path }) => path)
    ).toEqual(['text', 'command', 'answers.0.answer', 'turnId', 'references.0.itemId']);
  });

  it('limits references and evidence answers', () => {
    const references = Array.from({ length: MAX_CHAT_REFERENCES + 1 }, (_, i) => ({
      itemId: `b-${i}`
    }));
    expect(issues(ChatTurnInputSchema, { text: 'x', references })).toMatchObject([
      { path: 'references' }
    ]);
    const answers = Array.from({ length: MAX_EVIDENCE_QUESTIONS + 1 }, (_, i) => ({
      questionId: `q-${i}`,
      answer: 'Sim'
    }));
    expect(issues(ChatTurnInputSchema, { command: 'proceed', answers })).toMatchObject([
      { path: 'answers' }
    ]);
  });
});

describe('ChatTurnInputSchema source', () => {
  it('takes where the job was found, only from the known list', () => {
    const start = (source: unknown) => ChatTurnInputSchema.safeParse({ text: 'Vaga', source });
    expect(start('linkedin').data).toMatchObject({ source: 'linkedin' });
    expect(start(undefined).success).toBe(true);
    expect(start('https://linkedin.com').success).toBe(false);
  });
});

describe('ChatApplicationTurnInputSchema', () => {
  it.each([
    ['an edit', { text: 'Encurte o resumo', intent: 'edit', turnId: TURN_ID }],
    ['a question', { text: 'Por que este bullet?', intent: 'question' }],
    ['a retry', { retry: true }],
    [
      'proceed with answers',
      { command: 'proceed', answers: [{ questionId: 'q-1', answer: 'Sim' }] }
    ],
    ['reanalyze with job text', { command: 'reanalyze', jobText: 'Vaga de dev' }],
    [
      'add_evidence with evidence',
      { command: 'add_evidence', evidence: { requirementId: 'r-1', answer: 'Usei 3 anos.' } }
    ]
  ])('accepts %s', (_name, input) => {
    expect(ChatApplicationTurnInputSchema.safeParse(input).success).toBe(true);
  });

  it.each([
    [
      'text and a command',
      { text: 'Oi', intent: 'edit', command: 'generate' },
      'Envie um texto, uma ação ou uma nova tentativa.'
    ],
    [
      'a command and a retry',
      { command: 'generate', retry: true },
      'Envie um texto, uma ação ou uma nova tentativa.'
    ],
    ['text without intent', { text: 'Oi' }, 'Escolha entre pedir um ajuste e fazer uma pergunta.'],
    [
      'an intent without text',
      { command: 'generate', intent: 'edit' },
      'Escolha entre pedir um ajuste e fazer uma pergunta.'
    ],
    [
      'answers outside proceed',
      { command: 'generate', answers: [{ questionId: 'q-1', answer: 'Sim' }] },
      'As respostas só podem ser enviadas com as perguntas.'
    ],
    [
      'reanalyze without job text',
      { command: 'reanalyze' },
      'Envie o novo texto da vaga para analisar de novo.'
    ],
    [
      'job text outside reanalyze',
      { command: 'generate', jobText: 'Vaga' },
      'Envie o novo texto da vaga para analisar de novo.'
    ],
    [
      'add_evidence without evidence',
      { command: 'add_evidence' },
      'Conte a sua experiência com o requisito.'
    ],
    [
      'evidence outside add_evidence',
      { command: 'generate', evidence: { requirementId: 'r-1', answer: 'Sim' } },
      'Conte a sua experiência com o requisito.'
    ],
    [
      'a source after the application exists',
      { command: 'generate', source: 'gupy' },
      'A origem da vaga é alterada no acompanhamento da candidatura.'
    ]
  ])('rejects %s', (_name, input, message) => {
    expect(issues(ChatApplicationTurnInputSchema, input)).toEqual([{ path: '', message }]);
  });

  it('still rejects an empty turn with the base message', () => {
    expect(issues(ChatApplicationTurnInputSchema, {})).toContainEqual({
      path: '',
      message: 'Escreva uma mensagem.'
    });
  });
});

describe('ChatRequestSchema', () => {
  it('stores either an intent or a command with defaulted answers', () => {
    expect(ChatRequestSchema.parse({ intent: 'question' })).toEqual({ intent: 'question' });
    expect(ChatRequestSchema.parse({ command: 'proceed' })).toEqual({
      command: 'proceed',
      answers: []
    });
  });

  it('rejects an unknown intent or command', () => {
    expect(ChatRequestSchema.safeParse({ intent: 'chat' }).success).toBe(false);
    expect(ChatRequestSchema.safeParse({ command: 'publish' }).success).toBe(false);
  });
});

describe('manual edit, items and undo inputs', () => {
  it('trims manual text and rejects it when empty', () => {
    expect(ChatManualEditInputSchema.parse({ itemId: 'b-1', text: '  Novo  ' }).text).toBe('Novo');
    expect(issues(ChatManualEditInputSchema, { itemId: 'b-1', text: '  ' })).toEqual([
      { path: 'text', message: 'O texto não pode ficar vazio.' }
    ]);
  });

  it('accepts either a visibility list or a move', () => {
    expect(
      ChatManualItemsInputSchema.safeParse({ visibility: [{ itemId: 'b-1', included: false }] })
        .success
    ).toBe(true);
    expect(
      ChatManualItemsInputSchema.safeParse({ move: { itemId: 'b-1', direction: 'up' } }).success
    ).toBe(true);
    expect(ChatManualItemsInputSchema.safeParse({ visibility: [] }).success).toBe(false);
    expect(
      ChatManualItemsInputSchema.safeParse({ move: { itemId: 'b-1', direction: 'left' } }).success
    ).toBe(false);
  });

  it('undoes all changes when no positions are given, and rejects an empty or negative list', () => {
    expect(ChatUndoInputSchema.parse({ messageId: 'm-1' })).toEqual({ messageId: 'm-1' });
    expect(issues(ChatUndoInputSchema, { messageId: 'm-1', changeIndexes: [] })).toMatchObject([
      { path: 'changeIndexes' }
    ]);
    expect(
      issues(ChatUndoInputSchema, { messageId: '', changeIndexes: [-1] }).map(({ path }) => path)
    ).toEqual(['messageId', 'changeIndexes.0']);
  });
});
