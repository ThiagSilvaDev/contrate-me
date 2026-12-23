BEGIN;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "last_seen_at" TIMESTAMP(3);

-- Deleting a person keeps what they spent, without saying whose it was.
-- DropForeignKey
ALTER TABLE "ai_calls" DROP CONSTRAINT "ai_calls_user_id_fkey";

-- AlterTable
ALTER TABLE "ai_calls" ALTER COLUMN "user_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
