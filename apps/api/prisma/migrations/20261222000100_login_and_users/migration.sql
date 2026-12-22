-- One transaction: a failure leaves the database as it was. Prisma does not add one itself.
BEGIN;

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limits" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "last_request" BIGINT NOT NULL,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invites" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "limit_kind" TEXT NOT NULL DEFAULT 'default',
    "limit_usd" DOUBLE PRECISION,
    "created_at" TEXT NOT NULL,
    "removed_at" TEXT,

    CONSTRAINT "invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_settings" (
    "user_id" TEXT NOT NULL,
    "default_model" TEXT,
    "default_reasoning" TEXT,
    "section_order_json" TEXT,
    "target_pages" TEXT,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "user_settings_pkey" PRIMARY KEY ("user_id")
);

-- Everything stored before login existed goes to one owner. The email is a placeholder that
-- can never receive a code; the API replaces it with ADMIN_EMAIL when it starts.
ALTER TABLE "profiles" ADD COLUMN "user_id" TEXT;
ALTER TABLE "instruction_skills" ADD COLUMN "user_id" TEXT;
ALTER TABLE "ai_calls" ADD COLUMN "user_id" TEXT;

INSERT INTO "users" ("id", "name", "email", "email_verified", "updated_at")
SELECT 'owner', '', 'owner@contrate-me.invalid', false, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "profiles")
   OR EXISTS (SELECT 1 FROM "instruction_skills")
   OR EXISTS (SELECT 1 FROM "ai_calls");

UPDATE "profiles" SET "user_id" = 'owner';
UPDATE "instruction_skills" SET "user_id" = 'owner';
UPDATE "ai_calls" SET "user_id" = 'owner';

ALTER TABLE "profiles" ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE "instruction_skills" ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE "ai_calls" ALTER COLUMN "user_id" SET NOT NULL;

-- The name and headline the app used to seed were samples, not the candidate's.
UPDATE "profiles" SET "headline" = ''
WHERE "full_name" = 'Seu Nome Completo' AND "headline" = 'Engenheiro(a) de Software';
UPDATE "profiles" SET "full_name" = '' WHERE "full_name" = 'Seu Nome Completo';

-- Preferences that were global become the owner's.
INSERT INTO "user_settings"
  ("user_id", "default_model", "default_reasoning", "section_order_json", "target_pages", "updated_at")
SELECT
  "id",
  (SELECT "value" FROM "app_settings" WHERE "key" = 'defaultModel'),
  (SELECT "value" FROM "app_settings" WHERE "key" = 'defaultReasoning'),
  (SELECT "value" FROM "app_settings" WHERE "key" = 'default_section_order'),
  (SELECT "value" FROM "app_settings" WHERE "key" = 'target_pages'),
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM "users" WHERE "id" = 'owner';
DELETE FROM "app_settings"
WHERE "key" IN ('defaultModel', 'defaultReasoning', 'default_section_order', 'target_pages');

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");

-- CreateIndex
CREATE INDEX "sessions_user_id" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "accounts_user_id" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "verifications_identifier" ON "verifications"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limits_key_key" ON "rate_limits"("key");

-- CreateIndex
CREATE UNIQUE INDEX "invites_email_key" ON "invites"("email");

-- CreateIndex
CREATE UNIQUE INDEX "profiles_user_id_key" ON "profiles"("user_id");

-- CreateIndex
CREATE INDEX "instruction_skills_user_created_at" ON "instruction_skills"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_calls_user_created_at" ON "ai_calls"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instruction_skills" ADD CONSTRAINT "instruction_skills_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
