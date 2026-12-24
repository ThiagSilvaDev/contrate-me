import { z } from 'zod';
import { MAX_JOB_TEXT_LENGTH } from '../domain/constants.js';
import { AiModelSchema, ReasoningEffortSchema } from './ai-model.js';
import { ApplicationDetailSchema } from './application.js';
import {
  EvidenceSuggestionSchema,
  MAX_EVIDENCE_ANSWER_LENGTH,
  MAX_EVIDENCE_QUESTIONS
} from './evidence.js';
import { FitAssessmentSchema, JobAnalysisSchema, RequirementFocusSchema } from './job-analysis.js';
import { ApplicationSourceSchema } from './tracking.js';

/**
 * The application chat: one conversation per application drives the whole
 * pipeline (job analysis, fit diagnosis, evidence questions, draft, edits and
 * Word & PDF). Each turn that changes the plan stores a checkpoint.
 */

export const MAX_CHAT_MESSAGE_LENGTH = 20_000;
export const MAX_CHAT_REFERENCES = 10;
/** Messages the model sees per turn; older ones stay stored but are left out. */
export const CHAT_HISTORY_WINDOW = 12;

export const ChatRoleSchema = z.enum(['user', 'assistant', 'note']);
export const ChatMessageStatusSchema = z.enum(['ok', 'interrupted', 'error']);

/** A résumé item the user pointed at in the preview ("sobre este bullet: …"). */
export const ChatReferenceSchema = z.object({
  /** Plan item id: a bullet, record or skill category id, or "summary" / "headline". */
  itemId: z.string().min(1).max(200),
  label: z.string().max(300).default(''),
  text: z.string().max(2000).default('')
});

/** Where the facts of a rewrite come from: a Master Profile item or an evidence answer. */
export const ChangeSourceSchema = z.object({ label: z.string(), text: z.string() });

/** One change a turn made to the plan, shown as before → after. */
export const PlanChangeSchema = z.object({
  itemId: z.string(),
  scope: z.enum(['headline', 'summary', 'record', 'bullet', 'skills', 'selection', 'order']),
  label: z.string(),
  before: z.string(),
  after: z.string(),
  /** Names that entered or left a list (skills, certifications…). Older messages lack them. */
  added: z.array(z.string()).optional(),
  removed: z.array(z.string()).optional(),
  /** Ids behind `removed` in a selection, so undoing brings back exactly those. */
  removedIds: z.array(z.string()).optional(),
  reason: z.string().default(''),
  /** Only AI rewrites have sources; older messages lack them. */
  sources: z.array(ChangeSourceSchema).optional()
});

/** A rewrite the evidence guard kept as it was, and why. */
export const RejectedChangeSchema = z.object({
  itemId: z.string(),
  label: z.string(),
  reason: z.string()
});

const JobCardSchema = z.object({
  kind: z.literal('job'),
  analysis: JobAnalysisSchema
});

const FitCardSchema = z.object({
  kind: z.literal('fit'),
  fit: FitAssessmentSchema.omit({ reasoningContent: true })
});

const QuestionsCardSchema = z.object({
  kind: z.literal('questions'),
  questions: z.array(z.object({ id: z.string(), question: z.string(), why: z.string() }))
});

/** The plan changed: the first draft, an edit or a manual fix. */
const ChangesCardSchema = z.object({
  kind: z.literal('changes'),
  /** Checkpoint the plan had before this turn; undoing reads the old items from it. */
  beforeCheckpointId: z.string().nullable(),
  checkpointId: z.string(),
  draft: z.boolean().default(false),
  changes: z.array(PlanChangeSchema),
  rejected: z.array(RejectedChangeSchema).default([])
});

/** The polished answer the user may add to the Master Profile with one click. */
const ProfileSuggestionCardSchema = z.object({
  kind: z.literal('profile_suggestion'),
  questionId: z.string(),
  question: z.string(),
  suggestion: EvidenceSuggestionSchema
});

