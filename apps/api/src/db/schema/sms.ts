// SMS-owned data. People live in core.person; this adds what makes a person a student of a school.
import { date, pgSchema, text, unique, uuid } from "drizzle-orm/pg-core"
import { createdAt, gradeLevel, id, person, school, tenantId, tenantRls } from "./core"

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
