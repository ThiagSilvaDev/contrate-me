import OpenAI from 'openai';
import { z, ZodError } from 'zod';
import {
  JobAnalysisSchema,
  MAX_JOB_TEXT_LENGTH,
  MODEL_INFO,
  NO_REFINEMENT_CHANGES_NOTE,
  PROVIDER_LABELS,
  applyResumeEdits,
  stepModel,
  normalizeLookupKey,
  fitFromPlan,
  planContentSize,
  planFitFields,
  planHeadline,
  resolveProposalText,
  resumeWordBudget,
  withPlanHeadline,
  type AiProvider,
  type AiStep,
  type ChatReference,
  type ChatRole,
  type ModelChoice,
  type DensityPreset,
  type EvidenceQuestion,
  type EvidenceSuggestion,
  type StepModel,
  type FitAssessment,
  type FullProfile,
  type JobAnalysis,
  type RequirementFocus,
  type TailoringPlan,
  type TargetPages
} from '@contrate-me/shared';
import { countRejections, tokenUsage, type AiCallUsage, type RetryReason } from './ai-usage.js';
import {
  candidateAnswers,
  candidateAnswersField,
  groundAnswers,
  withAnswerEvidence,
  type CandidateAnswer
} from './candidate-answers.js';
import {
  projectProfile,
  type Evidence,
  type ProjectedProfile,
  type RewriteRejection
} from './evidence-guard.js';
import {
  applyPlanPatch,
  basePlan,
  diagnosedProposalSchema,
  fitSchema,
  planPatchSchema,
  proposalSchema,
  type PlanPatch
} from './plan-patcher.js';
import { HttpError } from '../../lib/http-error.js';
import { InvalidAiResponseError } from '../../lib/user-error.js';
import { requestSignal } from './request-signal.js';
import {
  evidenceQuestionsSchema,
  evidenceSuggestionSchema,
  unsupportedSuggestionNumbers,
  validateEvidenceQuestions,
  validateEvidenceSuggestion
} from './evidence-questions.js';
import {
  CHAT_EDIT_ACTIONS,
  chatEditPrompt,
  chatQuestionPrompt,
  analyzeJobPrompt,
  assessFitPrompt,
  noChatChangesFeedback,
  evidenceQuestionsPrompt,
  noRefinementChangesFeedback,
  polishEvidenceAnswerPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt,
  refineTailoringPrompt,
  rejectedRewritesFeedback
} from './prompts.js';
import {
  evaluateFit,
  evaluateRequirements,
  jobRequirements,
  splitJobConditions
} from './requirement-scoring.js';
import { profileTimeline, timelineEvidence } from './timeline.js';

const DISCARDED_REWRITES_NOTE =
  'Algumas reescritas foram mantidas como estavam por falta de evidência no perfil.';

/**
 * Job terms a rewrite may use only when its cited evidence already has them.
 * Analyses stored before `technologies` existed lack that field.
 */
function jobTerms({ keywords, technologies = [] }: JobAnalysis): string[] {
  return [...keywords, ...technologies];
}

/** Terms worth a years-of-experience figure: the job's and the profile's own skills. */
function timelineTerms(profile: ProjectedProfile, jobAnalysis: JobAnalysis): string[] {
  return [
    ...jobTerms(jobAnalysis),
    ...profile.skillCategories.flatMap(({ skills }) => skills),
    ...profile.projects.flatMap(({ techStack }) => techStack)
  ];
}

export interface ResumeSizeTarget {
  targetPages: TargetPages;
  densityPreset: DensityPreset;
}

/** A user's writing preference (tone, emphasis, format), imported from a SKILL.md. */
export interface PromptInstructionSkill {
  name: string;
  body: string;
}

/** Skills only reach the payload when there are any, so prompts without them stay unchanged. */
function instructionSkillsField(instructionSkills: PromptInstructionSkill[]) {
  return instructionSkills.length ? { instructionSkills } : {};
}

/** Current size of a plan and, when there is a target, its word budget. */
function resumeSize(plan: TailoringPlan, target?: ResumeSizeTarget) {
  const { words, bullets } = planContentSize(plan);
  return {
    estimatedWords: words,
    includedBullets: bullets,
    ...(target?.targetPages
      ? {
          targetPages: target.targetPages,
          wordBudget: resumeWordBudget(target.targetPages, target.densityPreset)
        }
      : {})
  };
}

/** The plan's content, to tell whether a patch changed it: explanations and sources do not count. */
function comparable(plan: TailoringPlan): string {
  return JSON.stringify(plan, (key, value: unknown) =>
    key === 'reason' || key === 'evidenceIds' ? undefined : value
  );
}

