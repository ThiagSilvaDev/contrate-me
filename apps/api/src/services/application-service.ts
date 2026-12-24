import crypto from 'node:crypto';
import type { z } from 'zod';
import {
  normalizeModelChoice,
  MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
  MIN_JOB_TEXT_LENGTH,
  type AppliedInstructionSkillSnapshot,
  type ApplicationDetail,
  type ApplicationSource,
  type ApplicationSourceInput,
  type ApplicationStatus,
  type ApplicationSummary,
  type ApplicationTracking,
  type ApplicationTrackingStatus,
  type AddEvidenceAnswerInput,
  type CreateApplicationInputSchema,
  type EvidenceAnswerAddedResult,
  type EvidenceQuestion,
  type EvidenceQuestionSet,
  type ModelChoice,
  type FitAssessment,
  type GenerateProgressEvent,
  type JobAnalysis,
  type RequirementFocus,
  type TailoringPlan,
  fitFromPlan,
  normalizeLookupKey,
  requirementQuestion
} from '@vitfolio/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../lib/http-error.js';
import { parseJsonOrNull } from '../lib/json.js';
import { KeyedMutex } from '../lib/keyed-mutex.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';
import {
  appendRecordBullet,
  appendSkill,
  getFullProfile,
  getProfileId
} from '../repositories/profile-repository.js';
import { getEffectiveDefaultModel, getTargetPages } from '../repositories/settings-repository.js';
import { listInstructionSkills } from '../repositories/instruction-skill-repository.js';
import { APPLICATION_NOT_FOUND_MESSAGE, requireApplicationRow } from './application-lookup.js';
import { deleteArtifact } from './artifact-storage.js';
import {
  candidateAnswers,
  type AiClient,
  type ResumeSizeTarget,
  type PromptInstructionSkill
} from './ai/index.js';
import { withAiContext } from './ai/ai-context.js';
import { requestSignal } from './ai/request-signal.js';
import type { PdfExporter } from './documents/pdf-export.js';
import {
  DocumentService,
  type GenerateApplicationInput,
  type GenerateApplicationResult,
  type ResumeDownload
} from './document-service.js';
import { applicationAnalytics } from './application-analytics.js';
import { nextTracking } from './tracking.js';

export type { GenerateApplicationInput, GenerateApplicationResult, ResumeDownload };
export type CreateApplicationInput = z.infer<typeof CreateApplicationInputSchema>;

export interface ApplicationServiceDeps {
  db: AppDatabase;
  /** Whose applications, profile and settings this service reaches. */
  userId: string;
  config: AppConfig;
  ai: AiClient;
  /** Without one, generated résumés are Word only. */
  pdfExporter?: PdfExporter;
  /**
   * Serializes the writes and deletions of one application's generated files. Shared by the
   * services of every request; a service alone gets its own.
   */
  artifactLocks?: KeyedMutex<string>;
}

/**
 * Which model runs an AI step: an explicit request wins, otherwise the model the
 * application already uses. The global default is only applied when the
 * application is created, so changing it later never alters existing applications.
 */
function resolveModel(input: Partial<ModelChoice>, row: ApplicationRow): ModelChoice {
  return withDefaults(input, applicationRepo.rowModelChoice(row));
}

function withDefaults(input: Partial<ModelChoice>, fallback: ModelChoice): ModelChoice {
  return normalizeModelChoice({
    model: input.model ?? fallback.model,
    reasoning: input.reasoning ?? fallback.reasoning
  });
}

function modelColumns(choice: ModelChoice): Pick<ApplicationRow, 'modelUsed' | 'reasoningUsed'> {
  return { modelUsed: choice.model, reasoningUsed: choice.reasoning };
}

/** The configured length goal, measured in the density this application last used. */
export async function sizeTarget(
  db: AppDatabase,
  userId: string,
  row: ApplicationRow
): Promise<ResumeSizeTarget> {
  return {
    targetPages: await getTargetPages(db, userId),
    densityPreset: row.densityPreset === 'compact' ? 'compact' : 'normal'
  };
}

/**
 * Freezes the skills a new application uses. Without a choice it takes the enabled
 * skills, up to the per-application limit; an explicit list must name saved skills.
 */
