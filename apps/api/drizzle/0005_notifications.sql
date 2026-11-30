CREATE TABLE "sms"."notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"date" date NOT NULL,
	"channel" text NOT NULL,
	"address" text NOT NULL,
	"locale" text NOT NULL,
	"subject" text,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"send_after" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_recipient_id_student_id_date_kind_channel_unique" UNIQUE("recipient_id","student_id","date","kind","channel")
);
--> statement-breakpoint
ALTER TABLE "sms"."notification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sms"."notification" ADD CONSTRAINT "notification_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "core"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."notification" ADD CONSTRAINT "notification_recipient_id_person_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "core"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."notification" ADD CONSTRAINT "notification_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "sms"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_status_send_after_index" ON "sms"."notification" USING btree ("status","send_after");--> statement-breakpoint
CREATE POLICY "notification_tenant_isolation" ON "sms"."notification" AS PERMISSIVE FOR ALL TO public USING (tenant_id = current_setting('app.tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);--> statement-breakpoint
-- Audit every tenant table (see 0002_audit_triggers.sql).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sms.notification FOR EACH ROW EXECUTE FUNCTION core.audit_row();
--> statement-breakpoint
-- The sender works across tenants, so it can't use RLS. This is its only way in: claim due rows (plus rows
-- stuck in "sending" for 5+ min after a crash), at most 5 attempts each. Grant is in sql/setup.sql.
CREATE OR REPLACE FUNCTION sms.claim_notifications(batch int) RETURNS SETOF sms.notification
LANGUAGE sql SECURITY DEFINER SET search_path = sms AS $$
  UPDATE sms.notification SET status = 'sending', claimed_at = now(), attempts = attempts + 1
  WHERE id IN (
    SELECT id FROM sms.notification
    WHERE attempts < 5 AND ((status = 'pending' AND send_after <= now()) OR (status = 'sending' AND claimed_at < now() - interval '5 minutes'))
    ORDER BY send_after LIMIT batch FOR UPDATE SKIP LOCKED
  )
  RETURNING *
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION sms.claim_notifications(int) FROM public;
