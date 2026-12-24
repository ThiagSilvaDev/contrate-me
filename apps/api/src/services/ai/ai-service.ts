import OpenAI from 'openai';
import { z } from 'zod';
import {
  JobAnalysisSchema,
  MAX_JOB_TEXT_LENGTH,
  applyResumeEdits,
  normalizeLookupKey,
  planFitFields,
  withPlanHeadline,
  type AiProvider,
  type BulletSuggestions,
  type EvidenceQuestion,
  type EvidenceSuggestion,
  type FitAssessment,
  type FullProfile,
  type ImproveBulletsInput,
  type JobAnalysis,
  type ModelChoice,
  type TailoringPlan
} from '@vitfolio/shared';
import type {
  AiClient,
  ChatEditContext,
  ChatEditResult,
  ChatQuestionResult,
  ChatTurnContext,
  ProposeTailoringInput
} from './ai-client.js';
import type { AiCallUsage } from './ai-usage.js';
import {
  bulletSuggestions,
  bulletSuggestionsSchema,
  checkBulletSuggestions,
  styleNotes
} from './bullet-suggestions.js';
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
  evidenceQuestionsSchema,
  evidenceSuggestionSchema,
  unsupportedSuggestionNumbers,
  validateEvidenceQuestions,
  validateEvidenceSuggestion
} from './evidence-questions.js';
import {
  groundImportedProfile,
  importedProfileSchema,
  type ImportedProfile
} from './imported-profile.js';
import {
  JsonCompletion,
  rejectedRewrites,
  type ChatClient,
  type JsonResult,
  type JsonStep,
  type RetryFeedback,
  type StepRunner
} from './json-completion.js';
import {
  comparable,
  currentPlanPayload,
  instructionSkillsField,
  jobTerms,
  proposedIds,
  requirementsPayload,
  resumeSize,
  timelineTerms
} from './payloads.js';
import {
  applyPlanPatch,
  basePlan,
  collectKnownTerms,
  diagnosedProposalSchema,
  fitSchema,
  planPatchSchema,
  proposalSchema,
  type PlanPatch
} from './plan-patcher.js';
import {
  CHAT_EDIT_ACTIONS,
  analyzeJobPrompt,
  assessFitPrompt,
  chatEditPrompt,
  chatQuestionPrompt,
  evidenceQuestionsPrompt,
  improveBulletsPrompt,
  importProfilePrompt,
  noChatChangesFeedback,
  polishEvidenceAnswerPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt,
  rejectedBulletsFeedback
} from './prompts.js';
import { resolveRequestPolicy, type AiRequestPolicyOverrides } from './request-policy.js';
import {
  evaluateFit,
  evaluateRequirements,
  jobRequirements,
  splitJobConditions
} from './requirement-scoring.js';
import { profileTimeline, timelineEvidence } from './timeline.js';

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

export interface AiServiceOptions {
  getApiKey: (provider: AiProvider) => string | Promise<string>;
  baseUrls: Readonly<Record<AiProvider, string>>;
  clientFactory?: (apiKey: string, baseUrl: string) => ChatClient;
  /** Clock for the reference date sent with assessments; defaults to the system clock. */
  now?: () => Date;
  /** Receives the cost and outcome of every model call. */
  logUsage?: (usage: AiCallUsage) => void;
  /** Timeouts, SDK retries and model attempts; see `DEFAULT_AI_REQUEST_POLICY`. */
  requestPolicy?: AiRequestPolicyOverrides;
  /** Throws when the caller has no budget left; runs before each provider request. */
  checkBudget?: () => Promise<unknown>;
  /** Runs a whole step when its caller may start another one. */
  runStep?: StepRunner;
}

/**
 * Runs every AI step on the model the user's choice gives it (`stepModel`), through
 * the provider adapter of that model.
 */
export class AiService implements AiClient {
  private readonly json: JsonCompletion;
  private readonly now: () => Date;

  constructor(options: AiServiceOptions) {
    this.now = options.now ?? (() => new Date());
    this.json = new JsonCompletion({
      getApiKey: options.getApiKey,
      baseUrls: options.baseUrls,
      clientFactory:
        options.clientFactory ?? ((apiKey, baseURL) => new OpenAI({ apiKey, baseURL })),
      logUsage: options.logUsage ?? (() => {}),
      policy: resolveRequestPolicy(options.requestPolicy),
      checkBudget: options.checkBudget,
      runStep: options.runStep
    });
  }

