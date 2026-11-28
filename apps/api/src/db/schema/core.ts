// Shared core: tenancy, people, academic structure, audit, outbox.
// SMS + LMS modules get their own pgSchema; they read core, never write it directly.
import { sql } from "drizzle-orm"
import { bigserial, date, index, integer, jsonb, pgPolicy, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"

export const core = pgSchema("core")

export const id = () => uuid("id").primaryKey().defaultRandom()
export const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
export const tenantId = () => uuid("tenant_id").notNull().references(() => tenant.id)
// App sets `app.tenant_id` per request/transaction. Must connect as non-superuser role or RLS is bypassed.
export const tenantRls = (table: string) =>
  pgPolicy(`${table}_tenant_isolation`, {
    using: sql`tenant_id = current_setting('app.tenant_id', true)::uuid`,
    withCheck: sql`tenant_id = current_setting('app.tenant_id', true)::uuid`,
  })

export const tenant = core.table("tenant", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: createdAt(),
})

export const school = core.table("school", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
  curriculum: text("curriculum").notNull(), // national | igcse | american — drives grading config, not code paths
  locale: text("locale").notNull().default("ar"),
  createdAt: createdAt(),
}, () => [tenantRls("school")])

export const campus = core.table("campus", {
  id: id(),
  tenantId: tenantId(),
  schoolId: uuid("school_id").notNull().references(() => school.id),
  name: text("name").notNull(),
  createdAt: createdAt(),
}, () => [tenantRls("campus")])

// One human, many roles (a teacher can also be a guardian).
export const person = core.table("person", {
  id: id(),
  tenantId: tenantId(),
  fullName: text("full_name").notNull(),
  fullNameAr: text("full_name_ar"),
  nationalId: text("national_id"),
  birthDate: date("birth_date"),
  gender: text("gender"),
  email: text("email"),
  phone: text("phone"),
  createdAt: createdAt(),
}, (t) => [unique().on(t.tenantId, t.nationalId), tenantRls("person")])

// Login identity lives in Keycloak; this maps its `sub` to a person.
export const account = core.table("account", {
  id: id(),
  tenantId: tenantId(),
  personId: uuid("person_id").notNull().unique().references(() => person.id),
  keycloakSub: text("keycloak_sub").notNull().unique(),
  createdAt: createdAt(),
}, () => [tenantRls("account")])

// schoolId null = tenant-wide (e.g. group admin).
export const roleAssignment = core.table("role_assignment", {
  id: id(),
  tenantId: tenantId(),
  personId: uuid("person_id").notNull().references(() => person.id),
  role: text("role").notNull(), // tenant_admin | school_admin | staff | teacher | student | guardian
  schoolId: uuid("school_id").references(() => school.id),
  createdAt: createdAt(),
}, (t) => [unique().on(t.personId, t.role, t.schoolId).nullsNotDistinct(), tenantRls("role_assignment")])

export const guardianLink = core.table("guardian_link", {
  id: id(),
  tenantId: tenantId(),
  guardianId: uuid("guardian_id").notNull().references(() => person.id),
  studentId: uuid("student_id").notNull().references(() => person.id),
  relation: text("relation").notNull(), // father | mother | other
  createdAt: createdAt(),
}, (t) => [unique().on(t.guardianId, t.studentId), tenantRls("guardian_link")])

export const academicYear = core.table("academic_year", {
  id: id(),
  tenantId: tenantId(),
  schoolId: uuid("school_id").notNull().references(() => school.id),
  name: text("name").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
}, () => [tenantRls("academic_year")])

export const term = core.table("term", {
  id: id(),
  tenantId: tenantId(),
  academicYearId: uuid("academic_year_id").notNull().references(() => academicYear.id),
  name: text("name").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
}, () => [tenantRls("term")])

export const gradeLevel = core.table("grade_level", {
  id: id(),
  tenantId: tenantId(),
  schoolId: uuid("school_id").notNull().references(() => school.id),
  name: text("name").notNull(),
  ordinal: integer("ordinal").notNull(),
}, (t) => [unique().on(t.schoolId, t.ordinal), tenantRls("grade_level")])

export const subject = core.table("subject", {
  id: id(),
  tenantId: tenantId(),
  schoolId: uuid("school_id").notNull().references(() => school.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
}, (t) => [unique().on(t.schoolId, t.code), tenantRls("subject")])

// subjectId null = homeroom class. LMS course is auto-provisioned per subject section.
export const section = core.table("section", {
  id: id(),
  tenantId: tenantId(),
  academicYearId: uuid("academic_year_id").notNull().references(() => academicYear.id),
  gradeLevelId: uuid("grade_level_id").notNull().references(() => gradeLevel.id),
  subjectId: uuid("subject_id").references(() => subject.id),
  name: text("name").notNull(),
  createdAt: createdAt(),
}, () => [tenantRls("section")])

export const enrollment = core.table("enrollment", {
  id: id(),
  tenantId: tenantId(),
  sectionId: uuid("section_id").notNull().references(() => section.id),
  personId: uuid("person_id").notNull().references(() => person.id),
  role: text("role").notNull(), // student | teacher
  startsOn: date("starts_on"),
  endsOn: date("ends_on"),
}, (t) => [unique().on(t.sectionId, t.personId), tenantRls("enrollment")])

export const auditLog = core.table("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: tenantId(),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  diff: jsonb("diff"),
  at: createdAt(),
}, (t) => [index().on(t.tenantId, t.entity, t.entityId), tenantRls("audit_log")])

// Cross-module integration (section.created → lms course, grade.posted → sms gradebook). Written in same tx as the change via emit().
// Delivery is at-least-once: handlers must be idempotent.
export const outbox = core.table("outbox", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: tenantId(),
  topic: text("topic").notNull(),
  payload: jsonb("payload").notNull(),
  createdAt: createdAt(),
  availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (t) => [index("outbox_pending_idx").on(t.topic, t.availableAt).where(sql`processed_at is null`)])
