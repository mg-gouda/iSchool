// LMS-owned data. A course is the LMS side of one SMS subject class (1:1). Who is in it is read from
// core.enrollment (SMS is the source of truth), so there is no roster copy to keep in sync.
import { boolean, pgSchema, text, unique, uuid } from "drizzle-orm/pg-core"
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