async function chooseInstructionSkills(
  db: AppDatabase,
  userId: string,
  instructionSkillIds?: string[]
): Promise<AppliedInstructionSkillSnapshot[]> {
  const saved = await listInstructionSkills(db, userId);
  const snapshot = ({ id, name, body }: AppliedInstructionSkillSnapshot) => ({ id, name, body });
  if (instructionSkillIds === undefined) {
    return saved
      .filter(({ enabled }) => enabled)
      .slice(0, MAX_INSTRUCTION_SKILLS_PER_APPLICATION)
      .map(snapshot);
  }
  const byId = new Map(saved.map((skill) => [skill.id, skill]));
  return [...new Set(instructionSkillIds)].map((skillId) => {
    const skill = byId.get(skillId);
    if (!skill) {
      throw new HttpError(400, 'Skill não encontrada. Atualize a lista de skills e tente de novo.');
    }
    return snapshot(skill);
  });
}

/** The writing preferences sent to the proposal and chat edit steps. */
export function rowInstructionSkills(row: ApplicationRow): PromptInstructionSkill[] {
  return applicationRepo
    .appliedInstructionSkillSnapshots(row)
    .map(({ name, body }) => ({ name, body }));
}

export function rowFit(row: ApplicationRow): FitAssessment | null {
  return parseJsonOrNull<FitAssessment>(row.fitAssessmentJson);
}

export function requireJobAnalysis(row: ApplicationRow): JobAnalysis {
  const jobAnalysis = applicationRepo.parseJobAnalysis(row.jobAnalysisJson);
  if (!jobAnalysis) {
    throw new HttpError(400, 'Análise da vaga ausente para esta candidatura.');
  }
  return jobAnalysis;
}

/** A reassessment keeps the user's focus on requirements whose text did not change. */
function carryFocus(next: FitAssessment, previous: FitAssessment | null): FitAssessment {
  if (!previous) return next;
  const focus = new Map(
    previous.requirements.map(({ text, focus }) => [normalizeLookupKey(text), focus])
  );
  return {
    ...next,
    requirements: next.requirements.map((item) => ({
      ...item,
      focus: focus.get(normalizeLookupKey(item.text)) ?? item.focus
    }))
  };
}

/**
 * Regenerated questions keep the answers the user declared from a requirement, and the id and the answer of the same question before.
 * The others get an id this application never used, so an older questions card in
 * the chat cannot answer a different question.
 */
function carryQuestions(
  next: EvidenceQuestion[],
  previous: EvidenceQuestionSet | null
): EvidenceQuestion[] {
  if (!previous) return next;
  const declared = previous.questions.filter(
    (item) =>
      item.declared &&
      item.answer.trim() &&
      !next.some(
        ({ question }) => normalizeLookupKey(question) === normalizeLookupKey(item.question)
      )
  );
  const byText = new Map(
    previous.questions.map((item) => [normalizeLookupKey(item.question), item])
  );
  const carried = next.map((item) => {
    const prior = byText.get(normalizeLookupKey(item.question));
    if (!prior) return { ...item, id: `question-${crypto.randomUUID().slice(0, 8)}` };
    const { id, answer, declared, suggestion, addedAt, addedAs } = prior;
    return {
      ...item,
      id,
      answer,
      ...(declared ? { declared } : {}),
      ...(suggestion ? { suggestion } : {}),
      ...(addedAt ? { addedAt } : {}),
      ...(addedAs ? { addedAs } : {})
    };
  });
  return [...carried, ...declared];
}

/** Links are never opened: the user pastes the text of the posting. */
const URL_ONLY = /^https?:\/\/\S+$/i;

export function assertJobText(text: string): void {
  if (URL_ONLY.test(text.trim())) {
    throw new HttpError(
      400,
      'Não é possível ler vagas a partir de um link. Cole o texto da descrição da vaga.'
    );
  }
  if (text.trim().length < MIN_JOB_TEXT_LENGTH) {
    throw new HttpError(
      400,
      'O texto da vaga está muito curto. Cole a descrição completa da vaga.'
    );
  }
}

/** Ends the work of a chat turn the user stopped; requests outside the chat have no signal. */
function stopIfAborted(): void {
  requestSignal.getStore()?.throwIfAborted();
}

/** A first draft that is not stored yet. */
export interface TailoringProposal {
  plan: TailoringPlan;
  model: ModelChoice;
}