/** Ids of the items a patch proposes new text for. */
function proposedIds(patch: PlanPatch): Set<string> {
  return new Set([
    ...(patch.summary?.proposed ? ['summary'] : []),
    ...(patch.headline?.proposed ? ['headline'] : []),
    ...[...patch.experiences, ...patch.projects].flatMap(({ bullets }) =>
      bullets.filter(({ proposed }) => proposed).map(({ id }) => id)
    )
  ]);
}

/**
 * The initial proposal starts from the base plan and never changes the education,
 * certification and language selections.
 */
function initialProposal(
  profile: FullProfile,
  projected: ProjectedProfile,
  keywords: string[],
  timelineItems: Evidence[],
  answers: CandidateAnswer[] = []
) {
  const { profile: masterProfile, general } = withAnswerEvidence(projected, answers);
  const timeline = [...timelineItems, ...general];
  const apply = (plan: TailoringPlan, patch: PlanPatch, rejections?: RewriteRejection[]) =>
    applyPlanPatch(
      plan,
      {
        ...patch,
        selectedEducationIds: undefined,
        selectedCertificationIds: undefined,
        selectedLanguageIds: undefined
      },
      masterProfile,
      keywords,
      rejections,
      timeline
    );
  return {
    /** Asks for a corrected patch when the guard discarded some of its rewrites. */
    feedback(patch: PlanPatch): RetryFeedback | undefined {
      const rejections: RewriteRejection[] = [];
      apply(basePlan(profile), patch, rejections);
      return rejections.length ? rejectedRewrites(rejections) : undefined;
    },
    /** A corrected patch applies over the first attempt, keeping its accepted changes. */
    build(patch: PlanPatch, previous?: PlanPatch): TailoringPlan {
      const start = previous ? apply(basePlan(profile), previous) : basePlan(profile);
      return apply(start, patch);
    }
  };
}

/** The plan as the model sees it: effective texts, inclusions, order and selections. */
function currentPlanPayload(plan: TailoringPlan, masterProfile: ProjectedProfile) {
  const text = (item: TailoringPlan['summary']) => ({
    included: item.included,
    decision: item.decision,
    text: resolveProposalText(item)
  });
  const record = ({
    id,
    included,
    bullets
  }: TailoringPlan['experiences'][number] | TailoringPlan['projects'][number]) => ({
    id,
    included,
    bullets: bullets.map((bullet) => ({ id: bullet.id, ...text(bullet) }))
  });
  return {
    headline: text(planHeadline(plan, masterProfile.basics)),
    summary: text(plan.summary),
    experiences: plan.experiences.map(record),
    projects: plan.projects.map(record),
    skillCategories: plan.skillCategories.map(({ id, included, finalSkills }) => ({
      id,
      included,
      finalSkills
    })),
    selectedEducationIds: plan.selectedEducationIds,
    selectedCertificationIds: plan.selectedCertificationIds,
    selectedLanguageIds: plan.selectedLanguageIds,
    ...(plan.sectionOrder?.length ? { sectionOrder: plan.sectionOrder } : {})
  };
}

const chatEditSchema = planPatchSchema.extend({
  action: z.enum(CHAT_EDIT_ACTIONS),
  reply: z.string().trim().min(1),
  answers: z
    .array(z.object({ questionId: z.string(), answer: z.string().trim().min(1) }))
    .default([]),
  focus: z
    .array(
      z.object({
        requirementId: z.string(),
        focus: z.enum(['highlight', 'normal', 'ignore'])
      })
    )
    .default([])
});

const chatQuestionSchema = z.object({
  reply: z.string().trim().min(1),
  suggestedEdit: z.string().trim().nullish()
});

/** Everything one chat turn needs; the plan is null before the first draft. */
export interface ChatTurnContext {
  profile: FullProfile;
  jobAnalysis: JobAnalysis;
  fit: FitAssessment | null;
  plan: TailoringPlan | null;
  questions: EvidenceQuestion[];
  conversation: { role: ChatRole; text: string }[];
  references: ChatReference[];
  message: string;
  size?: ResumeSizeTarget;
  instructionSkills?: PromptInstructionSkill[];
}

export interface ChatEditContext extends ChatTurnContext {
  plan: TailoringPlan;
}

export interface ChatEditResult {
  /** `answer` when the request needs no change or cannot be met. */
  action: (typeof CHAT_EDIT_ACTIONS)[number];
  reply: string;
  /** Set only for an edit that changed the plan. */
  plan?: TailoringPlan;
  /** Rewrites the evidence guard kept as they were. */
  rejections: RewriteRejection[];
  answers: { questionId: string; answer: string }[];
  focus: Record<string, RequirementFocus>;
}

