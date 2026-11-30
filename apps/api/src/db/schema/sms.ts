// SMS-owned data. People live in core.person; this adds what makes a person a student of a school.
import { type AnyPgColumn, date, index, integer, pgSchema, smallint, text, time, timestamp, unique, uuid } from "drizzle-orm/pg-core"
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

// Attendance per class: the daily register (period null) or a timetabled lesson. One mark per student per class/day/period.
// Only exceptions need a choice in the UI, but every student gets a row so "taken" is explicit.
export const attendance = sms.table("attendance", {
  id: id(),
  tenantId: tenantId(),
  sectionId: uuid("section_id").notNull().references(() => section.id),
  personId: uuid("person_id").notNull().references(() => person.id),
  date: date("date").notNull(),
  // null = the daily register (homeroom); otherwise one lesson from the timetable. Notices use the daily register only.
  periodId: uuid("period_id").references((): AnyPgColumn => period.id),
  status: text("status").notNull(), // present | absent | late | excused
  note: text("note"),
  recordedBy: uuid("recorded_by").references(() => person.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("attendance_mark_unique").on(t.sectionId, t.personId, t.date, t.periodId).nullsNotDistinct(), index().on(t.personId, t.date), tenantRls("attendance")])

// Messages to guardians (absence/late notices today). Created pending with a grace window so a teacher's
// correction can cancel them before anyone is told. The sender claims due rows via sms.claim_notifications().
export const notification = sms.table("notification", {
  id: id(),
  tenantId: tenantId(),
  recipientId: uuid("recipient_id").notNull().references(() => person.id),
  studentId: uuid("student_id").notNull().references(() => student.id),
  kind: text("kind").notNull(), // absence | late
  date: date("date").notNull(),
  channel: text("channel").notNull(), // sms | email
  address: text("address").notNull(),
  locale: text("locale").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  status: text("status").notNull().default("pending"), // pending | sending | sent | failed | cancelled
  sendAfter: timestamp("send_after", { withTimezone: true }).notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  // One notice per guardian, student, day, kind and channel: re-saving attendance never double-sends.
  unique().on(t.recipientId, t.studentId, t.date, t.kind, t.channel),
  index().on(t.status, t.sendAfter),
  tenantRls("notification"),
])

// Bell schedule: which weekdays the school runs (0 = Sunday … 6 = Saturday) and its periods.
export const schoolWeek = sms.table("school_week", {
  id: id(),
  schoolId: uuid("school_id").notNull().unique().references(() => school.id),
  tenantId: tenantId(),
  days: smallint("days").array().notNull(), // Egypt default: Sun–Thu
}, () => [tenantRls("school_week")])

export const period = sms.table("period", {
  id: id(),
  tenantId: tenantId(),
  schoolId: uuid("school_id").notNull().references(() => school.id),
  name: text("name").notNull(),
  startsAt: time("starts_at").notNull(),
  endsAt: time("ends_at").notNull(),
  ordinal: integer("ordinal").notNull(),
}, (t) => [unique().on(t.schoolId, t.ordinal), tenantRls("period")])

// A class meets in one slot (weekday × period). Teacher / student / room clashes are checked in the API.
export const scheduleEntry = sms.table("schedule_entry", {
  id: id(),
  tenantId: tenantId(),
  sectionId: uuid("section_id").notNull().references(() => section.id),
  weekday: smallint("weekday").notNull(),
  periodId: uuid("period_id").notNull().references(() => period.id),
  room: text("room"),
  createdAt: createdAt(),
}, (t) => [unique().on(t.sectionId, t.weekday, t.periodId), index().on(t.weekday, t.periodId), tenantRls("schedule_entry")])