/** The application workflow of one user. Requests build one for whoever is signed in. */
export class ApplicationService {
  private readonly artifactLocks: KeyedMutex<string>;
  private readonly documents: DocumentService;

  constructor(private readonly deps: ApplicationServiceDeps) {
    this.artifactLocks = deps.artifactLocks ?? new KeyedMutex<string>();
    this.documents = new DocumentService({
      db: deps.db,
      userId: deps.userId,
      config: deps.config,
      pdfExporter: deps.pdfExporter,
      artifactLocks: this.artifactLocks
    });
  }

  private async requireRow(id: string): Promise<ApplicationRow> {
    return await requireApplicationRow(this.deps.db, this.deps.userId, id);
  }

  /** The row, locked until the transaction ends. Call it inside `withTransaction`. */
  private async requireRowForUpdate(id: string): Promise<ApplicationRow> {
    const row = await applicationRepo.findByIdForUpdate(this.deps.db, this.deps.userId, id);
    if (!row) throw new HttpError(404, 'Candidatura não encontrada');
    return row;
  }

  async list(): Promise<ApplicationSummary[]> {
    return await applicationRepo.listSummaries(this.deps.db, this.deps.userId);
  }

  analytics() {
    return applicationAnalytics(this.deps.db, this.deps.userId);
  }

  async updateTracking(
    id: string,
    status: ApplicationTrackingStatus
  ): Promise<ApplicationTracking> {
    const row = await this.requireRow(id);
    const tracking = nextTracking(
      {
        status: row.status as ApplicationStatus,
        hasPdf: Boolean(row.pdfPath),
        hasDocx: Boolean(row.docxPath),
        tracking: {
          submittedAt: row.submittedAt,
          respondedAt: row.respondedAt,
          interviewAt: row.interviewAt,
          offerAt: row.offerAt,
          outcome: (row.outcome as ApplicationTracking['outcome']) ?? null,
          outcomeAt: row.outcomeAt
        }
      },
      status,
      new Date().toISOString()
    );
    await applicationRepo.updateById(this.deps.db, this.deps.userId, id, tracking);
    return tracking;
  }

  /**
   * Where the job was found, or null to clear it. Like tracking, it leaves `updatedAt` alone:
   * that date says how long a résumé has been waiting.
   */
  async updateSource(
    id: string,
    source: ApplicationSource | null
  ): Promise<ApplicationSourceInput> {
    const updated = await applicationRepo.updateById(this.deps.db, this.deps.userId, id, {
      source
    });
    if (!updated) throw new HttpError(404, APPLICATION_NOT_FOUND_MESSAGE);
    return { source };
  }

  async getById(id: string): Promise<ApplicationDetail> {
    const detail = await applicationRepo.findDetailById(this.deps.db, this.deps.userId, id);
    if (!detail) {
      throw new HttpError(404, APPLICATION_NOT_FOUND_MESSAGE);
    }
    return detail;
  }

  async deleteById(id: string): Promise<void> {
    await this.artifactLocks.run(id, async () => {
      const row = await this.requireRow(id);
      await applicationRepo.deleteById(this.deps.db, this.deps.userId, id);
      await Promise.all([deleteArtifact(row.pdfPath), deleteArtifact(row.docxPath)]);
    });
  }

  async createAndAnalyze(input: CreateApplicationInput): Promise<ApplicationDetail> {
    const { db, config, ai, userId } = this.deps;
    // Resolved before any network call, so an invalid choice fails fast.
    const skills = await chooseInstructionSkills(db, userId, input.instructionSkillIds);

    const model = withDefaults(input, await getEffectiveDefaultModel(db, config, userId));
    const { rawJobText } = input;
    assertJobText(rawJobText);
    stopIfAborted();
    const id = crypto.randomUUID();
    const analysis = await withAiContext({ userId, applicationId: id }, () =>
      ai.analyzeJob(rawJobText, model)
    );
    // Stopped during the analysis: no application is left behind.
    stopIfAborted();
    const now = new Date().toISOString();

    const created = await applicationRepo.insert(db, {
      id,
      profileId: await getProfileId(db, userId),
      jobTitle: analysis.title || 'Nova Vaga',
      companyName: analysis.company || '',
      rawJobText,
      jobAnalysisJson: JSON.stringify(analysis),
      instructionSkillsJson: JSON.stringify(skills),
      source: input.source ?? null,
      ...modelColumns(model),
      densityPreset: 'normal',
      status: 'analyzed',
      createdAt: now,
      updatedAt: now
    });

    return applicationRepo.toDetail(created);
  }

