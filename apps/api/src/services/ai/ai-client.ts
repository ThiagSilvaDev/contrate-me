import type {
  BulletSuggestions,
  ChatReference,
  ChatRole,
  DensityPreset,
  EvidenceQuestion,
  EvidenceSuggestion,
  FitAssessment,
  FullProfile,
  ImproveBulletsInput,
  JobAnalysis,
  ModelChoice,
  RequirementFocus,
  TailoringPlan,
  TargetPages
} from '@vitfolio/shared';
import type { CandidateAnswer } from './candidate-answers.js';
import type { RewriteRejection } from './evidence-guard.js';
import type { ImportedProfile } from './imported-profile.js';
import type { CHAT_EDIT_ACTIONS } from './prompts.js';

export interface ResumeSizeTarget {
  targetPages: TargetPages;
  densityPreset: DensityPreset;
}

/** A user's writing preference (tone, emphasis, format), imported from a SKILL.md. */
export interface PromptInstructionSkill {
  name: string;
  body: string;
}

/** What a proposal works from. With `fit`, it reuses that diagnosis and the user's focus choices. */
export interface ProposeTailoringInput {
  profile: FullProfile;
  jobAnalysis: JobAnalysis;
  fit?: FitAssessment;
  size?: ResumeSizeTarget;
  instructionSkills?: PromptInstructionSkill[];
  /** The user's answers to evidence questions, usable as evidence. */
  answers?: CandidateAnswer[];
}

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

/**
 * The AI steps the workflows use, independent of the provider that runs each one.
 * `AiService` implements it; tests and `dev/fake-ai.ts` stand in for the providers.
 */
export interface AiClient {
  /**
   * Organizes the text of a CV into profile sections, copying what it says. Takes the text
   * after `redactCv`: contact data never reaches a provider.
   */
  importProfile(redactedCvText: string, model: ModelChoice): Promise<ImportedProfile>;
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
  /**
   * Suggests clearer bullets for one record of the Master Profile, as it is in the editor,
   * from that record and what the person tells about it. The rest of the profile only says
   * which terms need a source.
   */
  improveBullets(
    input: ImproveBulletsInput & { profile: FullProfile },
    model: ModelChoice
  ): Promise<BulletSuggestions>;
  /** The first draft of the résumé plan. */
  proposeTailoring(input: ProposeTailoringInput, model: ModelChoice): Promise<TailoringPlan>;
  /** Carries out a résumé change asked in the chat: the reply and the patched plan. */
  chatEdit(input: ChatEditContext, model: ModelChoice): Promise<ChatEditResult>;
  /** Answers a question in the chat; it never changes anything. */
  chatQuestion(input: ChatTurnContext, model: ModelChoice): Promise<ChatQuestionResult>;
}
