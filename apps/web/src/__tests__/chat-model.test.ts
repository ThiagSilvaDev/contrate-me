import { describe, expect, it } from 'vitest';
import type {
  ApplicationDetail,
  ChatMessage,
  FullProfile,
  TailoringPlan
} from '@contrate-me/shared';
import {
  changedItemIdsOf,
  chatPhase,
  composerPlaceholder,
  documentsStale,
  isJobUrl,
  isLongText,
  latestChangesCard,
  latestDocumentsMessageId,
  questionAnswerPrefix,
  replyTexts,
  suggestionChips,
  upsertMessage
} from '../features/chat/chat-model.js';
import { buildPreviewMarks } from '../features/chat/preview-marks.js';

function message(id: string, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    applicationId: 'app-1',
    role: 'assistant',
    text: '',
    status: 'ok',
    cards: [],
    references: [],
    createdAt: '2026-12-15T00:00:00.000Z',
    ...overrides
  };
}

const changes = (checkpointId: string, itemIds: string[]) => ({
  kind: 'changes' as const,
  beforeCheckpointId: null,
  checkpointId,
  draft: false,
  changes: itemIds.map((itemId) => ({
    itemId,
    scope: 'bullet' as const,
    label: itemId,
    before: 'a',
    after: 'b',
    reason: ''
  })),
  rejected: []
});

const text = (value: string, included = true) => ({
  included,
  original: value,
  proposed: value,
  finalText: value,
  decision: 'approved' as const,
  reason: ''
});

const plan: TailoringPlan = {
  matchScore: 80,
  strengths: [],
  gaps: [],
  strategySummary: '',
  summary: text('Resumo.'),
  headline: { ...text('Dev'), included: true },
  experiences: [
    {
      id: 'exp-1',
      company: 'Acme',
      role: 'Dev',
      period: '2020',
      included: true,
      reason: '',
      bullets: [
        { id: 'b-1', ...text('Primeiro.') },
        { id: 'b-2', ...text('Oculto.', false) },
        { id: 'b-3', ...text('Terceiro.') }
      ]
    }
  ],
  projects: [],
  skillCategories: [
    {
      id: 'sk-1',
      name: 'Backend',
      originalSkills: ['Node.js'],
      proposedSkills: ['Node.js'],
      finalSkills: ['Node.js'],
      included: true,
      reason: ''
    }
  ],
  selectedEducationIds: [],
  selectedCertificationIds: [],
  selectedLanguageIds: [],
  refinementHistory: []
};

describe('chat model', () => {
  it('appends new messages and replaces a message streamed again', () => {
    const first = upsertMessage([], message('m1', { text: 'a' }));
    const second = upsertMessage(first, message('m2'));
    expect(upsertMessage(second, message('m1', { text: 'b' })).map(({ text: t }) => t)).toEqual([
      'b',
      ''
    ]);
  });

  it('finds the latest plan change for the preview highlight', () => {
    const messages = [
      message('m1', { cards: [changes('c1', ['b-1'])] }),
      message('m2', { cards: [{ kind: 'error', message: 'x', retryable: true }] }),
      message('m3', { cards: [changes('c2', ['summary', 'b-3'])] })
    ];
    const card = latestChangesCard(messages);
    expect(card?.checkpointId).toBe('c2');
    expect([...changedItemIdsOf(card)]).toEqual(['summary', 'b-3']);
    expect(changedItemIdsOf(latestChangesCard([message('m')])).size).toBe(0);
  });

  it('follows the conversation phase for the placeholder and the suggestions', () => {
    expect(chatPhase(null)).toBe('new');
    expect(composerPlaceholder('new')).toContain('link');
    const base = { tailoringPlan: null, fitAssessment: null, evidenceQuestions: null };
    const questions = {
      ...base,
      fitAssessment: { matchScore: 50, requirements: [], strategySummary: '', assessedAt: '' },
      evidenceQuestions: { questions: [], generatedAt: '' }
    } as unknown as ApplicationDetail;
    expect(chatPhase(questions)).toBe('questions');
    expect(suggestionChips(questions)).toEqual(['Pode seguir.']);
    const drafted = { ...questions, tailoringPlan: plan } as ApplicationDetail;
    expect(chatPhase(drafted)).toBe('drafted');
    expect(suggestionChips(drafted)).toContain('Gere o Word e o PDF.');
  });

  it('flags exported files that no longer match the plan', () => {
    const app = { hasDocx: true, hasPdf: true, docxMatchesPlan: true, pdfMatchesPlan: true };
    expect(documentsStale(app as ApplicationDetail)).toBe(false);
    expect(documentsStale({ ...app, pdfMatchesPlan: false } as ApplicationDetail)).toBe(true);
    expect(documentsStale({ ...app, hasDocx: false, hasPdf: false } as ApplicationDetail)).toBe(
      false
    );
  });

  it('treats only a bare link as a job URL', () => {
    expect(isJobUrl(' https://vagas.example/123 ')).toBe(true);
    expect(isJobUrl('Veja https://vagas.example/123')).toBe(false);
  });
});