  /**
   * Replaces the job text and redoes its analysis and diagnosis. Everything is stored
   * together at the end, so a failure or a stop leaves the application as it was. The
   * tailoring plan is never touched.
   */
  async reanalyzeJob(
    id: string,
    jobText: string,
    input: Partial<ModelChoice>,
    onAnalyzed: () => void = () => {}
  ): Promise<ApplicationDetail> {
    const { db, ai, userId } = this.deps;
    const row = await this.requireRow(id);
    assertJobText(jobText);
    const model = resolveModel(input, row);
    const { analysis, assessed } = await withAiContext({ userId, applicationId: id }, async () => {
      const nextAnalysis = await ai.analyzeJob(jobText, model);
      stopIfAborted();
      onAnalyzed();
      const nextAssessed = await ai.assessFit(
        await getFullProfile(db, userId),
        nextAnalysis,
        model
      );
      stopIfAborted();
      return { analysis: nextAnalysis, assessed: nextAssessed };
    });
    const updated = (await applicationRepo.updateById(db, userId, id, {
      jobTitle: analysis.title || row.jobTitle,
      companyName: analysis.company || row.companyName,
      rawJobText: jobText,
      jobAnalysisJson: JSON.stringify(analysis),
      ...applicationRepo.fitColumns(carryFocus(assessed, rowFit(await this.requireRow(id)))),
      ...modelColumns(model),
      updatedAt: new Date().toISOString()
    }))!;
    return applicationRepo.toDetail(updated);
  }

  async assessFit(id: string, input: Partial<ModelChoice>): Promise<ApplicationDetail> {
    const { db, ai, userId } = this.deps;
    const row = await this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const model = resolveModel(input, row);
    const assessed = await withAiContext({ userId, applicationId: id }, async () =>
      ai.assessFit(await getFullProfile(db, userId), jobAnalysis, model)
    );
    const fit = carryFocus(assessed, rowFit(row));

    const updated = (await applicationRepo.updateById(db, userId, row.id, {
      ...applicationRepo.fitColumns(fit),
      ...modelColumns(model),
      updatedAt: new Date().toISOString()
    }))!;
    return applicationRepo.toDetail(updated);
  }

  async saveFitFocus(
    id: string,
    focus: Record<string, RequirementFocus>
  ): Promise<ApplicationDetail> {
    return await withTransaction(this.deps.db, async () => {
      const row = await this.requireRowForUpdate(id);
      const fit = rowFit(row);
      if (!fit) {
        throw new HttpError(400, 'Faça o diagnóstico da vaga antes de definir o foco.');
      }
      const next: FitAssessment = {
        ...fit,
        requirements: fit.requirements.map((item) => ({
          ...item,
          focus: focus[item.id] ?? item.focus
        }))
      };
      const updated = (await applicationRepo.updateById(this.deps.db, this.deps.userId, row.id, {
        fitAssessmentJson: JSON.stringify(next),
        updatedAt: new Date().toISOString()
      }))!;
      return applicationRepo.toDetail(updated);
    });
  }

  async generateEvidenceQuestions(
    id: string,
    input: Partial<ModelChoice>
  ): Promise<ApplicationDetail> {
    const { db, ai, userId } = this.deps;
    const row = await this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const fit = rowFit(row);
    if (!fit) {
      throw new HttpError(400, 'Faça o diagnóstico da vaga antes de gerar perguntas.');
    }
    const model = resolveModel(input, row);
    const questions = await withAiContext({ userId, applicationId: id }, async () =>
      ai.askEvidenceQuestions(await getFullProfile(db, userId), jobAnalysis, fit, model)
    );
    return await withTransaction(db, async () => {
      // Answers saved while the model was running belong to the current row, not the stale one.
      const current = await this.requireRowForUpdate(id);
      const set: EvidenceQuestionSet = {
        questions: carryQuestions(
          questions,
          applicationRepo.parseEvidenceQuestions(current.evidenceQuestionsJson)
        ),
        generatedAt: new Date().toISOString()
      };
      const updated = (await applicationRepo.updateById(db, userId, row.id, {
        evidenceQuestionsJson: JSON.stringify(set),
        ...modelColumns(model),
        updatedAt: new Date().toISOString()
      }))!;
      return applicationRepo.toDetail(updated);
    });
  }

