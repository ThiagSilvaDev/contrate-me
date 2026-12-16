import { describe, expect, it } from 'vitest';
import { undoneChanges } from '@contrate-me/shared';
import type {
  ApplicationDetail,
  ChatMessage,
  FullProfile,
  TailoringPlan
} from '@contrate-me/shared';
import {
  changedItemIdsOf,
  chatActions,
  chatPhase,
  documentsStale,
  isJobUrl,
  isLongText,
  latestChangesCard,
  latestDocumentsMessageId,
  openQuestionsMessageId,
  pipelineStep,
  replyTexts,
  suggestionApplied,
  upsertMessage
} from '../features/chat/chat-model.js';
import { buildPreviewMarks } from '../features/chat/preview-marks.js';
import { previewSelector } from '../features/chat/preview-reveal.js';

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
    // Everything differs from the profile in the first draft, so nothing is tinted.
    expect(changedItemIdsOf({ ...changes('c0', ['headline']), draft: true }).size).toBe(0);
  });

  it('points every kind of change at its place in the preview', () => {
    expect(previewSelector('b-1')).toContain('[data-preview-item="b-1"]');
    expect(previewSelector('exp-1')).toContain('[data-preview-record="exp-1"]');
    expect(previewSelector('educations')).toContain('[data-preview-section="educations"]');
    expect(previewSelector('summary')).not.toContain('data-preview-section');
    expect(previewSelector('sectionOrder')).toBe('[data-preview-section]');
  });

  it('follows the conversation phase to pick the actions', () => {
    expect(chatPhase(null)).toBe('new');
    const ids = (app: ApplicationDetail | null, open = false) =>
      chatActions(app, open).map(({ id }) => id);
    expect(ids(null)).toEqual([]);
    const base = { tailoringPlan: null, fitAssessment: null, evidenceQuestions: null };
    expect(ids(base as unknown as ApplicationDetail)).toEqual(['continue']);
    const questions = {
      ...base,
      fitAssessment: { matchScore: 50, requirements: [], strategySummary: '', assessedAt: '' },
      evidenceQuestions: { questions: [], generatedAt: '' }
    } as unknown as ApplicationDetail;
    expect(chatPhase(questions)).toBe('questions');
    expect(ids(questions, true)).toEqual(['question']);
    expect(ids(questions)).toEqual(['write_draft', 'question']);
    const drafted = { ...questions, tailoringPlan: plan } as ApplicationDetail;
    expect(chatPhase(drafted)).toBe('drafted');
    expect(ids(drafted)).toEqual(['generate', 'one_page', 'edit', 'question']);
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

  it('keeps the answers form on the newest questions until they are answered or skipped', () => {
    const card = (...texts: string[]): ChatMessage['cards'][number] => ({
      kind: 'questions',
      questions: texts.map((question, i) => ({ id: `question-${i + 1}`, question, why: '' }))
    });
    const app = (answers: Record<string, string>, drafted = false) =>
      ({
        tailoringPlan: drafted ? plan : null,
        fitAssessment: {},
        evidenceQuestions: {
          questions: Object.entries(answers).map(([question, answer], i) => ({
            id: `question-${i + 1}`,
            question,
            answer
          }))
        }
      }) as unknown as ApplicationDetail;
    const asked = message('q1', { cards: [card('A?', 'B?')] });
    const chat = [asked, message('reply')];

    expect(openQuestionsMessageId(chat, app({ 'A?': '', 'B?': '' }))).toBe('q1');
    expect(openQuestionsMessageId(chat, app({ 'A?': 'Sim', 'B?': '' }))).toBe('q1');
    expect(openQuestionsMessageId(chat, app({ 'A?': 'Sim', 'B?': 'Sim' }))).toBeNull();

    // Skipped questions close with the draft; a later round opens until answered.
    const draft = message('d', { cards: [{ ...changes('c1', ['b-1']), draft: true }] });
    const later = [...chat, draft, message('q2', { cards: [card('C?', 'D?')] })];
    expect(openQuestionsMessageId([...chat, draft], app({ 'A?': '', 'B?': '' }, true))).toBeNull();
    expect(openQuestionsMessageId(later, app({ 'C?': '', 'D?': '' }, true))).toBe('q2');
    expect(openQuestionsMessageId(later, app({ 'C?': 'Sim', 'D?': '' }, true))).toBeNull();
    // The stored questions were replaced: the same ids now belong to others.
    expect(openQuestionsMessageId(later, app({ 'E?': '', 'F?': '' }, true))).toBeNull();
  });

  it('knows when an offered edit was already sent', () => {
    const chat = [message('a'), message('u', { role: 'user', text: 'Encurte o resumo.' })];
    expect(suggestionApplied(chat, 'a', 'Encurte o resumo.')).toBe(true);
    expect(suggestionApplied(chat, 'u', 'Encurte o resumo.')).toBe(false);
    const failed = [...chat, message('e', { status: 'error' })];
    expect(suggestionApplied(failed, 'a', 'Encurte o resumo.')).toBe(false);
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

describe('changes undone one by one', () => {
  const undo = (messageId: string, changeIndexes: number[]) => ({
    kind: 'undo' as const,
    messageId,
    changeIndexes,
    kept: []
  });
  const thread = [
    message('m1', { cards: [changes('cp-1', ['b-1', 'b-2', 'b-3'])] }),
    message('m2', { role: 'note', cards: [undo('m1', [0])] }),
    message('m3', { role: 'note', cards: [undo('m1', [2])] })
  ];

  it('adds up the undos of each card', () => {
    expect([...undoneChanges(thread).get('m1')!]).toEqual([0, 2]);
  });

  it('starts again when a version is restored', () => {
    const restored = message('m4', {
      role: 'note',
      cards: [{ kind: 'restore', restoredCheckpointId: 'cp-1', label: 'Primeiro rascunho' }]
    });
    expect(undoneChanges([...thread, restored]).size).toBe(0);
  });

  it('stops tinting what was undone', () => {
    expect([...changedItemIdsOf(latestChangesCard(thread))]).toEqual(['b-2']);
  });
});

describe('progress steps', () => {
  it('places the stages on the way to the draft', () => {
    expect(pipelineStep('reading', 'new')).toBe(0);
    expect(pipelineStep('assessing', 'pipeline')).toBe(1);
    expect(pipelineStep('drafting', 'questions')).toBe(3);
  });

  it('has no steps for a single question or once there is a draft', () => {
    expect(pipelineStep('thinking', 'questions')).toBeNull();
    expect(pipelineStep('assessing', 'drafted')).toBeNull();
  });
});