  private completeJson<T extends z.ZodTypeAny>(step: JsonStep<T>): Promise<JsonResult<z.infer<T>>> {
    return this.json.run(step);
  }

  /** Citable years of experience, from the same projected profile the guard checks. */
  private timelineEvidence(masterProfile: ProjectedProfile, jobAnalysis: JobAnalysis): Evidence[] {
    return timelineEvidence(masterProfile, this.now(), timelineTerms(masterProfile, jobAnalysis));
  }

  async importProfile(redactedCvText: string, model: ModelChoice): Promise<ImportedProfile> {
    const { data } = await this.completeJson({
      step: 'importProfile',
      model,
      systemPrompt: importProfilePrompt,
      userPrompt: JSON.stringify({ cvText: redactedCvText }),
      schema: importedProfileSchema,
      longAnswer: true
    });
    return groundImportedProfile(data, redactedCvText);
  }

  async analyzeJob(rawJobText: string, model: ModelChoice): Promise<JobAnalysis> {
    const { data } = await this.completeJson({
      step: 'analyzeJob',
      model,
      systemPrompt: analyzeJobPrompt,
      userPrompt: JSON.stringify({ jobDescription: rawJobText.slice(0, MAX_JOB_TEXT_LENGTH) }),
      schema: JobAnalysisSchema
    });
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
    const { data, reasoningContent } = await this.completeJson({
      step: 'assessFit',
      model,
      systemPrompt: assessFitPrompt,
      userPrompt: JSON.stringify({
        masterProfile,
        timeline: profileTimeline(profile, this.now()),
        jobAnalysis,
        timelineEvidence: timeline,
        requirements
      }),
      schema: fitSchema
    });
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
    const { data } = await this.completeJson({
      step: 'askEvidenceQuestions',
      model,
      systemPrompt: evidenceQuestionsPrompt,
      userPrompt: JSON.stringify({
        masterProfile,
        jobAnalysis,
        requirements: requirementsPayload(fit, { withNote: true })
      }),
      schema: evidenceQuestionsSchema
    });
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
    const { data } = await this.completeJson({
      step: 'polishEvidenceAnswer',
      model,
      systemPrompt: polishEvidenceAnswerPrompt,
      userPrompt: JSON.stringify({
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
      schema: evidenceSuggestionSchema,
      // Numbers are the easiest facts to invent; ask once for a text without them.
      retryFeedback: (raw) => {
        const extra = unsupportedSuggestionNumbers(raw.text, [answer, ...recordText(raw.recordId)]);
        return extra.length
          ? {
              reason: 'unsupported_numbers',
              message: `The text uses numbers the answer does not state (${extra.join(', ')}). Rewrite it using only numbers written in the answer, in the same JSON format.`
            }
          : undefined;
      }
    });
    return validateEvidenceSuggestion(data, question, profile, this.now().toISOString());
  }

  async improveBullets(
    { profile, record, notes, answers }: ImproveBulletsInput & { profile: FullProfile },
    model: ModelChoice
  ): Promise<BulletSuggestions> {
    const facts = { record, notes, answers };
    const knownTerms = collectKnownTerms(projectProfile(profile), []);
    const now = this.now();
    const { data, previous } = await this.completeJson({
      step: 'improveBullets',
      model,
      systemPrompt: improveBulletsPrompt,
      // The profile stays out of the payload: a suggestion may only use this record.
      userPrompt: JSON.stringify({
        record,
        ...(notes ? { notes } : {}),
        ...(answers.length ? { answers } : {})
      }),
      schema: bulletSuggestionsSchema,
      retryFeedback: (raw) => {
        const { suggestions, rejections } = checkBulletSuggestions(raw, facts, knownTerms, now);
        return rejections.length
          ? {
              reason: 'rejected_rewrites',
              message: rejectedBulletsFeedback(rejections, styleNotes(suggestions)),
              rejections
            }
          : undefined;
      }
    });
    return bulletSuggestions(data, previous, facts, knownTerms, now);
  }

  async proposeTailoring(input: ProposeTailoringInput, model: ModelChoice): Promise<TailoringPlan> {
    if (input.fit) return this.proposeFromFit({ ...input, fit: input.fit }, model);
    const { profile, jobAnalysis, size, instructionSkills = [], answers = [] } = input;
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
    const { data, reasoningContent, previous } = await this.completeJson({
      step: 'proposeTailoring',
      model,
      systemPrompt: proposeTailoringPrompt,
      userPrompt: JSON.stringify({
        masterProfile,
        timeline: profileTimeline(profile, this.now()),
        jobAnalysis,
        timelineEvidence: timeline,
        requirements,
        resumeSize: resumeSize(basePlan(profile), size),
        ...instructionSkillsField(instructionSkills),
        ...candidateAnswersField(answers)
      }),
      schema: proposalSchema,
      retryFeedback: (patch) => proposal.feedback(patch)
    });
    const plan = proposal.build(data, previous);
    return {
      ...plan,
      ...evaluateRequirements(requirements, data.assessments, masterProfile, timeline),
      strategySummary: data.strategySummary,
      reasoningContent
    };
  }

  private async proposeFromFit(
    input: ProposeTailoringInput & { fit: FitAssessment },
    model: ModelChoice
  ): Promise<TailoringPlan> {
    const { profile, jobAnalysis, fit, size, instructionSkills = [], answers = [] } = input;
    const masterProfile = projectProfile(profile);
    const timeline = this.timelineEvidence(masterProfile, jobAnalysis);
    const proposal = initialProposal(
      profile,
      masterProfile,
      jobTerms(jobAnalysis),
      timeline,
      answers
    );
    const { data, reasoningContent, previous } = await this.completeJson({
      step: 'proposeTailoring',
      model,
      systemPrompt: proposeFromFitPrompt,
      userPrompt: JSON.stringify({
        masterProfile,
        jobAnalysis,
        timelineEvidence: timeline,
        requirements: requirementsPayload(fit, { withNote: false }),
        resumeSize: resumeSize(basePlan(profile), size),
        ...instructionSkillsField(instructionSkills),
        ...candidateAnswersField(answers)
      }),
      schema: diagnosedProposalSchema,
      retryFeedback: (patch) => proposal.feedback(patch)
    });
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

  /**
   * What both chat steps see: the facts, the diagnosis, the plan and the conversation.
   * Fields go from the most stable to the most volatile, so consecutive turns share
   * the longest possible prefix for the provider's prompt cache: the profile, the job,
   * the diagnosis and the writing preferences rarely change between turns; the
   * answers, the plan and the conversation change on most of them.
   */
  private chatPayload(input: ChatTurnContext) {
    const { profile, jobAnalysis, fit, questions } = input;
    const currentPlan = input.plan ? withPlanHeadline(input.plan, profile.basics) : null;
    const projected = projectProfile(applyResumeEdits(profile, currentPlan?.resumeEdits));
    const timeline = this.timelineEvidence(projected, jobAnalysis);
    const payload = {
      masterProfile: projected,
      jobAnalysis,
      timelineEvidence: timeline,
      ...(fit ? { requirements: requirementsPayload(fit, { withNote: true }) } : {}),
      ...instructionSkillsField(input.instructionSkills ?? []),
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

    const { data, previous } = await this.completeJson({
      step: 'chatEdit',
      model,
      systemPrompt: chatEditPrompt,
      userPrompt: JSON.stringify(payload),
      schema: chatEditSchema,
      retryFeedback: (turn) => {
        if (turn.action !== 'edit') return undefined;
        const rejections: RewriteRejection[] = [];
        const fresh = groundAnswers(turn.answers, input.message);
        const changed = comparable(guard(fresh)(currentPlan, turn, rejections)) !== original;
        if (rejections.length) return rejectedRewrites(rejections);
        return changed ? undefined : { reason: 'no_changes', message: noChatChangesFeedback };
      }
    });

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
    // Questions may be about any text of the résumé, so the full plan stays in the payload.
    const { data } = await this.completeJson({
      step: 'chatQuestion',
      model,
      systemPrompt: chatQuestionPrompt,
      userPrompt: JSON.stringify(this.chatPayload({ ...input, instructionSkills: [] }).payload),
      schema: chatQuestionSchema
    });
    return {
      reply: data.reply,
      // Before the first draft there is nothing to edit.
      ...(data.suggestedEdit && input.plan ? { suggestedEdit: data.suggestedEdit } : {})
    };
  }
}
