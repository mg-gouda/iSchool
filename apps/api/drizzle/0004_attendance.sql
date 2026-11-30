CREATE TABLE "sms"."attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"section_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"date" date NOT NULL,
	"status" text NOT NULL,
	"note" text,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_section_id_person_id_date_unique" UNIQUE("section_id","person_id","date")
);
--> statement-breakpoint
ALTER TABLE "sms"."attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD CONSTRAINT "attendance_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD CONSTRAINT "attendance_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "core"."section"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD CONSTRAINT "attendance_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "core"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD CONSTRAINT "attendance_recorded_by_person_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "core"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_person_id_date_index" ON "sms"."attendance" USING btree ("person_id","date");--> statement-breakpoint
CREATE POLICY "attendance_tenant_isolation" ON "sms"."attendance" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
-- Audit every tenant table (see 0002_audit_triggers.sql).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sms.attendance FOR EACH ROW EXECUTE FUNCTION core.audit_row();