  /**
   * Rewrites one question inside the stored set. The row is read locked in the same
   * transaction as the write, so two saves at once never drop each other's answer.
   */
  private async updateEvidenceQuestion(
    id: string,
    questionId: string,
    change: (question: EvidenceQuestion) => EvidenceQuestion
  ): Promise<ApplicationDetail> {
    const { db, userId } = this.deps;
    return await withTransaction(db, async () => {
      const row = await this.requireRowForUpdate(id);
      const set = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson);
      if (!set?.questions.some(({ id: itemId }) => itemId === questionId)) {
        throw new HttpError(404, 'Pergunta não encontrada. Gere as perguntas de novo.');
      }
      const next: EvidenceQuestionSet = {
        ...set,
        questions: set.questions.map((item) => (item.id === questionId ? change(item) : item))
      };
      const updated = (await applicationRepo.updateById(db, userId, row.id, {
        evidenceQuestionsJson: JSON.stringify(next),
        updatedAt: new Date().toISOString()
      }))!;
      return applicationRepo.toDetail(updated);
    });
  }

  async saveEvidenceAnswer(
    id: string,
    questionId: string,
    answer: string
  ): Promise<ApplicationDetail> {
    return this.updateEvidenceQuestion(id, questionId, (item) => {
      if (item.answer === answer) return item;
      // What came from another answer, in the suggestion or the profile, no longer matches it.
      const { suggestion: _stale, addedAt: _addedAt, addedAs: _addedAs, ...rest } = item;
      return { ...rest, answer };
    });
  }

  /**
   * The question behind an experience the user declares for a requirement the diagnosis
   * missed. Declaring the same requirement again reuses it, and so replaces the answer.
   */
  async declaredQuestion(id: string, requirementId: string): Promise<EvidenceQuestion> {
    return await withTransaction(this.deps.db, () =>
      this.declaredQuestionLocked(id, requirementId)
    );
  }

  private async declaredQuestionLocked(
    id: string,
    requirementId: string
  ): Promise<EvidenceQuestion> {
    const row = await this.requireRowForUpdate(id);
    const requirement = rowFit(row)?.requirements.find((item) => item.id === requirementId);
    const set = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson);
    if (!requirement || !set) {
      throw new HttpError(409, 'O diagnóstico mudou. Abra a aba Vaga e tente de novo.');
    }
    const question = requirementQuestion(requirement.text);
    const existing = set.questions.find(
      (item) => normalizeLookupKey(item.question) === normalizeLookupKey(question)
    );
    if (existing) return existing;
    const declared: EvidenceQuestion = {
      id: `question-${crypto.randomUUID().slice(0, 8)}`,
      requirementId,
      question,
      why: '',
      answer: '',
      declared: true
    };
    await applicationRepo.updateById(this.deps.db, this.deps.userId, id, {
      evidenceQuestionsJson: JSON.stringify({
        ...set,
        questions: [...set.questions, declared]
      } satisfies EvidenceQuestionSet)
    });
    return declared;
  }

  /**
   * Saves the answer and asks the AI to polish it into a bullet or skill
   * suggestion. Nothing reaches the Master Profile here: the user reviews the
   * suggestion and adds it through `addEvidenceAnswer`.
   */
  async polishEvidenceAnswer(
    id: string,
    questionId: string,
    input: Partial<ModelChoice> & { answer: string }
  ): Promise<ApplicationDetail> {
    const { db, ai, userId } = this.deps;
    const row = await this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const question = applicationRepo
      .parseEvidenceQuestions(row.evidenceQuestionsJson)
      ?.questions.find((item) => item.id === questionId);
    if (!question) {
      throw new HttpError(404, 'Pergunta não encontrada. Gere as perguntas de novo.');
    }
    const model = resolveModel(input, row);
    const suggestion = await withAiContext({ userId, applicationId: id }, async () =>
      ai.polishEvidenceAnswer(
        await getFullProfile(db, userId),
        jobAnalysis,
        question,
        input.answer,
        rowFit(row),
        model
      )
    );
    // Re-read: other answers may have been saved while the model was running.
    return this.updateEvidenceQuestion(id, questionId, (item) => {
      const { addedAt, addedAs, ...rest } = item;
      const added = item.answer === input.answer && { addedAt, addedAs };
      return { ...rest, ...added, answer: input.answer, suggestion };
    });
  }

  /**
   * Writes the text the user confirmed (their answer, possibly polished by the
   * AI and edited) to the Master Profile, the only way an answer becomes evidence.
   */
  async addEvidenceAnswer(
    id: string,
    questionId: string,
    input: AddEvidenceAnswerInput
  ): Promise<EvidenceAnswerAddedResult> {
    const { db, userId } = this.deps;
    const row = await this.requireRow(id);
    const set = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson);
    if (!set?.questions.some(({ id: itemId }) => itemId === questionId)) {
      throw new HttpError(404, 'Pergunta não encontrada. Gere as perguntas de novo.');
    }
    const added =
      input.target === 'bullet'
        ? await appendRecordBullet(db, userId, input.recordId, input.text)
        : await appendSkill(db, userId, input.categoryId, input.text);
    if (!added) {
      throw new HttpError(
        404,
        input.target === 'bullet'
          ? 'Experiência ou projeto não encontrado no Perfil mestre.'
          : 'Categoria de habilidades não encontrada no Perfil mestre.'
      );
    }
    const application = await this.updateEvidenceQuestion(row.id, questionId, (item) => ({
      ...item,
      addedAt: new Date().toISOString(),
      addedAs: {
        kind: input.target,
        targetId: input.target === 'bullet' ? input.recordId : input.categoryId,
        text: input.text.trim()
      }
    }));
    return { application, profile: await getFullProfile(db, userId) };
  }

  /** Writes a proposal without storing it: the chat first checks that nothing changed meanwhile. */
  async draftProposal(id: string, input: Partial<ModelChoice>): Promise<TailoringProposal> {
    const { db, ai, userId } = this.deps;
    const row = await this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);

    const model = resolveModel(input, row);
    const fullProfile = await getFullProfile(db, userId);
    const plan = await withAiContext({ userId, applicationId: id }, async () =>
      ai.proposeTailoring(
        {
          profile: fullProfile,
          jobAnalysis,
          fit: rowFit(row) ?? undefined,
          size: await sizeTarget(db, userId, row),
          instructionSkills: rowInstructionSkills(row),
          answers: candidateAnswers(
            applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions ?? []
          )
        },
        model
      )
    );
    return { plan, model };
  }

  async saveProposal(id: string, { plan, model }: TailoringProposal): Promise<ApplicationDetail> {
    const row = await this.requireRow(id);
    const storedFit = rowFit(row);
    // Without a prior diagnosis the proposal assessed the requirements itself.
    const legacyFit = fitFromPlan(plan);
    const fit =
      storedFit ?? (legacyFit ? { ...legacyFit, assessedAt: new Date().toISOString() } : null);

    const updated = (await applicationRepo.updateById(this.deps.db, this.deps.userId, row.id, {
      ...applicationRepo.planColumns(plan, fit),
      ...(fit && !storedFit ? { fitAssessmentJson: JSON.stringify(fit) } : {}),
      ...modelColumns(model),
      status: 'reviewing',
      updatedAt: new Date().toISOString()
    }))!;

    return applicationRepo.toDetail(updated);
  }

  async saveTailoringPlan(id: string, plan: TailoringPlan): Promise<ApplicationDetail> {
    const row = await this.requireRow(id);
    const updated = (await applicationRepo.updateById(this.deps.db, this.deps.userId, row.id, {
      ...applicationRepo.planColumns(plan, rowFit(row)),
      updatedAt: new Date().toISOString()
    }))!;
    return applicationRepo.toDetail(updated);
  }

  generate(
    id: string,
    input: GenerateApplicationInput,
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<GenerateApplicationResult> {
    return this.documents.generate(id, input, onProgress);
  }

  getDocxDownload(id: string): Promise<ResumeDownload> {
    return this.documents.getDocxDownload(id);
  }

  getPdfDownload(id: string): Promise<ResumeDownload> {
    return this.documents.getPdfDownload(id);
  }
}
