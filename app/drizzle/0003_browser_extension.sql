ALTER TABLE "applications" ADD COLUMN "ext_status" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "ext_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "ext_token_hash" text;