DROP INDEX "core"."outbox_processed_at_id_index";--> statement-breakpoint
ALTER TABLE "core"."outbox" ADD COLUMN "available_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."outbox" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."outbox" ADD COLUMN "last_error" text;--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "core"."outbox" USING btree ("topic","available_at") WHERE processed_at is null;