export interface ChatQuestionResult {
  reply: string;
  /** A résumé change the user asked for, to offer as a separate edit. */
  suggestedEdit?: string;
}

export interface DeepSeekClientInterface {
  analyzeJob(rawJobText: string, model: ModelChoice): Promise<JobAnalysis>;
  /** Diagnoses each job requirement against the profile, without rewriting the resume. */
  assessFit(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    model: ModelChoice
  ): Promise<FitAssessment>;
  /**
   * Questions whose answers could add evidence the profile lacks for this job.
   * Only questions that reference existing ids survive.
   */
  askEvidenceQuestions(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    fit: FitAssessment,
    model: ModelChoice
  ): Promise<EvidenceQuestion[]>;
  /**
   * Polishes the user's answer into a bullet or a skill suggestion (or "none").
   * Only facts from the answer are allowed; the user reviews it before saving.
   */
  polishEvidenceAnswer(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    question: EvidenceQuestion,
    answer: string,
    fit: FitAssessment | null,
    model: ModelChoice
  ): Promise<EvidenceSuggestion>;
  /** With `fit`, the proposal reuses that diagnosis and the user's focus choices. */
  proposeTailoring(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    model: ModelChoice,
    fit?: FitAssessment,
    size?: ResumeSizeTarget,
    instructionSkills?: PromptInstructionSkill[],
    answers?: CandidateAnswer[]
  ): Promise<TailoringPlan>;
  /** Carries out a résumé change asked in the chat: the reply and the patched plan. */
  chatEdit(input: ChatEditContext, model: ModelChoice): Promise<ChatEditResult>;
  /** Answers a question in the chat; it never changes anything. */
  chatQuestion(input: ChatTurnContext, model: ModelChoice): Promise<ChatQuestionResult>;
  refineTailoring(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    currentPlan: TailoringPlan,
    userInstruction: string,
    model: ModelChoice,
    fit?: FitAssessment,
    requirementIds?: string[],
    size?: ResumeSizeTarget,
    instructionSkills?: PromptInstructionSkill[]
  ): Promise<TailoringPlan>;
}

export function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

/** Output budget: thinking spends tokens before the answer. Doubled to retry a truncated answer. */
const MAX_TOKENS = { thinking: 16384, direct: 8192 } as const;
/** OpenAI counts thinking against this cap and suggests reserving at least 25k for it. */
const OPENAI_MAX_TOKENS = 32768;

const API_KEY_ENV: Readonly<Record<AiProvider, string>> = {
  deepseek: 'DEEPSEEK_API_KEY',
  openai: 'OPENAI_API_KEY'
};

type CompletionRequest = Omit<
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  'reasoning_effort'
> & {
  /** DeepSeek only. */
  thinking?: { type: 'enabled' | 'disabled' };
  reasoning_effort?: Exclude<ModelChoice['reasoning'], 'off'>;
};

/**
 * One JSON-mode request. OpenAI always thinks, so it only gets the effort and its
 * own output cap: it takes neither `thinking` nor sampling settings. DeepSeek's thinking mode is a request parameter and
 * ignores sampling settings, so temperature is only sent with thinking off.
 * The schema is still validated locally in both modes.
 */
export function completionRequest(
  { model, reasoning }: StepModel,
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  doubleBudget: boolean
): CompletionRequest {
  if (MODEL_INFO[model].provider === 'openai') {
    return {
      model,
      messages,
      max_completion_tokens: doubleBudget ? OPENAI_MAX_TOKENS * 2 : OPENAI_MAX_TOKENS,
      response_format: { type: 'json_object' },
      ...(reasoning === 'off' ? {} : { reasoning_effort: reasoning })
    };
  }
  const thinking = reasoning !== 'off';
  const budget = thinking ? MAX_TOKENS.thinking : MAX_TOKENS.direct;
  return {
    model,
    messages,
    max_tokens: doubleBudget ? budget * 2 : budget,
    response_format: { type: 'json_object' },
    ...(thinking
      ? { thinking: { type: 'enabled' }, reasoning_effort: reasoning }
      : { thinking: { type: 'disabled' }, temperature: 0.2 })
  };
}

export interface DeepSeekServiceOptions {
  getApiKey: (provider: AiProvider) => string;
  baseUrls: Readonly<Record<AiProvider, string>>;
  clientFactory?: (apiKey: string, baseUrl: string) => Pick<OpenAI, 'chat'>;
  /** Clock for the reference date sent with assessments; defaults to the system clock. */
  now?: () => Date;
  /** Receives the cost and outcome of every model call. */
  logUsage?: (usage: AiCallUsage) => void;
}

