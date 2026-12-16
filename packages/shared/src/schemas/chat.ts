import { z } from 'zod';
import { AiModelSchema, ReasoningEffortSchema } from './ai-model.js';
import {
  ApplicationDetailSchema,
  EvidenceSuggestionSchema,
  FitAssessmentSchema,
  JobAnalysisSchema,
  MAX_EVIDENCE_ANSWER_LENGTH,
  MAX_EVIDENCE_QUESTIONS
} from './application.js';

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
  reason: z.string().default('')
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
  /** Checkpoint the plan had before this turn; "Desfazer" restores it. */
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

/** A résumé change asked in the question field: one click runs it as an edit. */
const EditSuggestionCardSchema = z.object({
  kind: z.literal('edit_suggestion'),
  instruction: z.string().min(1),
  references: z.array(ChatReferenceSchema).default([])
});

const ErrorCardSchema = z.object({
  kind: z.literal('error'),
  message: z.string(),
  retryable: z.boolean().default(true)
});

export const ChatCardSchema = z.discriminatedUnion('kind', [
  JobCardSchema,
  FitCardSchema,
  QuestionsCardSchema,
  ChangesCardSchema,
  ProfileSuggestionCardSchema,
  DocumentsCardSchema,
  RestoreCardSchema,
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

export const CheckpointOriginSchema = z.enum(['initial', 'ai', 'manual', 'restore']);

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
  checkpoints: z.array(ChatCheckpointSchema)
});

/**
 * Button actions: `continue` runs the next pipeline stages (after the extension
 * created an application, or to retry a failed stage), `proceed` stores the
 * evidence answers sent with it and writes the draft, `generate` exports Word &
 * PDF, `reassess` redoes the fit diagnosis and `ask_questions` looks for new
 * evidence questions.
 */
export const ChatCommandSchema = z.enum([
  'continue',
  'proceed',
  'generate',
  'reassess',
  'ask_questions'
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

/** What a user message asked the app to do, stored so a retry repeats it. */
export const ChatRequestSchema = z.union([
  z.object({ intent: ChatIntentSchema }),
  z.object({
    command: ChatCommandSchema,
    answers: z.array(ChatAnswerSchema).max(MAX_EVIDENCE_QUESTIONS).default([])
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
  });

export const ChatRestoreInputSchema = z.object({ checkpointId: z.string().min(1) });

/** A quick text fix typed in the preview; it never goes through the AI. */
export const ChatManualEditInputSchema = z.object({
  itemId: z.string().min(1).max(200),
  text: z.string().trim().min(1, 'O texto não pode ficar vazio.').max(3000)
});

export const ChatStageSchema = z.enum([
  'reading',
  'analyzing',
  'assessing',
  'questions',
  'drafting',
  'thinking',
  'polishing',
  'generating'
]);

/** Server-sent events of one chat turn. */
export const ChatTurnEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('status'), stage: ChatStageSchema, message: z.string() }),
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
export type ChatManualEditInput = z.infer<typeof ChatManualEditInputSchema>;
export type ChatStage = z.infer<typeof ChatStageSchema>;
export type ChatTurnEvent = z.infer<typeof ChatTurnEventSchema>;
export type ChatMutationResult = z.infer<typeof ChatMutationResultSchema>;