describe('chat actions', () => {
  it('offers to generate again only from the newest documents card', () => {
    const documents = {
      kind: 'documents' as const,
      hasDocx: true,
      hasPdf: true,
      pageCount: 1,
      pdfExportError: null
    };
    expect(latestDocumentsMessageId([message('a')])).toBeNull();
    expect(
      latestDocumentsMessageId([
        message('a', { cards: [documents] }),
        message('b', { cards: [documents] }),
        message('c')
      ])
    ).toBe('b');
  });

  it('starts an answer that names the question, shortening long ones', () => {
    expect(questionAnswerPrefix(0, ' Você já usou Kafka? ')).toBe(
      'Sobre a pergunta 1 (“Você já usou Kafka?”): '
    );
    const prefix = questionAnswerPrefix(2, 'x'.repeat(100));
    expect(prefix.startsWith('Sobre a pergunta 3 (“')).toBe(true);
    expect(prefix).toContain('…”): ');
    expect(prefix.length).toBeLessThan(90);
  });
});

describe('preview marks', () => {
  it('maps shown bullets in page order and marks the latest changes', () => {
    const profile = { basics: { headline: 'Dev' } } as FullProfile;
    const marks = buildPreviewMarks(profile, plan, new Set(['b-3']));
    expect(marks.experienceBullets.get('exp-1')?.map(({ itemId }) => itemId)).toEqual([
      'b-1',
      'b-3'
    ]);
    expect(marks.experienceBullets.get('exp-1')?.[1]).toMatchObject({
      changed: true,
      editable: true,
      label: 'Dev · Acme: Terceiro.'
    });
    expect(marks.summary).toMatchObject({ itemId: 'summary', text: 'Resumo.' });
    expect(marks.skillCategories.get('sk-1')).toMatchObject({ editable: false });
  });
});

describe('replyTexts', () => {
  it('joins consecutive AI messages under the last one', () => {
    const replies = replyTexts([
      message('u1', { role: 'user', text: 'Vaga' }),
      message('a1', { text: 'Li a vaga.' }),
      message('a2', { text: 'Algumas perguntas.' }),
      message('u2', { role: 'user', text: 'Pode seguir.' }),
      message('a3', { text: 'Pronto.' }),
      message('a4')
    ]);
    expect([...replies]).toEqual([
      ['a2', 'Li a vaga.\n\nAlgumas perguntas.'],
      ['a4', 'Pronto.']
    ]);
  });

  it('skips replies that only have cards', () => {
    expect(replyTexts([message('a1')]).size).toBe(0);
  });
});

describe('isLongText', () => {
  it('collapses by length or by number of lines', () => {
    expect(isLongText('Deixe o resumo mais direto.')).toBe(false);
    expect(isLongText('a'.repeat(601))).toBe(true);
    expect(isLongText(Array(9).fill('linha').join('\n'))).toBe(true);
  });
});