/** Asks for a better version of a valid answer. */
interface RetryFeedback {
  reason: RetryReason;
  /** What the model is told. */
  message: string;
  rejections?: RewriteRejection[];
}

const rejectedRewrites = (rejections: RewriteRejection[]): RetryFeedback => ({
  reason: 'rejected_rewrites',
  message: rejectedRewritesFeedback(rejections),
  rejections
});

/** Runs every AI step on the model the user's choice gives it (`stepModel`). */
export class DeepSeekService implements DeepSeekClientInterface {
  private readonly getApiKey: (provider: AiProvider) => string;
  private readonly baseUrls: Readonly<Record<AiProvider, string>>;
  private readonly clientFactory: (apiKey: string, baseUrl: string) => Pick<OpenAI, 'chat'>;
  private readonly now: () => Date;
  private readonly logUsage: (usage: AiCallUsage) => void;

  constructor(options: DeepSeekServiceOptions) {
    this.getApiKey = options.getApiKey;
    this.baseUrls = options.baseUrls;
    this.now = options.now ?? (() => new Date());
    this.logUsage = options.logUsage ?? (() => {});
    this.clientFactory =
      options.clientFactory ??
      ((apiKey, baseURL) =>
        new OpenAI({
          apiKey,
          baseURL
        }));
  }

  private getClient(provider: AiProvider): Pick<OpenAI, 'chat'> {
    const apiKey = this.getApiKey(provider).trim();
    if (!apiKey) {
      throw new HttpError(
        400,
        `Chave da ${PROVIDER_LABELS[provider]} API não configurada. Defina ${API_KEY_ENV[provider]} no arquivo .env ou na tela de Configurações.`,
        { code: 'MISSING_API_KEY' }
      );
    }
    return this.clientFactory(apiKey, this.baseUrls[provider]);
  }

  private async completeJson<T extends z.ZodTypeAny>(
    step: AiStep,
    modelChoice: ModelChoice,
    systemPrompt: string,
    userPrompt: string,
    schema: T,
    retryFeedback?: (data: z.infer<T>) => RetryFeedback | undefined
  ): Promise<{ data: z.infer<T>; reasoningContent?: string; previous?: z.infer<T> }> {
    const model = stepModel(step, modelChoice);
    const { provider } = MODEL_INFO[model.model];
    const client = this.getClient(provider);
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    let lastError = '';
    let truncated = false;
    // A valid first answer that `retryFeedback` asked to improve.
    let first: { data: z.infer<T>; reasoningContent?: string } | undefined;

    for (let attempt = 0; attempt < 2; attempt++) {
      const startedAt = performance.now();
      // `thinking` and the `max` effort are DeepSeek extensions the SDK types do not know.
      const completion: OpenAI.Chat.Completions.ChatCompletion =
        await client.chat.completions.create(
          completionRequest(
            model,
            messages,
            truncated
          ) as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
          { signal: requestSignal.getStore() }
        );
      const usage: AiCallUsage = {
        step,
        ...model,
        attempt: attempt + 1,
        durationMs: Math.round(performance.now() - startedAt),
        ...tokenUsage(completion.usage)
      };
      const result = completion.choices[0];
      truncated = result?.finish_reason === 'length';
      const choice = result?.message as
        | (OpenAI.Chat.Completions.ChatCompletionMessage & { reasoning_content?: string })
        | undefined;

      const rawContent = choice?.content || '';
      // The retry feedback refers to this answer, so it stays in the conversation.
      // Only the content is sent back: DeepSeek rejects reasoning_content as input.
      const answer = {
        role: 'assistant' as const,
        content: rawContent.trim() ? rawContent : '(empty response)'
      };

      try {
        if (truncated) throw new Error('Truncated response');
        // DeepSeek's JSON mode may answer with blank content; that is retried like bad JSON.
        if (!rawContent.trim()) throw new Error('Empty response');
        const jsonStr = extractJsonString(rawContent);
        const parsed = JSON.parse(jsonStr);
        const validated = schema.parse(parsed);
        const feedback = attempt === 0 ? retryFeedback?.(validated) : undefined;
        if (!feedback) {
          this.logUsage(usage);
          return {
            data: validated,
            reasoningContent: choice?.reasoning_content,
            previous: first?.data
          };
        }
        first = { data: validated, reasoningContent: choice?.reasoning_content };
        messages.push(answer, { role: 'user', content: feedback.message });
        this.logUsage({
          ...usage,
          retryReason: feedback.reason,
          ...(feedback.rejections ? { rejections: countRejections(feedback.rejections) } : {})
        });
      } catch (err) {
        // lastError goes to the error (pt-BR); modelError is the English feedback for the model.
        let modelError: string;
        let retryReason: RetryReason;
        if (truncated) {
          retryReason = 'truncated';
          lastError = 'Resposta truncada';
          modelError = 'truncated response';
        } else if (!rawContent.trim()) {
          retryReason = 'empty';
          lastError = 'A resposta veio vazia';
          modelError = 'the response was empty';
        } else if (err instanceof ZodError) {
          const issues = (root: string) =>
            err.issues.map(({ path, code }) => `${path.join('.') || root} (${code})`).join(', ');
          retryReason = 'schema';
          lastError = issues('resposta');
          modelError = issues('response');
        } else {
          retryReason = 'invalid_json';
          lastError = 'O conteúdo não é um objeto JSON válido';
          modelError = 'the content is not a valid JSON object';
        }
        this.logUsage({
          ...usage,
          retryReason,
          ...(retryReason === 'schema' ? { schemaIssues: modelError } : {})
        });
        messages.push(answer, {
          role: 'user',
          content: truncated
            ? 'The previous response was truncated. Redo the task returning only the minimum needed (only the items that actually change) and shorter texts, in the requested JSON format.'
            : `The previous response failed validation: ${modelError}. Fix it and return only the valid JSON object in the requested format, using the data provided.`
        });
      }
    }

    // The improvement retry failed: the first valid answer still stands.
    if (first) return first;
    throw new InvalidAiResponseError(
      `${PROVIDER_LABELS[provider]} não retornou JSON válido após retry: ${lastError}`
    );
  }

