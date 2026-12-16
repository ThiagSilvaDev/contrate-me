import crypto from 'node:crypto';
import type { z } from 'zod';
import {
  normalizeModelChoice,
  MAX_INSTRUCTION_SKILLS_PER_APPLICATION,
  MIN_JOB_TEXT_LENGTH,
  buildResumeDataFromPlan,
  canBeSubmitted,
  estimateResumePages,
  type DensityPreset,
  type ResumeSectionKey,
  type TailoredResumeData,
  type AppliedInstructionSkillSnapshot,
  type ApplicationDetail,
  type ApplicationStatus,
  type ApplicationSummary,
  type ApplicationTracking,
  type ApplicationTrackingStatus,
  type AddEvidenceAnswerInput,
  type AssessFitInputSchema,
  type CreateApplicationInputSchema,
  type EvidenceAnswerAddedResult,
  type EvidenceQuestion,
  type EvidenceQuestionSet,
  type GenerateEvidenceQuestionsInputSchema,
  type PolishEvidenceAnswerInput,
  type ModelChoice,
  type FitAssessment,
  type GenerateApplicationInputSchema,
  type GenerateProgressEvent,
  type JobAnalysis,
  type ProposeTailoringInputSchema,
  type RefineTailoringInputSchema,
  type RequirementFocus,
  type TailoringPlan,
  fitFromPlan,
  normalizeLookupKey
} from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { DEFAULT_PROFILE_ID, ensureDefaultRecords } from '../db/seed.js';
import { HttpError } from '../lib/http-error.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';
import {
  appendRecordBullet,
  appendSkill,
  getFullProfile
} from '../repositories/profile-repository.js';
import {
  getDefaultSectionOrder,
  getEffectiveDefaultModel,
  getTargetPages
} from '../repositories/settings-repository.js';
import { listInstructionSkills } from '../repositories/instruction-skill-repository.js';
import {
  deleteArtifact,
  persistResumeArtifact,
  readArtifact,
  sanitizeFilename
} from './artifact-storage.js';
import {
  candidateAnswers,
  type DeepSeekClientInterface,
  type ResumeSizeTarget,
  type PromptInstructionSkill
} from './ai/index.js';
import { requestSignal } from './ai/request-signal.js';
import { extractResumeDocxText, renderResumeDocx } from './documents/docx.js';
import { exportResumePdf, type PdfExporter } from './documents/pdf-export.js';
import { canonicalLinkedInJobUrl, type JobScraperService } from './scraper/index.js';
import { applicationAnalytics } from './application-analytics.js';

export type CreateApplicationInput = z.infer<typeof CreateApplicationInputSchema>;
export type ProposeTailoringInput = z.infer<typeof ProposeTailoringInputSchema>;
export type AssessFitInput = z.infer<typeof AssessFitInputSchema>;
export type RefineTailoringInput = z.infer<typeof RefineTailoringInputSchema>;
export type GenerateApplicationInput = z.infer<typeof GenerateApplicationInputSchema>;
export type GenerateEvidenceQuestionsInput = z.infer<typeof GenerateEvidenceQuestionsInputSchema>;

export interface ApplicationServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  scraper: JobScraperService;
  deepseek: DeepSeekClientInterface;
  pdfExporter?: PdfExporter;
}

export interface GenerateApplicationResult {
  application: ApplicationDetail;
  finalEvent: GenerateProgressEvent;
}

