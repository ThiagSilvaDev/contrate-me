export {
  DeepSeekService,
  completionRequest,
  extractJsonString,
  type DeepSeekClientInterface,
  type DeepSeekServiceOptions,
  type ResumeSizeTarget,
  type PromptInstructionSkill
} from './deepseek-client.js';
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
  polishEvidenceAnswerPrompt,
  proposeFromFitPrompt,
  proposeTailoringPrompt,
  noRefinementChangesFeedback,
  refineTailoringPrompt,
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