  /** Citable years of experience, from the same projected profile the guard checks. */
  private timelineEvidence(masterProfile: ProjectedProfile, jobAnalysis: JobAnalysis): Evidence[] {
    return timelineEvidence(masterProfile, this.now(), timelineTerms(masterProfile, jobAnalysis));
  }

  async analyzeJob(rawJobText: string, model: ModelChoice): Promise<JobAnalysis> {
    const { data } = await this.completeJson(
      'analyzeJob',
      model,
      analyzeJobPrompt,
      JSON.stringify({ jobDescription: rawJobText.slice(0, MAX_JOB_TEXT_LENGTH) }),
      JobAnalysisSchema
    );
    // Conditions the prompt left among the requirements move to eligibility.
    const mustHave = splitJobConditions(data.mustHaveRequirements);
    const niceToHave = splitJobConditions(data.niceToHaveRequirements);
    const eligibility = new Map<string, string>();
    for (const condition of [
      ...data.eligibility.map((condition) => condition.trim()).filter(Boolean),
      ...mustHave.conditions,
      ...niceToHave.conditions
    ]) {
      const key = normalizeLookupKey(condition);
      if (!eligibility.has(key)) eligibility.set(key, condition);
    }
    return {
      ...data,
      mustHaveRequirements: mustHave.requirements,
      niceToHaveRequirements: niceToHave.requirements,
      eligibility: [...eligibility.values()]
    };
  }

  async assessFit(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    model: ModelChoice
  ): Promise<FitAssessment> {
    const masterProfile = projectProfile(profile);
    const requirements = jobRequirements(jobAnalysis);
    const timeline = this.timelineEvidence(masterProfile, jobAnalysis);
    // Payload order in every step: profile first (shared cache prefix across calls),
    // job data next, and the most task-specific fields last.
    const { data, reasoningContent } = await this.completeJson(
      'assessFit',
      model,
      assessFitPrompt,
      JSON.stringify({
        masterProfile,
        timeline: profileTimeline(profile, this.now()),
        jobAnalysis,
        timelineEvidence: timeline,
        requirements
      }),
      fitSchema
    );
    return {
      ...evaluateFit(requirements, data.assessments, masterProfile, { timeline }),
      strategySummary: data.strategySummary,
      reasoningContent,
      assessedAt: new Date().toISOString()
    };
  }

  async askEvidenceQuestions(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    fit: FitAssessment,
    model: ModelChoice
  ): Promise<EvidenceQuestion[]> {
    const masterProfile = projectProfile(profile);
    const requirements = fit.requirements.map(
      ({ id, text, priority, status, evidenceIds, focus, note }) => ({
        id,
        text,
        priority,
        status,
        evidenceIds,
        focus,
        note
      })
    );
    const { data } = await this.completeJson(
      'askEvidenceQuestions',
      model,
      evidenceQuestionsPrompt,
      JSON.stringify({ masterProfile, jobAnalysis, requirements }),
      evidenceQuestionsSchema
    );
    return validateEvidenceQuestions(data.questions, masterProfile, fit.requirements);
  }