export interface ResumeDownload {
  fileName: string;
  buffer: Buffer;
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
export function sizeTarget(db: AppDatabase, row: ApplicationRow): ResumeSizeTarget {
  return {
    targetPages: getTargetPages(db),
    densityPreset: row.densityPreset === 'compact' ? 'compact' : 'normal'
  };
}

/**
 * Freezes the skills a new application uses. Without a choice it takes the enabled
 * skills, up to the per-application limit; an explicit list must name saved skills.
 */
function chooseInstructionSkills(
  db: AppDatabase,
  instructionSkillIds?: string[]
): AppliedInstructionSkillSnapshot[] {
  const saved = listInstructionSkills(db);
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

/** The writing preferences sent to the proposal and refinement steps. */
export function rowInstructionSkills(row: ApplicationRow): PromptInstructionSkill[] {
  return applicationRepo
    .appliedInstructionSkillSnapshots(row)
    .map(({ name, body }) => ({ name, body }));
}

export function rowFit(row: ApplicationRow): FitAssessment | null {
  return applicationRepo.parseJsonOrNull<FitAssessment>(row.fitAssessmentJson);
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
 * Regenerated questions keep the id and the answer of the same question before.
 * The others get an id this application never used, so an older questions card in
 * the chat cannot answer a different question.
 */
function carryQuestions(
  next: EvidenceQuestion[],
  previous: EvidenceQuestionSet | null
): EvidenceQuestion[] {
  if (!previous) return next;
  const byText = new Map(
    previous.questions.map((item) => [normalizeLookupKey(item.question), item])
  );
  return next.map((item) => {
    const prior = byText.get(normalizeLookupKey(item.question));
    if (!prior) return { ...item, id: `question-${crypto.randomUUID().slice(0, 8)}` };
    const { id, answer, suggestion, addedAt, addedAs } = prior;
    return {
      ...item,
      id,
      answer,
      ...(suggestion ? { suggestion } : {}),
      ...(addedAt ? { addedAt } : {}),
      ...(addedAs ? { addedAs } : {})
    };
  });
}

export function assertJobText(text: string): void {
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

const TRACKING_MILESTONES = ['submitted', 'responded', 'interview', 'offer'] as const;
const MILESTONE_COLUMNS = {
  submitted: 'submittedAt',
  responded: 'respondedAt',
  interview: 'interviewAt',
  offer: 'offerAt'
} as const;

export class ApplicationService {
  private readonly artifactQueues = new Map<string, Promise<void>>();

  private async withArtifactLock<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.artifactQueues.get(id) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.artifactQueues.set(id, current);
    await previous;
    try {
      return await operation();
    } finally {
      if (this.artifactQueues.get(id) === current) this.artifactQueues.delete(id);
      release();
    }
  }

  constructor(private readonly deps: ApplicationServiceDeps) {}

  private requireRow(id: string): ApplicationRow {
    const row = applicationRepo.findById(this.deps.db, id);
    if (!row) {
      throw new HttpError(404, 'Candidatura não encontrada');
    }
    return row;
  }

  list(): ApplicationSummary[] {
    return applicationRepo.listSummaries(this.deps.db);
  }

  analytics() {
    return applicationAnalytics(this.deps.db);
  }

  updateTracking(id: string, status: ApplicationTrackingStatus): ApplicationTracking {
    const row = this.requireRow(id);
    const now = new Date().toISOString();
    const empty: ApplicationTracking = {
      submittedAt: null,
      respondedAt: null,
      interviewAt: null,
      offerAt: null,
      outcome: null,
      outcomeAt: null
    };

    if (status === 'untracked') {
      return this.saveTracking(id, empty);
    }

    if (
      !row.submittedAt &&
      !canBeSubmitted({
        status: row.status as ApplicationStatus,
        hasPdf: Boolean(row.pdfPath),
        hasDocx: Boolean(row.docxPath)
      })
    ) {
      throw new HttpError(409, 'Gere o currículo antes de registrar o envio da candidatura.');
    }

    const current: ApplicationTracking = {
      submittedAt: row.submittedAt,
      respondedAt: row.respondedAt,
      interviewAt: row.interviewAt,
      offerAt: row.offerAt,
      outcome: (row.outcome as ApplicationTracking['outcome']) ?? null,
      outcomeAt: row.outcomeAt
    };

    // Outcomes close the application and keep the milestones reached so far.
    if (status === 'rejected' || status === 'no_response' || status === 'withdrawn') {
      if (!current.submittedAt) {
        throw new HttpError(409, 'Registre o envio da candidatura antes de informar um desfecho.');
      }
      return this.saveTracking(id, {
        ...current,
        outcome: status,
        outcomeAt: current.outcome === status ? (current.outcomeAt ?? now) : now
      });
    }

    // Moving to a milestone fills the earlier ones, clears the later ones and reopens it.
    const reached = TRACKING_MILESTONES.indexOf(status);
    const next = { ...empty };
    TRACKING_MILESTONES.forEach((milestone, index) => {
      const column = MILESTONE_COLUMNS[milestone];
      next[column] = index <= reached ? (current[column] ?? now) : null;
    });
    return this.saveTracking(id, next);
  }

  private saveTracking(id: string, tracking: ApplicationTracking): ApplicationTracking {
    applicationRepo.updateById(this.deps.db, id, tracking);
    return tracking;
  }

  getById(id: string): ApplicationDetail {
    const detail = applicationRepo.findDetailById(this.deps.db, id);
    if (!detail) {
      throw new HttpError(404, 'Candidatura não encontrada');
    }
    return detail;
  }

  async deleteById(id: string): Promise<void> {
    await this.withArtifactLock(id, async () => {
      const row = this.requireRow(id);
      applicationRepo.deleteById(this.deps.db, id);
      await Promise.all([deleteArtifact(row.pdfPath), deleteArtifact(row.docxPath)]);
    });
  }

  async createAndAnalyze(input: CreateApplicationInput): Promise<ApplicationDetail> {
    const { db, config, scraper, deepseek } = this.deps;
    ensureDefaultRecords(db);
    // Resolved before any network call, so an invalid choice fails fast.
    const skills = chooseInstructionSkills(db, input.instructionSkillIds);

    const model = withDefaults(input, getEffectiveDefaultModel(db, config));
    let rawJobText = input.rawJobText;
    let jobUrl = input.jobUrl || null;
    if (jobUrl) {
      try {
        jobUrl = canonicalLinkedInJobUrl(new URL(jobUrl)) ?? jobUrl;
      } catch {
        // Invalid URLs will be reported by scrapeUrl or stored as-is when rawJobText is given.
      }
    }

    if (!rawJobText && jobUrl) {
      const scraped = await scraper.scrapeUrl(jobUrl);
      if (!scraped.ok) {
        throw new HttpError(422, scraped.reason, { code: scraped.code });
      }
      rawJobText = scraped.text;
    }

    assertJobText(rawJobText);
    stopIfAborted();
    const analysis = await deepseek.analyzeJob(rawJobText, model);
    // Stopped during the analysis: no application is left behind.
    stopIfAborted();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const created = applicationRepo.insert(db, {
      id,
      profileId: DEFAULT_PROFILE_ID,
      jobUrl,
      jobTitle: analysis.title || 'Nova Vaga',
      companyName: analysis.company || '',
      rawJobText,
      jobAnalysisJson: JSON.stringify(analysis),
      instructionSkillsJson: JSON.stringify(skills),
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
    const { db, deepseek } = this.deps;
    const row = this.requireRow(id);
    assertJobText(jobText);
    const model = resolveModel(input, row);
    const analysis = await deepseek.analyzeJob(jobText, model);
    stopIfAborted();
    onAnalyzed();
    const assessed = await deepseek.assessFit(getFullProfile(db), analysis, model);
    stopIfAborted();
    const updated = applicationRepo.updateById(db, id, {
      jobTitle: analysis.title || row.jobTitle,
      companyName: analysis.company || row.companyName,
      rawJobText: jobText,
      jobAnalysisJson: JSON.stringify(analysis),
      ...applicationRepo.fitColumns(carryFocus(assessed, rowFit(this.requireRow(id)))),
      ...modelColumns(model),
      updatedAt: new Date().toISOString()
    })!;
    return applicationRepo.toDetail(updated);
  }

  async assessFit(id: string, input: AssessFitInput): Promise<ApplicationDetail> {
    const { db, deepseek } = this.deps;
    const row = this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const model = resolveModel(input, row);
    const assessed = await deepseek.assessFit(getFullProfile(db), jobAnalysis, model);
    const fit = carryFocus(assessed, rowFit(row));

    const updated = applicationRepo.updateById(db, row.id, {
      ...applicationRepo.fitColumns(fit),
      ...modelColumns(model),
      updatedAt: new Date().toISOString()
    })!;
    return applicationRepo.toDetail(updated);
  }

  saveFitFocus(id: string, focus: Record<string, RequirementFocus>): ApplicationDetail {
    const row = this.requireRow(id);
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
    const updated = applicationRepo.updateById(this.deps.db, row.id, {
      fitAssessmentJson: JSON.stringify(next),
      updatedAt: new Date().toISOString()
    })!;
    return applicationRepo.toDetail(updated);
  }

  async generateEvidenceQuestions(
    id: string,
    input: GenerateEvidenceQuestionsInput
  ): Promise<ApplicationDetail> {
    const { db, deepseek } = this.deps;
    const row = this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const fit = rowFit(row);
    if (!fit) {
      throw new HttpError(400, 'Faça o diagnóstico da vaga antes de gerar perguntas.');
    }
    const model = resolveModel(input, row);
    const questions = await deepseek.askEvidenceQuestions(
      getFullProfile(db),
      jobAnalysis,
      fit,
      model
    );
    // Answers saved while the model was running belong to the current row, not the stale one.
    const current = this.requireRow(id);
    const set: EvidenceQuestionSet = {
      questions: carryQuestions(
        questions,
        applicationRepo.parseEvidenceQuestions(current.evidenceQuestionsJson)
      ),
      generatedAt: new Date().toISOString()
    };
    const updated = applicationRepo.updateById(db, row.id, {
      evidenceQuestionsJson: JSON.stringify(set),
      ...modelColumns(model),
      updatedAt: new Date().toISOString()
    })!;
    return applicationRepo.toDetail(updated);
  }

  private updateEvidenceQuestion(
    row: ApplicationRow,
    questionId: string,
    change: (question: EvidenceQuestion) => EvidenceQuestion
  ): ApplicationDetail {
    const set = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson);
    if (!set?.questions.some(({ id }) => id === questionId)) {
      throw new HttpError(404, 'Pergunta não encontrada. Gere as perguntas de novo.');
    }
    const next: EvidenceQuestionSet = {
      ...set,
      questions: set.questions.map((item) => (item.id === questionId ? change(item) : item))
    };
    const updated = applicationRepo.updateById(this.deps.db, row.id, {
      evidenceQuestionsJson: JSON.stringify(next),
      updatedAt: new Date().toISOString()
    })!;
    return applicationRepo.toDetail(updated);
  }

  saveEvidenceAnswer(id: string, questionId: string, answer: string): ApplicationDetail {
    return this.updateEvidenceQuestion(this.requireRow(id), questionId, (item) => {
      if (item.answer === answer) return item;
      // A suggestion polished from another answer no longer matches it.
      const { suggestion: _stale, ...rest } = item;
      return { ...rest, answer };
    });
  }

  /**
   * Saves the answer and asks the AI to polish it into a bullet or skill
   * suggestion. Nothing reaches the Master Profile here: the user reviews the
   * suggestion and adds it through `addEvidenceAnswer`.
   */
  async polishEvidenceAnswer(
    id: string,
    questionId: string,
    input: PolishEvidenceAnswerInput
  ): Promise<ApplicationDetail> {
    const { db, deepseek } = this.deps;
    const row = this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);
    const question = applicationRepo
      .parseEvidenceQuestions(row.evidenceQuestionsJson)
      ?.questions.find((item) => item.id === questionId);
    if (!question) {
      throw new HttpError(404, 'Pergunta não encontrada. Gere as perguntas de novo.');
    }
    const model = resolveModel(input, row);
    const suggestion = await deepseek.polishEvidenceAnswer(
      getFullProfile(db),
      jobAnalysis,
      question,
      input.answer,
      rowFit(row),
      model
    );
    // Re-read: other answers may have been saved while the model was running.
    return this.updateEvidenceQuestion(this.requireRow(id), questionId, (item) => ({
      ...item,
      answer: input.answer,
      suggestion
    }));
  }

  /**
   * Writes the text the user confirmed (their answer, possibly polished by the
   * AI and edited) to the Master Profile, the only way an answer becomes evidence.
   */
  addEvidenceAnswer(
    id: string,
    questionId: string,
    input: AddEvidenceAnswerInput
  ): EvidenceAnswerAddedResult {
    const { db } = this.deps;
    const row = this.requireRow(id);
    const set = applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson);
    if (!set?.questions.some(({ id: itemId }) => itemId === questionId)) {
      throw new HttpError(404, 'Pergunta não encontrada. Gere as perguntas de novo.');
    }
    const added =
      input.target === 'bullet'
        ? appendRecordBullet(db, input.recordId, input.text)
        : appendSkill(db, input.categoryId, input.text);
    if (!added) {
      throw new HttpError(
        404,
        input.target === 'bullet'
          ? 'Experiência ou projeto não encontrado no Perfil mestre.'
          : 'Categoria de habilidades não encontrada no Perfil mestre.'
      );
    }
    const application = this.updateEvidenceQuestion(row, questionId, (item) => ({
      ...item,
      addedAt: new Date().toISOString(),
      addedAs: {
        kind: input.target,
        targetId: input.target === 'bullet' ? input.recordId : input.categoryId,
        text: input.text.trim()
      }
    }));
    return { application, profile: getFullProfile(db) };
  }

  async proposeTailoring(id: string, input: ProposeTailoringInput): Promise<ApplicationDetail> {
    return this.saveProposal(id, await this.draftProposal(id, input));
  }

  /** Writes a proposal without storing it: the chat first checks that nothing changed meanwhile. */
  async draftProposal(id: string, input: ProposeTailoringInput): Promise<TailoringProposal> {
    const { db, deepseek } = this.deps;
    const row = this.requireRow(id);
    const jobAnalysis = requireJobAnalysis(row);

    const model = resolveModel(input, row);
    const fullProfile = getFullProfile(db);
    const plan = await deepseek.proposeTailoring(
      fullProfile,
      jobAnalysis,
      model,
      rowFit(row) ?? undefined,
      sizeTarget(db, row),
      rowInstructionSkills(row),
      candidateAnswers(
        applicationRepo.parseEvidenceQuestions(row.evidenceQuestionsJson)?.questions ?? []
      )
    );
    return { plan, model };
  }

  saveProposal(id: string, { plan, model }: TailoringProposal): ApplicationDetail {
    const row = this.requireRow(id);
    const storedFit = rowFit(row);
    // Without a prior diagnosis the proposal assessed the requirements itself.
    const legacyFit = fitFromPlan(plan);
    const fit =
      storedFit ?? (legacyFit ? { ...legacyFit, assessedAt: new Date().toISOString() } : null);

    const updated = applicationRepo.updateById(this.deps.db, row.id, {
      ...applicationRepo.planColumns(plan, fit),
      ...(fit && !storedFit ? { fitAssessmentJson: JSON.stringify(fit) } : {}),
      ...modelColumns(model),
      status: 'reviewing',
      updatedAt: new Date().toISOString()
    })!;

    return applicationRepo.toDetail(updated);
  }

  saveTailoringPlan(id: string, plan: TailoringPlan): ApplicationDetail {
    const row = this.requireRow(id);
    const updated = applicationRepo.updateById(this.deps.db, row.id, {
      ...applicationRepo.planColumns(plan, rowFit(row)),
      updatedAt: new Date().toISOString()
    })!;
    return applicationRepo.toDetail(updated);
  }

  async refineTailoring(id: string, input: RefineTailoringInput): Promise<ApplicationDetail> {
    const { db, deepseek } = this.deps;
    const row = this.requireRow(id);

    const jobAnalysis = applicationRepo.parseJobAnalysis(row.jobAnalysisJson);
    const currentPlan = applicationRepo.parseJsonOrNull<TailoringPlan>(row.tailoringPlanJson);
    if (!jobAnalysis || !currentPlan) {
      throw new HttpError(400, 'Gere primeiro a proposta de adaptação antes de refinar.');
    }

    const model = resolveModel(input, row);
    const fullProfile = getFullProfile(db);
    const storedFit = rowFit(row);
    const refinedPlan = await deepseek.refineTailoring(
      fullProfile,
      jobAnalysis,
      currentPlan,
      input.instruction,
      model,
      storedFit ?? undefined,
      input.requirementIds,
      sizeTarget(db, row),
      rowInstructionSkills(row)
    );

    const updated = applicationRepo.updateById(db, row.id, {
      ...applicationRepo.planColumns(refinedPlan, storedFit),
      ...modelColumns(model),
      updatedAt: new Date().toISOString()
    })!;

    return applicationRepo.toDetail(updated);
  }

  async generate(
    id: string,
    input: GenerateApplicationInput,
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<GenerateApplicationResult> {
    return this.withArtifactLock(id, () => this.generateLocked(id, input, onProgress));
  }

  private async generateLocked(
    id: string,
    input: GenerateApplicationInput,
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<GenerateApplicationResult> {
    const { db, config } = this.deps;
    const row = this.requireRow(id);
    const plan = applicationRepo.parseJsonOrNull<TailoringPlan>(row.tailoringPlanJson);
    if (!plan) {
      throw new HttpError(400, 'Aprove um plano de revisão antes de gerar o currículo.');
    }

    const sectionOrder = plan.sectionOrder?.length ? plan.sectionOrder : getDefaultSectionOrder(db);
    const tailoredData = buildResumeDataFromPlan(getFullProfile(db), plan);
    const planHash = applicationRepo.planHash(row.tailoringPlanJson);
    // An explicit layout wins; otherwise Normal, switching to Compacto past one page.
    const fixed = input.densityPreset;
    let densityPreset: DensityPreset = fixed ?? 'normal';
    onProgress?.({ stage: 'preparing', densityPreset, message: 'Preparando a revisão aprovada…' });

    let rendered = await this.renderDocuments(
      tailoredData,
      densityPreset,
      sectionOrder,
      onProgress
    );
    // The real PDF page count decides; without one (no PDF exporter), the estimate does.
    const pages = rendered.pdf?.pageCount ?? estimateResumePages(tailoredData, densityPreset);
    if (!fixed && pages > 1) {
      densityPreset = 'compact';
      onProgress?.({
        stage: 'rendering',
        densityPreset,
        message: 'Passou de 1 página: gerando no layout compacto…'
      });
      rendered = await this.renderDocuments(tailoredData, densityPreset, sectionOrder, onProgress);
    }

    const { docx, pdf } = rendered;
    const exportId = crypto.randomUUID();
    const docxPath = await persistResumeArtifact(config.artifactsDir, exportId, 'docx', docx);
    let pdfPath: string | null = null;
    const pageCount = pdf?.pageCount ?? null;
    const pdfExportError = pdf
      ? null
      : 'O PDF desta revisão ficou indisponível. Você pode baixar o Word ou tentar gerar novamente.';
    if (pdf) {
      try {
        pdfPath = await persistResumeArtifact(config.artifactsDir, exportId, 'pdf', pdf.buffer);
      } catch (error) {
        await deleteArtifact(docxPath);
        throw error;
      }
    }

    let application: ApplicationDetail;
    try {
      const updated = applicationRepo.updateById(db, id, {
        tailoredDataJson: JSON.stringify(tailoredData),
        docxPath,
        docxPlanHash: planHash,
        pdfExportError,
        ...(pdfPath ? { pdfPath, pdfPlanHash: planHash, pageCount } : {}),
        densityPreset,
        status: 'generated',
        updatedAt: new Date().toISOString()
      });
      if (!updated) throw new HttpError(404, 'Candidatura não encontrada');
      application = applicationRepo.toDetail(updated);
    } catch (error) {
      await Promise.all([deleteArtifact(docxPath), deleteArtifact(pdfPath)]);
      throw error;
    }

    await Promise.all([deleteArtifact(row.docxPath), pdfPath ? deleteArtifact(row.pdfPath) : null]);
    return {
      application,
      finalEvent: {
        stage: 'completed',
        densityPreset,
        pageCount: pageCount ?? undefined,
        message: pdfPath ? 'Currículo Word e PDF prontos.' : 'Currículo Word pronto.',
        application
      }
    };
  }

  /** Renders the Word file in one layout and converts it to PDF; a failed PDF is null. */
  private async renderDocuments(
    data: TailoredResumeData,
    densityPreset: DensityPreset,
    sectionOrder: ResumeSectionKey[],
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<{ docx: Buffer; pdf: { buffer: Buffer; pageCount: number | null } | null }> {
    onProgress?.({ stage: 'rendering', densityPreset, message: 'Gerando o documento Word…' });
    const docx = renderResumeDocx(data, densityPreset, sectionOrder);
    try {
      onProgress?.({ stage: 'compiling', densityPreset, message: 'Exportando a prévia em PDF…' });
      const pdf = await (this.deps.pdfExporter ?? exportResumePdf)(docx);
      return { docx, pdf: { buffer: pdf.buffer, pageCount: pdf.pageCount } };
    } catch {
      return { docx, pdf: null };
    }
  }

  async getDocxText(id: string): Promise<{ text: string }> {
    const { buffer } = await this.getDocxDownload(id);
    return { text: extractResumeDocxText(buffer) };
  }

  async getDocxDownload(id: string): Promise<ResumeDownload> {
    const row = this.requireRow(id);
    const buffer = row.docxPath ? await readArtifact(row.docxPath) : null;
    if (!buffer) {
      throw new HttpError(404, 'Documento Word ainda não foi gerado.');
    }
    const fileName = `${sanitizeFilename(`${row.companyName || 'vaga'}-${row.jobTitle}`)}.docx`;
    return { fileName, buffer };
  }

  async getPdfDownload(id: string): Promise<ResumeDownload> {
    const row = applicationRepo.findById(this.deps.db, id);
    if (!row || !row.pdfPath) {
      throw new HttpError(404, 'PDF ainda não foi gerado.');
    }

    const buffer = await readArtifact(row.pdfPath);
    if (!buffer) {
      throw new HttpError(404, 'Arquivo PDF não encontrado em disco.');
    }

    const fileName = `${sanitizeFilename(`${row.companyName || 'vaga'}-${row.jobTitle}`)}.pdf`;
    return { fileName, buffer };
  }
}
