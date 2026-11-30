CREATE SCHEMA "lms";
--> statement-breakpoint
CREATE TABLE "lms"."course" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"section_id" uuid NOT NULL,
	"title" text NOT NULL,
	"title_ar" text,
	"description" text,
	"published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_section_id_unique" UNIQUE("section_id")
);
--> statement-breakpoint
ALTER TABLE "lms"."course" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lms"."course" ADD CONSTRAINT "course_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lms"."course" ADD CONSTRAINT "course_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "core"."section"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "course_tenant_isolation" ON "lms"."course" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
-- Audit every tenant table (see 0002_audit_triggers.sql).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON lms.course FOR EACH ROW EXECUTE FUNCTION core.audit_row();