  async polishEvidenceAnswer(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    question: EvidenceQuestion,
    answer: string,
    fit: FitAssessment | null,
    model: ModelChoice
  ): Promise<EvidenceSuggestion> {
    const requirement = fit?.requirements.find(({ id }) => id === question.requirementId);
    const records = [
      ...profile.experiences.map(({ id, role, company, bullets }) => ({
        id,
        label: [role, company].filter(Boolean).join(' · '),
        bullets: bullets.map(({ content }) => content)
      })),
      ...profile.projects.map(({ id, name, roleOrContext, bullets }) => ({
        id,
        label: [name, roleOrContext].filter(Boolean).join(' · '),
        bullets: bullets.map(({ content }) => content)
      }))
    ];
    const recordText = (id: string | undefined) => {
      const record = records.find((item) => item.id === id);
      return record ? [record.label, ...record.bullets] : [];
    };
    const { data } = await this.completeJson(
      'polishEvidenceAnswer',
      model,
      polishEvidenceAnswerPrompt,
      JSON.stringify({
        question: {
          text: question.question,
          why: question.why,
          requirementId: question.requirementId,
          recordId: question.recordId
        },
        answer,
        requirement: requirement
          ? { text: requirement.text, priority: requirement.priority, status: requirement.status }
          : undefined,
        records,
        skillCategories: profile.skillCategories.map(({ id, name, skills }) => ({
          id,
          name,
          skills
        })),
        jobAnalysis
      }),
      evidenceSuggestionSchema,
      // Numbers are the easiest facts to invent; ask once for a text without them.
      (raw) => {
        const extra = unsupportedSuggestionNumbers(raw.text, [answer, ...recordText(raw.recordId)]);
        return extra.length
          ? {
              reason: 'unsupported_numbers',
              message: `The text uses numbers the answer does not state (${extra.join(', ')}). Rewrite it using only numbers written in the answer, in the same JSON format.`
            }
          : undefined;
      }
    );
    return validateEvidenceSuggestion(data, question, profile, this.now().toISOString());
  }

  async proposeTailoring(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    model: ModelChoice,
    fit?: FitAssessment,
    size?: ResumeSizeTarget,
    instructionSkills: PromptInstructionSkill[] = [],
    answers: CandidateAnswer[] = []
  ): Promise<TailoringPlan> {
    if (fit) {
      return this.proposeFromFit(
        profile,
        jobAnalysis,
        model,
        fit,
        size,
        instructionSkills,
        answers
      );
    }
    const masterProfile = projectProfile(profile);
    const requirements = jobRequirements(jobAnalysis);
    const timeline = this.timelineEvidence(masterProfile, jobAnalysis);
    const proposal = initialProposal(
      profile,
      masterProfile,
      jobTerms(jobAnalysis),
      timeline,
      answers
    );
    const { data, reasoningContent, previous } = await this.completeJson(
      'proposeTailoring',
      model,
      proposeTailoringPrompt,
      JSON.stringify({
        masterProfile,
        timeline: profileTimeline(profile, this.now()),
        jobAnalysis,
        timelineEvidence: timeline,
        requirements,
        resumeSize: resumeSize(basePlan(profile), size),
        ...instructionSkillsField(instructionSkills),
        ...candidateAnswersField(answers)
      }),
      proposalSchema,
      (patch) => proposal.feedback(patch)
    );
    const plan = proposal.build(data, previous);
    return {
      ...plan,
      ...evaluateRequirements(requirements, data.assessments, masterProfile, timeline),
      strategySummary: data.strategySummary,
      reasoningContent
    };
  }

