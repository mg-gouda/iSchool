CREATE SCHEMA "sms";
--> statement-breakpoint
CREATE TABLE "sms"."student" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"school_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"grade_level_id" uuid,
	"admitted_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_school_id_code_unique" UNIQUE("school_id","code"),
	CONSTRAINT "student_school_id_person_id_unique" UNIQUE("school_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "sms"."student" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sms"."student" ADD CONSTRAINT "student_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."student" ADD CONSTRAINT "student_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "core"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."student" ADD CONSTRAINT "student_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "core"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."student" ADD CONSTRAINT "student_grade_level_id_grade_level_id_fk" FOREIGN KEY ("grade_level_id") REFERENCES "core"."grade_level"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "student_tenant_isolation" ON "sms"."student" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
-- Audit every tenant table (see 0002_audit_triggers.sql).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sms.student FOR EACH ROW EXECUTE FUNCTION core.audit_row();