const DocumentsCardSchema = z.object({
  kind: z.literal('documents'),
  hasDocx: z.boolean(),
  hasPdf: z.boolean(),
  pageCount: z.number().nullable(),
  pdfExportError: z.string().nullable()
});

const RestoreCardSchema = z.object({
  kind: z.literal('restore'),
  restoredCheckpointId: z.string(),
  label: z.string()
});

/**
 * Changes of an earlier message that were undone. Only the latest undo matters to
 * the card it points at, which shows those changes as undone.
 */
const UndoCardSchema = z.object({
  kind: z.literal('undo'),
  /** The message whose changes card was undone. */
  messageId: z.string(),
  /** Positions in that card's `changes`. */
  changeIndexes: z.array(z.number().int().min(0)),
  /** Labels left alone because the item changed again afterwards. */
  kept: z.array(z.string()).default([]),
  /** The version this undo created; older messages lack it. */
  checkpointId: z.string().optional()
});

/** A résumé change asked in the question field: one click runs it as an edit. */
const EditSuggestionCardSchema = z.object({
  kind: z.literal('edit_suggestion'),
  instruction: z.string().min(1),
  references: z.array(ChatReferenceSchema).default([])
});

const ErrorCardSchema = z.object({
  kind: z.literal('error'),
  message: z.string(),
  retryable: z.boolean().default(true),
  code: z.string().optional()
});

export const ChatCardSchema = z.discriminatedUnion('kind', [
  JobCardSchema,
  FitCardSchema,
  QuestionsCardSchema,
  ChangesCardSchema,
  ProfileSuggestionCardSchema,
  DocumentsCardSchema,
  RestoreCardSchema,
  UndoCardSchema,
  EditSuggestionCardSchema,
  ErrorCardSchema
]);

export const ChatMessageSchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  role: ChatRoleSchema,
  text: z.string(),
  status: ChatMessageStatusSchema.default('ok'),
  cards: z.array(ChatCardSchema).default([]),
  references: z.array(ChatReferenceSchema).default([]),
  createdAt: z.string()
});

export const CheckpointOriginSchema = z.enum(['initial', 'ai', 'manual', 'restore', 'undo']);

/** A stored copy of the plan; the plan itself is only read on restore. */
export const ChatCheckpointSchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  messageId: z.string().nullable(),
  origin: CheckpointOriginSchema,
  label: z.string(),
  changeCount: z.number().int().min(0),
  createdAt: z.string()
});

export const ChatThreadSchema = z.object({
  messages: z.array(ChatMessageSchema),
  checkpoints: z.array(ChatCheckpointSchema),
  /** The turn still running on the server, to follow it again after a reload. */
  activeTurnId: z.string().optional()
});

/**
 * Button actions: `continue` runs the next pipeline stages (after an
 * application was created through the API, or to retry a failed stage), `proceed` stores the
 * evidence answers sent with it and writes the draft, `generate` exports Word &
 * PDF, `reassess` redoes the fit diagnosis, `ask_questions` looks for new
 * evidence questions, `reanalyze` replaces the job text, then redoes the job
 * analysis and the fit diagnosis (the résumé itself stays as it is), and
 * `add_evidence` stores what the user says about a requirement as an answer.
 */
export const ChatCommandSchema = z.enum([
  'continue',
  'proceed',
  'generate',
  'reassess',
  'ask_questions',
  'reanalyze',
  'add_evidence'
]);

/** What typed text is for: changing the résumé, or asking without changing it. */
export const ChatIntentSchema = z.enum(['edit', 'question']);

export const ChatAnswerSchema = z.object({
  questionId: z.string().min(1).max(200),
  answer: z
    .string()
    .trim()
    .min(1, 'A resposta está vazia.')
    .max(MAX_EVIDENCE_ANSWER_LENGTH, 'A resposta está longa demais.')
});

/** Experience the diagnosis missed, told by the user about one requirement. */
export const ChatEvidenceSchema = z.object({
  requirementId: z.string().min(1).max(200),
  answer: ChatAnswerSchema.shape.answer
});