  private async proposeFromFit(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    model: ModelChoice,
    fit: FitAssessment,
    size?: ResumeSizeTarget,
    instructionSkills: PromptInstructionSkill[] = [],
    answers: CandidateAnswer[] = []
  ): Promise<TailoringPlan> {
    const masterProfile = projectProfile(profile);
    const requirements = fit.requirements.map(
      ({ id, text, priority, status, evidenceIds, focus }) => ({
        id,
        text,
        priority,
        status,
        evidenceIds,
        focus
      })
    );
    const timeline = this.timelineEvidence(masterProfile, jobAnalysis);
    const proposal = initialProposal(
      profile,
      masterProfile,
      jobTerms(jobAnalysis),
      timeline,
      answers
    );
    const { data, reasoningContent, previous } = await this.completeJson(
      'proposeTailoring',
      model,
      proposeFromFitPrompt,
      JSON.stringify({
        masterProfile,
        jobAnalysis,
        timelineEvidence: timeline,
        requirements,
        resumeSize: resumeSize(basePlan(profile), size),
        ...instructionSkillsField(instructionSkills),
        ...candidateAnswersField(answers)
      }),
      diagnosedProposalSchema,
      (patch) => proposal.feedback(patch)
    );
    const plan = proposal.build(data, previous);
    const fields = planFitFields(fit);
    return {
      ...plan,
      ...fields,
      strategySummary:
        data.strategySummary?.trim() || previous?.strategySummary?.trim() || fields.strategySummary,
      reasoningContent: reasoningContent ?? fit.reasoningContent
    };
  }

  /** What both chat steps see: the facts, the diagnosis, the plan and the conversation. */
  private chatPayload(input: ChatTurnContext) {
    const { profile, jobAnalysis, fit, questions } = input;
    const currentPlan = input.plan ? withPlanHeadline(input.plan, profile.basics) : null;
    const projected = projectProfile(applyResumeEdits(profile, currentPlan?.resumeEdits));
    const timeline = this.timelineEvidence(projected, jobAnalysis);
    const requirements = fit?.requirements.map(
      ({ id, text, priority, status, evidenceIds, focus, note }) => ({
        id,
        text,
        priority,
        status,
        evidenceIds,
        focus,
        note
      })
    );
    const payload = {
      masterProfile: projected,
      jobAnalysis,
      timelineEvidence: timeline,
      ...(requirements ? { requirements } : {}),
      ...(questions.length
        ? {
            evidenceQuestions: questions.map(({ id, question, answer }) => ({
              id,
              question,
              answer
            }))
          }
        : {}),
      ...candidateAnswersField(candidateAnswers(questions)),
      ...(currentPlan
        ? {
            currentPlan: currentPlanPayload(currentPlan, projected),
            resumeSize: resumeSize(currentPlan, input.size)
          }
        : {}),
      ...instructionSkillsField(input.instructionSkills ?? []),
      conversation: input.conversation,
      ...(input.references.length ? { references: input.references } : {}),
      userMessage: input.message
    };
    return { payload, projected, timeline };
  }

  async chatEdit(input: ChatEditContext, model: ModelChoice): Promise<ChatEditResult> {
    const { profile, jobAnalysis, questions } = input;
    const currentPlan = withPlanHeadline(input.plan, profile.basics);
    const { payload, projected, timeline } = this.chatPayload(input);
    const guard = (fresh: { questionId: string; answer: string }[]) => {
      const { profile: guarded, general } = withAnswerEvidence(
        projected,
        candidateAnswers(questions, fresh)
      );
      return (plan: TailoringPlan, patch: PlanPatch, rejections?: RewriteRejection[]) =>
        applyPlanPatch(plan, patch, guarded, jobTerms(jobAnalysis), rejections, [
          ...timeline,
          ...general
        ]);
    };
    const original = comparable(currentPlan);

    const { data, previous } = await this.completeJson(
      'chatEdit',
      model,
      chatEditPrompt,
      JSON.stringify(payload),
      chatEditSchema,
      (turn) => {
        if (turn.action !== 'edit') return undefined;
        const rejections: RewriteRejection[] = [];
        const fresh = groundAnswers(turn.answers, input.message);
        const changed = comparable(guard(fresh)(currentPlan, turn, rejections)) !== original;
        if (rejections.length) return rejectedRewrites(rejections);
        return changed ? undefined : { reason: 'no_changes', message: noChatChangesFeedback };
      }
    );

    const focus = Object.fromEntries(
      data.focus.map(({ requirementId, focus: value }) => [requirementId, value])
    );
    // Only the user's own words become evidence (and get stored as answers).
    const answers = groundAnswers([...(previous?.answers ?? []), ...data.answers], input.message);
    if (data.action === 'answer') {
      return { action: 'answer', reply: data.reply, rejections: [], answers, focus };
    }

    const apply = guard(answers);
    // A corrected answer applies over the first one, keeping its accepted changes.
    const firstRejections: RewriteRejection[] = [];
    const start =
      previous?.action === 'edit' ? apply(currentPlan, previous, firstRejections) : currentPlan;
    const rejections: RewriteRejection[] = [];
    const next = apply(start, data, rejections);
    const retried = proposedIds(data);
    const changed = comparable(next) !== original;
    return {
      action: 'edit',
      reply: data.reply,
      ...(changed ? { plan: next } : {}),
      rejections: [...firstRejections.filter(({ id }) => !retried.has(id)), ...rejections],
      answers,
      focus
    };
  }

