export { AiService, type AiServiceOptions } from './ai-service.js';
export type {
  AiClient,
  ChatEditContext,
  ChatEditResult,
  ChatQuestionResult,
  ChatTurnContext,
  PromptInstructionSkill,
  ProposeTailoringInput,
  ResumeSizeTarget
} from './ai-client.js';
export {
  DEFAULT_AI_REQUEST_POLICY,
  type AiRequestPolicy,
  type AiRequestPolicyOverrides
} from './request-policy.js';
export type { AiCallUsage, RetryReason } from './ai-usage.js';
export {
  containsEquivalentTerm,
  containsTerm,
  expandKnownTerms,
  patchGroundedText,
  profileEvidence,
  projectProfile,
  recordEvidence,
  type Evidence,
  type ProjectedProfile,
  type RewriteRejection,
  type TextPatchInput
} from './evidence-guard.js';
export {
  applyPlanPatch,
  basePlan,
  diagnosedProposalSchema,
  fitSchema,
  planPatchSchema,
  proposalSchema,
  type PlanPatch
} from './plan-patcher.js';
export {
  groundImportedProfile,
  importedProfileSchema,
  type ImportedProfile,
  type RawImportedProfile
} from './imported-profile.js';
export { candidateAnswers, withAnswerEvidence, type CandidateAnswer } from './candidate-answers.js';
export { bulletSuggestions, checkBulletSuggestions } from './bullet-suggestions.js';
export {
  evidenceQuestionsSchema,
  unsupportedSuggestionNumbers,
  validateEvidenceQuestions,
  validateEvidenceSuggestion,
  type RawEvidenceQuestion
} from './evidence-questions.js';
export {
  analyzeJobPrompt,
  assessFitPrompt,
  evidenceQuestionsPrompt,
  improveBulletsPrompt,
  importProfilePrompt,
  polishEvidenceAnswerPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt,
  rejectedRewritesFeedback
} from './prompts.js';
export {
  evaluateFit,
  evaluateRequirements,
  filterResumeGaps,
  jobRequirements,
  splitJobConditions,
  type JobRequirement,
  type RawRequirementAssessment
} from './requirement-scoring.js';
