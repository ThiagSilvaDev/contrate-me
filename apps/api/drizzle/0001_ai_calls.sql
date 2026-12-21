CREATE TABLE "ai_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" text NOT NULL,
	"application_id" text,
	"chat_message_id" text,
	"step" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"reasoning" text NOT NULL,
	"attempt" integer NOT NULL,
	"outcome" text NOT NULL,
	"error_kind" text,
	"http_status" integer,
	"duration_ms" integer NOT NULL,
	"prompt_tokens" integer,
	"cached_tokens" integer,
	"cache_miss_tokens" integer,
	"completion_tokens" integer,
	"reasoning_tokens" integer,
	"retry_reason" text,
	"schema_issues" text,
	"rejections_json" text,
	"est_cost_micros" integer
);
--> statement-breakpoint
CREATE INDEX "ai_calls_created_at" ON "ai_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ai_calls_application_created_at" ON "ai_calls" USING btree ("application_id","created_at");