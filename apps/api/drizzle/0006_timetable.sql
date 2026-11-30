CREATE TABLE "sms"."period" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_at" time NOT NULL,
	"ends_at" time NOT NULL,
	"ordinal" integer NOT NULL,
	CONSTRAINT "period_school_id_ordinal_unique" UNIQUE("school_id","ordinal")
);
--> statement-breakpoint
ALTER TABLE "sms"."period" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sms"."schedule_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"section_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"period_id" uuid NOT NULL,
	"room" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_entry_section_id_weekday_period_id_unique" UNIQUE("section_id","weekday","period_id")
);
--> statement-breakpoint
ALTER TABLE "sms"."schedule_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sms"."school_week" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"days" smallint[] NOT NULL,
	CONSTRAINT "school_week_school_id_unique" UNIQUE("school_id")
);
--> statement-breakpoint
ALTER TABLE "sms"."school_week" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sms"."period" ADD CONSTRAINT "period_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."period" ADD CONSTRAINT "period_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "core"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."schedule_entry" ADD CONSTRAINT "schedule_entry_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."schedule_entry" ADD CONSTRAINT "schedule_entry_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "core"."section"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."schedule_entry" ADD CONSTRAINT "schedule_entry_period_id_period_id_fk" FOREIGN KEY ("period_id") REFERENCES "sms"."period"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."school_week" ADD CONSTRAINT "school_week_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "core"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."school_week" ADD CONSTRAINT "school_week_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_entry_weekday_period_id_index" ON "sms"."schedule_entry" USING btree ("weekday","period_id");--> statement-breakpoint
CREATE POLICY "period_tenant_isolation" ON "sms"."period" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "schedule_entry_tenant_isolation" ON "sms"."schedule_entry" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "school_week_tenant_isolation" ON "sms"."school_week" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
-- Audit every tenant table (see 0002_audit_triggers.sql).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sms.school_week FOR EACH ROW EXECUTE FUNCTION core.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sms.period FOR EACH ROW EXECUTE FUNCTION core.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sms.schedule_entry FOR EACH ROW EXECUTE FUNCTION core.audit_row();
