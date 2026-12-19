ALTER TABLE "chat_messages" ADD COLUMN "trace" jsonb;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "stop_reason" text;