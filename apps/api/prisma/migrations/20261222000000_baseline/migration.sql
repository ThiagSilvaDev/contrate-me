-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "profiles" (
    "id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "headline" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "linkedin_url" TEXT NOT NULL DEFAULT '',
    "github_url" TEXT NOT NULL DEFAULT '',
    "portfolio_url" TEXT NOT NULL DEFAULT '',
    "summary" TEXT NOT NULL DEFAULT '',
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiences" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "start_date" TEXT NOT NULL,
    "end_date" TEXT NOT NULL DEFAULT '',
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experience_bullets" (
    "id" TEXT NOT NULL,
    "experience_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "experience_bullets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "educations" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "institution" TEXT NOT NULL,
    "degree" TEXT NOT NULL,
    "field_of_study" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "start_date" TEXT NOT NULL DEFAULT '',
    "end_date" TEXT NOT NULL DEFAULT '',
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "educations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role_or_context" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL DEFAULT '',
    "repo_url" TEXT NOT NULL DEFAULT '',
    "tech_stack_json" TEXT NOT NULL DEFAULT '[]',
    "start_date" TEXT NOT NULL DEFAULT '',
    "end_date" TEXT NOT NULL DEFAULT '',
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_bullets" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "project_bullets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skill_categories" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "skills_json" TEXT NOT NULL DEFAULT '[]',
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "skill_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certifications" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT NOT NULL DEFAULT '',
    "issue_date" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL DEFAULT '',
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "languages" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "proficiency" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "languages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "job_url" TEXT,
    "job_title" TEXT NOT NULL DEFAULT 'Nova Vaga',
    "company_name" TEXT NOT NULL DEFAULT '',
    "raw_job_text" TEXT NOT NULL,
    "job_analysis_json" TEXT,
    "fit_assessment_json" TEXT,
    "evidence_questions_json" TEXT,
    "tailoring_plan_json" TEXT,
    "match_score" INTEGER,
    "tailored_data_json" TEXT,
    "pdf_plan_hash" TEXT,
    "pdf_path" TEXT,
    "docx_path" TEXT,
    "docx_plan_hash" TEXT,
    "pdf_export_error" TEXT,
    "page_count" INTEGER,
    "density_preset" TEXT NOT NULL DEFAULT 'normal',
    "model_used" TEXT NOT NULL DEFAULT 'deepseek-flash',
    "reasoning_used" TEXT NOT NULL DEFAULT 'off',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "submitted_at" TEXT,
    "responded_at" TEXT,
    "interview_at" TEXT,
    "offer_at" TEXT,
    "outcome" TEXT,
    "outcome_at" TEXT,
    "instruction_skills_json" TEXT,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_messages" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'ok',
    "cards_json" TEXT NOT NULL DEFAULT '[]',
    "references_json" TEXT NOT NULL DEFAULT '[]',
    "request_json" TEXT,
    "created_at" TEXT NOT NULL,

    CONSTRAINT "application_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_checkpoints" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "message_id" TEXT,
    "seq" INTEGER NOT NULL,
    "origin" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "change_count" INTEGER NOT NULL DEFAULT 0,
    "plan_json" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,

    CONSTRAINT "application_checkpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instruction_skills" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "seq" SERIAL NOT NULL,
    "warnings_json" TEXT NOT NULL DEFAULT '[]',
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "instruction_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_calls" (
    "id" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,
    "application_id" TEXT,
    "chat_message_id" TEXT,
    "step" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "reasoning" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "transport_attempt" INTEGER NOT NULL DEFAULT 1,
    "outcome" TEXT NOT NULL,
    "error_kind" TEXT,
    "http_status" INTEGER,
    "duration_ms" INTEGER NOT NULL,
    "prompt_tokens" INTEGER,
    "cached_tokens" INTEGER,
    "cache_miss_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "reasoning_tokens" INTEGER,
    "retry_reason" TEXT,
    "schema_issues" TEXT,
    "rejections_json" TEXT,
    "est_cost_micros" INTEGER,

    CONSTRAINT "ai_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "experiences_profile_id" ON "experiences"("profile_id", "sort_order");

-- CreateIndex
CREATE INDEX "experience_bullets_experience_id" ON "experience_bullets"("experience_id", "sort_order");

-- CreateIndex
CREATE INDEX "educations_profile_id" ON "educations"("profile_id", "sort_order");

-- CreateIndex
CREATE INDEX "projects_profile_id" ON "projects"("profile_id", "sort_order");

-- CreateIndex
CREATE INDEX "project_bullets_project_id" ON "project_bullets"("project_id", "sort_order");

-- CreateIndex
CREATE INDEX "skill_categories_profile_id" ON "skill_categories"("profile_id", "sort_order");

-- CreateIndex
CREATE INDEX "certifications_profile_id" ON "certifications"("profile_id", "sort_order");

-- CreateIndex
CREATE INDEX "languages_profile_id" ON "languages"("profile_id", "sort_order");

-- CreateIndex
CREATE INDEX "applications_updated_at" ON "applications"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "application_messages_application_seq" ON "application_messages"("application_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "application_checkpoints_application_seq" ON "application_checkpoints"("application_id", "seq");

-- CreateIndex
CREATE INDEX "ai_calls_created_at" ON "ai_calls"("created_at");

-- CreateIndex
CREATE INDEX "ai_calls_application_created_at" ON "ai_calls"("application_id", "created_at");

-- AddForeignKey
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experience_bullets" ADD CONSTRAINT "experience_bullets_experience_id_fkey" FOREIGN KEY ("experience_id") REFERENCES "experiences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "educations" ADD CONSTRAINT "educations_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_bullets" ADD CONSTRAINT "project_bullets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_categories" ADD CONSTRAINT "skill_categories_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "languages" ADD CONSTRAINT "languages_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_messages" ADD CONSTRAINT "application_messages_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_checkpoints" ADD CONSTRAINT "application_checkpoints_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

