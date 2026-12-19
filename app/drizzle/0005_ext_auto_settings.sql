ALTER TABLE "settings" ADD COLUMN "ext_min_delay_min" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "ext_max_delay_min" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "ext_only_desired_titles" boolean DEFAULT true NOT NULL;