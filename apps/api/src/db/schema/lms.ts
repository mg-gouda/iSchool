// LMS-owned data. A course is the LMS side of one SMS subject class (1:1). Who is in it is read from
// core.enrollment (SMS is the source of truth), so there is no roster copy to keep in sync.
import { boolean, index, integer, pgSchema, text, unique, uuid } from "drizzle-orm/pg-core"
import { createdAt, id, section, tenantId, tenantRls } from "./core"

export const lms = pgSchema("lms")

export const course = lms.table("course", {
  id: id(),
  tenantId: tenantId(),
  sectionId: uuid("section_id").notNull().references(() => section.id),
  title: text("title").notNull(),
  titleAr: text("title_ar"),
  description: text("description"),
  // Students only see a course once its teacher publishes it.
  published: boolean("published").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [unique().on(t.sectionId), tenantRls("course")])

// Course outline: units hold ordered lessons. `position` orders siblings (gaps are fine).
export const unit = lms.table("unit", {
  id: id(),
  tenantId: tenantId(),
  courseId: uuid("course_id").notNull().references(() => course.id),
  title: text("title").notNull(),
  position: integer("position").notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.courseId), tenantRls("unit")])

// Lesson body is plain text for now (line breaks kept, links clickable).
export const lesson = lms.table("lesson", {
  id: id(),
  tenantId: tenantId(),
  unitId: uuid("unit_id").notNull().references(() => unit.id),
  title: text("title").notNull(),
  body: text("body"),
  // Students see a lesson only once it's published (and the course is).
  published: boolean("published").notNull().default(false),
  position: integer("position").notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.unitId), tenantRls("lesson")])
