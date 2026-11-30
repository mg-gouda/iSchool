ALTER TABLE "sms"."attendance" DROP CONSTRAINT "attendance_section_id_person_id_date_unique";--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD COLUMN "period_id" uuid;--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD CONSTRAINT "attendance_period_id_period_id_fk" FOREIGN KEY ("period_id") REFERENCES "sms"."period"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms"."attendance" ADD CONSTRAINT "attendance_mark_unique" UNIQUE NULLS NOT DISTINCT("section_id","person_id","date","period_id");