  async chatQuestion(input: ChatTurnContext, model: ModelChoice): Promise<ChatQuestionResult> {
    const { data } = await this.completeJson(
      'chatQuestion',
      model,
      chatQuestionPrompt,
      JSON.stringify(this.chatPayload({ ...input, instructionSkills: [] }).payload),
      chatQuestionSchema
    );
    return {
      reply: data.reply,
      // Before the first draft there is nothing to edit.
      ...(data.suggestedEdit && input.plan ? { suggestedEdit: data.suggestedEdit } : {})
    };
  }

  /**
   * Patches the current plan from a user instruction. The diagnosis is read-only
   * context here: rewording the resume never changes what the profile proves.
   */
  async refineTailoring(
    profile: FullProfile,
    jobAnalysis: JobAnalysis,
    storedPlan: TailoringPlan,
    userInstruction: string,
    model: ModelChoice,
    fit?: FitAssessment,
    requirementIds: string[] = [],
    size?: ResumeSizeTarget,
    instructionSkills: PromptInstructionSkill[] = []
  ): Promise<TailoringPlan> {
    // Plans stored before the headline proposal get their headline item first.
    const currentPlan = withPlanHeadline(storedPlan, profile.basics);
    // Edits made for this application (role, company, dates…) are the facts this résumé states.
    const masterProfile = projectProfile(applyResumeEdits(profile, currentPlan.resumeEdits));
    const requirements = (
      fit?.requirements ??
      fitFromPlan(currentPlan)?.requirements ??
      jobRequirements(jobAnalysis).map((req) => ({
        ...req,
        status: 'missing' as const,
        evidenceIds: []
      }))
    ).map(({ id, text, priority, status, evidenceIds }) => ({
      id,
      text,
      priority,
      status,
      evidenceIds
    }));
    const targetRequirementIds = requirements
      .filter(({ id }) => requirementIds.includes(id))
      .map(({ id }) => id);
    const timeline = this.timelineEvidence(masterProfile, jobAnalysis);
    const applyPatch = (plan: TailoringPlan, patch: PlanPatch, rejections?: RewriteRejection[]) =>
      applyPlanPatch(plan, patch, masterProfile, jobTerms(jobAnalysis), rejections, timeline);
    const original = comparable(currentPlan);

    const { data, reasoningContent, previous } = await this.completeJson(
      'refineTailoring',
      model,
      refineTailoringPrompt,
      JSON.stringify({
        masterProfile,
        jobAnalysis,
        timelineEvidence: timeline,
        requirements,
        ...(targetRequirementIds.length ? { targetRequirementIds } : {}),
        currentPlan: currentPlanPayload(currentPlan, masterProfile),
        resumeSize: resumeSize(currentPlan, size),
        ...instructionSkillsField(instructionSkills),
        userInstruction
      }),
      planPatchSchema,
      (patch) => {
        const rejections: RewriteRejection[] = [];
        const changed = comparable(applyPatch(currentPlan, patch, rejections)) !== original;
        if (rejections.length) return rejectedRewrites(rejections);
        return changed ? undefined : { reason: 'no_changes', message: noRefinementChangesFeedback };
      }
    );

    // A corrected answer applies over the first one, keeping its accepted changes.
    const firstRejections: RewriteRejection[] = [];
    const start = previous ? applyPatch(currentPlan, previous, firstRejections) : currentPlan;
    const rejections: RewriteRejection[] = [];
    const next = applyPatch(start, data, rejections);
    const retried = proposedIds(data);
    const discarded = new Set(
      [...firstRejections.filter(({ id }) => !retried.has(id)), ...rejections].map(({ id }) => id)
    );
    const changed = comparable(next) !== original;
    const note =
      data.refinementNote?.trim() ||
      previous?.refinementNote?.trim() ||
      'Alterações aplicadas ao plano.';
    return {
      ...(changed ? next : currentPlan),
      reasoningContent: changed ? reasoningContent : currentPlan.reasoningContent,
      refinementHistory: [
        ...currentPlan.refinementHistory,
        {
          instruction: userInstruction,
          appliedAt: new Date().toISOString(),
          note: changed
            ? discarded.size
              ? `${note} ${DISCARDED_REWRITES_NOTE}`
              : note
            : NO_REFINEMENT_CHANGES_NOTE
        }
      ]
    };
  }
}