/** The corrected job text of `reanalyze`. */
const JobTextSchema = z
  .string()
  .trim()
  .min(1, 'Cole a descrição da vaga.')
  .max(
    MAX_JOB_TEXT_LENGTH,
    `A descrição da vaga deve ter no máximo ${MAX_JOB_TEXT_LENGTH} caracteres.`
  );

/** What a user message asked the app to do, stored so a retry repeats it. */
export const ChatRequestSchema = z.union([
  z.object({ intent: ChatIntentSchema }),
  z.object({
    command: ChatCommandSchema,
    answers: z.array(ChatAnswerSchema).max(MAX_EVIDENCE_QUESTIONS).default([]),
    jobText: JobTextSchema.optional(),
    evidence: ChatEvidenceSchema.optional()
  })
]);

export const ChatTurnInputSchema = z
  .object({
    text: z
      .string()
      .trim()
      .max(MAX_CHAT_MESSAGE_LENGTH, 'A mensagem está longa demais.')
      .optional()
      .default(''),
    command: ChatCommandSchema.optional(),
    intent: ChatIntentSchema.optional(),
    /** Evidence answers of the questions card, sent with `proceed`. */
    answers: z.array(ChatAnswerSchema).max(MAX_EVIDENCE_QUESTIONS).optional(),
    /** The new job text, sent with `reanalyze`. */
    jobText: JobTextSchema.optional(),
    /** The user's experience with a requirement, sent with `add_evidence`. */
    evidence: ChatEvidenceSchema.optional(),
    /** Where the job was found, sent with the posting that starts an application. */
    source: ApplicationSourceSchema.optional(),
    /** Chosen by the client, so it can stop or follow the turn before any event arrives. */
    turnId: z.string().uuid().optional(),
    references: z.array(ChatReferenceSchema).max(MAX_CHAT_REFERENCES).optional().default([]),
    model: AiModelSchema.optional(),
    reasoning: ReasoningEffortSchema.optional(),
    /** Runs the last user message again instead of storing a new one. */
    retry: z.boolean().optional()
  })
  .refine((input) => Boolean(input.text || input.command || input.retry), {
    message: 'Escreva uma mensagem.'
  });

/** A turn on an existing application always says what it is for; nothing is guessed. */
export const ChatApplicationTurnInputSchema = ChatTurnInputSchema.refine(
  ({ text, command, retry }) => [text, command, retry].filter(Boolean).length === 1,
  { message: 'Envie um texto, uma ação ou uma nova tentativa.' }
)
  .refine(({ text, intent }) => Boolean(text) === Boolean(intent), {
    message: 'Escolha entre pedir um ajuste e fazer uma pergunta.'
  })
  .refine(({ answers, command }) => !answers?.length || command === 'proceed', {
    message: 'As respostas só podem ser enviadas com as perguntas.'
  })
  .refine(({ jobText, command }) => Boolean(jobText) === (command === 'reanalyze'), {
    message: 'Envie o novo texto da vaga para analisar de novo.'
  })
  .refine(({ evidence, command }) => Boolean(evidence) === (command === 'add_evidence'), {
    message: 'Conte a sua experiência com o requisito.'
  })
  .refine(({ source }) => !source, {
    message: 'A origem da vaga é alterada no acompanhamento da candidatura.'
  });

export const ChatRestoreInputSchema = z.object({ checkpointId: z.string().min(1) });

/** Undoes changes of one message without touching what changed after it. */
export const ChatUndoInputSchema = z.object({
  messageId: z.string().min(1),
  /** Positions in the card's `changes`; all of them when omitted. */
  changeIndexes: z.array(z.number().int().min(0)).min(1).max(500).optional()
});

/** Two versions to compare; the result reads as "what changed from one to the other". */
export const ChatCompareQuerySchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1)
});
export const ChatCompareResultSchema = z.object({ changes: z.array(PlanChangeSchema) });

