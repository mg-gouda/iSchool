// SMS-owned data. People live in core.person; this adds what makes a person a student of a school.
import { date, index, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"
import { createdAt, gradeLevel, id, person, school, section, tenantId, tenantRls } from "./core"

export const sms = pgSchema("sms")

export const student = sms.table("student", {
  id: id(),
  tenantId: tenantId(),
  personId: uuid("person_id").notNull().references(() => person.id),
  schoolId: uuid("school_id").notNull().references(() => school.id),
  code: text("code").notNull(), // school's student number, shown on cards and reports
  status: text("status").notNull().default("active"), // active | withdrawn | graduated
  // Current grade, set at admission; rosters (P1c) place the student in that grade's classes.
  gradeLevelId: uuid("grade_level_id").references(() => gradeLevel.id),
  admittedOn: date("admitted_on"),
  createdAt: createdAt(),
}, (t) => [unique().on(t.schoolId, t.code), unique().on(t.schoolId, t.personId), tenantRls("student")])

// Daily attendance per class (homerooms today; per-period once timetables exist). One mark per student per day per class.
// Only exceptions need a choice in the UI, but every student gets a row so "taken" is explicit.
export const attendance = sms.table("attendance", {
  id: id(),
  tenantId: tenantId(),
  sectionId: uuid("section_id").notNull().references(() => section.id),
  personId: uuid("person_id").notNull().references(() => person.id),
  date: date("date").notNull(),
  status: text("status").notNull(), // present | absent | late | excused
  note: text("note"),
  recordedBy: uuid("recorded_by").references(() => person.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique().on(t.sectionId, t.personId, t.date), index().on(t.personId, t.date), tenantRls("attendance")])
