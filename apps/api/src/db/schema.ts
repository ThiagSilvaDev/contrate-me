import { boolean, index, integer, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: text('id').primaryKey(),
  fullName: text('full_name').notNull(),
  headline: text('headline').notNull().default(''),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  location: text('location').notNull().default(''),
  linkedinUrl: text('linkedin_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  portfolioUrl: text('portfolio_url').notNull().default(''),
  summary: text('summary').notNull().default(''),
  updatedAt: text('updated_at').notNull()
});

export const experiences = pgTable(
  'experiences',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    company: text('company').notNull(),
    role: text('role').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    location: text('location').notNull().default(''),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull().default(''),
    isCurrent: boolean('is_current').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('experiences_profile_id').on(table.profileId, table.sortOrder)]
);

export const experienceBullets = pgTable(
  'experience_bullets',
  {
    id: text('id').primaryKey(),
    experienceId: text('experience_id')
      .notNull()
      .references(() => experiences.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('experience_bullets_experience_id').on(table.experienceId, table.sortOrder)]
);

export const educations = pgTable(
  'educations',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    institution: text('institution').notNull(),
    degree: text('degree').notNull(),
    fieldOfStudy: text('field_of_study').notNull().default(''),
    location: text('location').notNull().default(''),
    startDate: text('start_date').notNull().default(''),
    endDate: text('end_date').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('educations_profile_id').on(table.profileId, table.sortOrder)]
);

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    roleOrContext: text('role_or_context').notNull().default(''),
    url: text('url').notNull().default(''),
    repoUrl: text('repo_url').notNull().default(''),
    techStackJson: text('tech_stack_json').notNull().default('[]'),
    startDate: text('start_date').notNull().default(''),
    endDate: text('end_date').notNull().default(''),
    isCurrent: boolean('is_current').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('projects_profile_id').on(table.profileId, table.sortOrder)]
);

export const projectBullets = pgTable(
  'project_bullets',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('project_bullets_project_id').on(table.projectId, table.sortOrder)]
);

export const skillCategories = pgTable(
  'skill_categories',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    skillsJson: text('skills_json').notNull().default('[]'),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('skill_categories_profile_id').on(table.profileId, table.sortOrder)]
);

export const certifications = pgTable(
  'certifications',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    issuer: text('issuer').notNull().default(''),
    issueDate: text('issue_date').notNull().default(''),
    url: text('url').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('certifications_profile_id').on(table.profileId, table.sortOrder)]
);

export const languages = pgTable(
  'languages',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    proficiency: text('proficiency').notNull(),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [index('languages_profile_id').on(table.profileId, table.sortOrder)]
);

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull()
});

export const applications = pgTable(
  'applications',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    jobUrl: text('job_url'),
    jobTitle: text('job_title').notNull().default('Nova Vaga'),
    companyName: text('company_name').notNull().default(''),
    rawJobText: text('raw_job_text').notNull(),
    jobAnalysisJson: text('job_analysis_json'),
    fitAssessmentJson: text('fit_assessment_json'),
    /** Latest evidence questions and the user's answers (`EvidenceQuestionSet`). */
    evidenceQuestionsJson: text('evidence_questions_json'),
    tailoringPlanJson: text('tailoring_plan_json'),
    /** Denormalized from the plan so list queries don't parse every plan JSON. */
    matchScore: integer('match_score'),
    tailoredDataJson: text('tailored_data_json'),
    pdfPlanHash: text('pdf_plan_hash'),
    pdfPath: text('pdf_path'),
    docxPath: text('docx_path'),
    docxPlanHash: text('docx_plan_hash'),
    pdfExportError: text('pdf_export_error'),
    pageCount: integer('page_count'),
    densityPreset: text('density_preset').notNull().default('normal'),
    modelUsed: text('model_used').notNull().default('deepseek-flash'),
    reasoningUsed: text('reasoning_used').notNull().default('off'),
    status: text('status').notNull().default('draft'),
    submittedAt: text('submitted_at'),
    respondedAt: text('responded_at'),
    interviewAt: text('interview_at'),
    offerAt: text('offer_at'),
    outcome: text('outcome'),
    outcomeAt: text('outcome_at'),
    /** Skills chosen at creation, frozen as `[{ id, name, body }]`. */
    instructionSkillsJson: text('instruction_skills_json'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [index('applications_updated_at').on(table.updatedAt)]
);

/** The application chat, oldest first by `seq` (see `ChatMessage`). */
export const applicationMessages = pgTable(
  'application_messages',
  {
    id: text('id').primaryKey(),
    applicationId: text('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    role: text('role').notNull(),
    text: text('text').notNull().default(''),
    status: text('status').notNull().default('ok'),
    cardsJson: text('cards_json').notNull().default('[]'),
    referencesJson: text('references_json').notNull().default('[]'),
    /** What a user message asked for (intent or command), so a retry repeats it. */
    requestJson: text('request_json'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    uniqueIndex('application_messages_application_seq').on(table.applicationId, table.seq)
  ]
);

/** A stored plan the chat can restore; every plan change adds one. */
export const applicationCheckpoints = pgTable(
  'application_checkpoints',
  {
    id: text('id').primaryKey(),
    applicationId: text('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    messageId: text('message_id'),
    seq: integer('seq').notNull(),
    origin: text('origin').notNull(),
    label: text('label').notNull().default(''),
    changeCount: integer('change_count').notNull().default(0),
    planJson: text('plan_json').notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    uniqueIndex('application_checkpoints_application_seq').on(table.applicationId, table.seq)
  ]
);

/** Imported SKILL.md files ("Skills de IA"), unrelated to the profile's skill categories. */
export const instructionSkills = pgTable('instruction_skills', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  body: text('body').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  /** Insertion order, for skills created in the same millisecond. */
  seq: integer('seq').generatedAlwaysAsIdentity(),
  warningsJson: text('warnings_json').notNull().default('[]'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});

/**
 * Recorded metadata for every AI model call (including retries, failures, and aborts).
 * Never stores prompt, résumé, job, or answer text. Intentionally has no foreign key to
 * `applications` so spend history survives deleting an application and initial `analyzeJob`
 * calls can be logged before the application row exists.
 */
export const aiCalls = pgTable(
  'ai_calls',
  {
    id: text('id').primaryKey(),
    createdAt: text('created_at').notNull(),
    applicationId: text('application_id'),
    chatMessageId: text('chat_message_id'),
    step: text('step').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    reasoning: text('reasoning').notNull(),
    attempt: integer('attempt').notNull(),
    transportAttempt: integer('transport_attempt').notNull().default(1),
    outcome: text('outcome').notNull(),
    errorKind: text('error_kind'),
    httpStatus: integer('http_status'),
    durationMs: integer('duration_ms').notNull(),
    promptTokens: integer('prompt_tokens'),
    cachedTokens: integer('cached_tokens'),
    cacheMissTokens: integer('cache_miss_tokens'),
    completionTokens: integer('completion_tokens'),
    reasoningTokens: integer('reasoning_tokens'),
    retryReason: text('retry_reason'),
    schemaIssues: text('schema_issues'),
    rejectionsJson: text('rejections_json'),
    estCostMicros: integer('est_cost_micros')
  },
  (table) => [
    index('ai_calls_created_at').on(table.createdAt),
    index('ai_calls_application_created_at').on(table.applicationId, table.createdAt)
  ]
);
