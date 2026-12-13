export const MIN_JOB_TEXT_LENGTH = 40;
export const MAX_JOB_TEXT_LENGTH = 20_000;
export const MAX_PROFILE_SUMMARY_LENGTH = 3000;
export const MAX_BULLET_CONTENT_LENGTH = 800;
export const MAX_SKILL_LENGTH = 80;

// Imported SKILL.md instruction files ("Skills de IA"), unrelated to résumé skills above.
export const MAX_INSTRUCTION_SKILL_CONTENT_LENGTH = 10_000;
export const MAX_INSTRUCTION_SKILL_NAME_LENGTH = 80;
export const MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH = 300;
export const MAX_SAVED_INSTRUCTION_SKILLS = 30;
export const MAX_INSTRUCTION_SKILLS_PER_APPLICATION = 3;

/**
 * Prefix of the evidence ids the API derives from the profile dates (years of
 * experience). They are not profile records: only the summary may cite them.
 */
export const TIMELINE_EVIDENCE_PREFIX = 'timeline-';
