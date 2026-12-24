export const MIN_JOB_TEXT_LENGTH = 40;
export const MAX_JOB_TEXT_LENGTH = 20_000;
export const MAX_PROFILE_HEADLINE_LENGTH = 200;
export const MAX_PROFILE_SUMMARY_LENGTH = 3000;
/** Longest headline the AI may propose: one line under the name. */
export const MAX_AI_HEADLINE_LENGTH = 120;
export const MAX_BULLET_CONTENT_LENGTH = 800;
export const MAX_SKILL_LENGTH = 80;

// The writing helper of the experience and project editors ("Melhorar com IA").
export const MAX_WRITING_NOTES_LENGTH = 3000;
/** Bullets of one record the helper reads at a time. */
export const MAX_WRITING_BULLETS = 30;
export const MAX_WRITING_QUESTION_LENGTH = 300;
export const MAX_WRITING_ANSWER_LENGTH = 1000;
/** Answers one request may carry; the ones of earlier rounds still count as facts. */
export const MAX_WRITING_ANSWERS = 12;
/** Questions asked in each round. */
export const MAX_WRITING_QUESTIONS = 3;
/** New bullets suggested in each round, besides the rewrites. */
export const MAX_NEW_BULLET_SUGGESTIONS = 5;

// Text of an existing CV imported into the Master Profile ("Importar currículo").
export const MIN_CV_TEXT_LENGTH = 80;
export const MAX_CV_TEXT_LENGTH = 30_000;

// Imported SKILL.md instruction files ("Skills de IA"), unrelated to résumé skills above.
export const MAX_INSTRUCTION_SKILL_CONTENT_LENGTH = 10_000;
export const MAX_INSTRUCTION_SKILL_NAME_LENGTH = 80;
export const MAX_INSTRUCTION_SKILL_DESCRIPTION_LENGTH = 300;
export const MAX_SAVED_INSTRUCTION_SKILLS = 30;
export const MAX_INSTRUCTION_SKILLS_PER_APPLICATION = 3;

/**
 * Prefix of the evidence ids the API derives from the profile dates (years of
 * experience). They are not profile records: only the summary and the headline may
 * cite them.
 */
export const TIMELINE_EVIDENCE_PREFIX = 'timeline-';

/** Where the local API and web app listen by default (`PORT` and Vite's port override them). */
export const DEFAULT_API_PORT = 3001;
export const DEFAULT_API_URL = `http://127.0.0.1:${DEFAULT_API_PORT}`;
export const DEFAULT_WEB_PORT = 5173;
export const DEFAULT_WEB_URL = `http://localhost:${DEFAULT_WEB_PORT}`;
