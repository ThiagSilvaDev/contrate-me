-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "first_steps_dismissed_at" TIMESTAMP(3),
ADD COLUMN     "welcome_seen_at" TIMESTAMP(3);