/** A quick text fix typed in the preview; it never goes through the AI. */
export const ChatManualEditInputSchema = z.object({
  itemId: z.string().min(1).max(200),
  text: z.string().trim().min(1, 'O texto não pode ficar vazio.').max(3000)
});

/**
 * Items the user shows, hides or moves by hand, saved as one version. Ids are the
 * plan's: records, bullets, skill categories, "summary", and the education,
 * certification and language items of the profile.
 */
export const ChatManualItemsInputSchema = z.union([
  z.object({
    visibility: z
      .array(z.object({ itemId: z.string().min(1).max(200), included: z.boolean() }))
      .min(1)
      .max(500)
  }),
  z.object({
    move: z.object({
      /** A bullet, moved among the visible ones of its record. */
      itemId: z.string().min(1).max(200),
      direction: z.enum(['up', 'down'])
    })
  })
]);

export const RequirementFocusInputSchema = z.object({
  requirementId: z.string().min(1).max(200),
  focus: RequirementFocusSchema
});

export const ChatStageSchema = z.enum([
  'analyzing',
  'assessing',
  'questions',
  'drafting',
  'thinking',
  'polishing',
  'generating',
  'budget_warning'
]);

/** Server-sent events of one chat turn. */
export const ChatTurnEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('status'),
    stage: ChatStageSchema,
    message: z.string(),
    /** When the stage began: a page that follows the turn later shows the real time. */
    at: z.string().optional()
  }),
  /** A message was stored (the user's own message comes first). */
  z.object({ type: z.literal('message'), message: ChatMessageSchema }),
  z.object({
    type: z.literal('done'),
    application: ApplicationDetailSchema,
    checkpoints: z.array(ChatCheckpointSchema)
  }),
  /** Only for failures before anything was stored (for example a blocked URL). */
  z.object({ type: z.literal('error'), message: z.string(), code: z.string().optional() })
]);

export const ChatMutationResultSchema = z.object({
  application: ApplicationDetailSchema,
  messages: z.array(ChatMessageSchema),
  checkpoints: z.array(ChatCheckpointSchema)
});

export type ChatRole = z.infer<typeof ChatRoleSchema>;
export type ChatMessageStatus = z.infer<typeof ChatMessageStatusSchema>;
export type ChatReference = z.infer<typeof ChatReferenceSchema>;
export type PlanChange = z.infer<typeof PlanChangeSchema>;
export type RejectedChange = z.infer<typeof RejectedChangeSchema>;
export type ChatCard = z.infer<typeof ChatCardSchema>;
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type CheckpointOrigin = z.infer<typeof CheckpointOriginSchema>;
export type ChatCheckpoint = z.infer<typeof ChatCheckpointSchema>;
export type ChatThread = z.infer<typeof ChatThreadSchema>;
export type ChatCommand = z.infer<typeof ChatCommandSchema>;
export type ChatIntent = z.infer<typeof ChatIntentSchema>;
export type ChatAnswer = z.infer<typeof ChatAnswerSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChatTurnInput = z.infer<typeof ChatTurnInputSchema>;
export type ChatRestoreInput = z.infer<typeof ChatRestoreInputSchema>;
export type ChatUndoInput = z.infer<typeof ChatUndoInputSchema>;
export type ChatCompareResult = z.infer<typeof ChatCompareResultSchema>;
export type ChangeSource = z.infer<typeof ChangeSourceSchema>;
export type ChatManualEditInput = z.infer<typeof ChatManualEditInputSchema>;
export type ChatManualItemsInput = z.infer<typeof ChatManualItemsInputSchema>;
export type ChatEvidence = z.infer<typeof ChatEvidenceSchema>;
export type RequirementFocusInput = z.infer<typeof RequirementFocusInputSchema>;
export type ChatStage = z.infer<typeof ChatStageSchema>;
export type ChatTurnEvent = z.infer<typeof ChatTurnEventSchema>;
export type ChatMutationResult = z.infer<typeof ChatMutationResultSchema>;
