// LMS courses. Provisioned from SMS: every subject class gets one course (outbox: section.created).
// Membership is read live from core.enrollment, so SMS roster changes show up immediately.
import { Body, Controller, ForbiddenException, Get, Injectable, NotFoundException, OnModuleInit, Param, ParseUUIDPipe, Patch, Query } from "@nestjs/common"
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import { canEditStudents, CurrentAuth, type Auth } from "../auth/auth"
import { optionalText, parse, text } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { academicYear, enrollment, gradeLevel, person, section, subject } from "../db/schema/core"
import { course } from "../db/schema/lms"
import { OutboxService, type OutboxEvent } from "../outbox/outbox"

type SectionCreated = { sectionId: string; subjectId: string | null }

async function provision(e: OutboxEvent) {
  const { sectionId, subjectId } = e.payload as SectionCreated
  if (!subjectId) return // homerooms are SMS-only
  await withTenant({ tenantId: e.tenantId }, async (tx) => {
    const [s] = await tx.select({ name: section.name }).from(section).where(eq(section.id, sectionId))
    if (s) await tx.insert(course).values({ tenantId: e.tenantId, sectionId, title: s.name }).onConflictDoNothing()
  })
}

@Injectable()
export class CoursesService implements OnModuleInit {
  constructor(private readonly outbox: OutboxService) {}
  onModuleInit() {
    this.outbox.on("section.created", provision)
  }
}

export type CourseRole = "teacher" | "student" | "office"
const active = (role: string) => and(eq(enrollment.role, role), isNull(enrollment.endsOn))

// The caller's relation to a course; null = no access. Students only once it's published.
export async function courseAccess(tx: Tx, auth: Auth, courseId: string) {
  const [row] = await tx
    .select({ course, section, schoolId: academicYear.schoolId, year: academicYear.name, grade: gradeLevel.name, subject })
    .from(course)
    .innerJoin(section, eq(section.id, course.sectionId))
    .innerJoin(academicYear, eq(academicYear.id, section.academicYearId))
    .innerJoin(gradeLevel, eq(gradeLevel.id, section.gradeLevelId))
    .leftJoin(subject, eq(subject.id, section.subjectId))
    .where(eq(course.id, courseId))
  if (!row) throw new NotFoundException("Course not found")
  const [mine] = await tx
    .select({ role: enrollment.role })
    .from(enrollment)
    .where(and(eq(enrollment.sectionId, row.section.id), eq(enrollment.personId, auth.personId), isNull(enrollment.endsOn)))
  const role: CourseRole | null = mine?.role === "teacher" ? "teacher" : canEditStudents(auth, row.schoolId) ? "office" : mine?.role === "student" && row.course.published ? "student" : null
  if (!role) throw new NotFoundException("Course not found")
  return { ...row, role, canEdit: role !== "student" }
}

const editBody = z.object({ title: text(120), titleAr: optionalText(120), description: optionalText(2000), published: z.boolean() }).partial()

// Courses with their teachers + student counts, for list views.
async function summaries(tx: Tx, courseIds: string[], roles: Map<string, CourseRole>) {
  if (!courseIds.length) return []
  const rows = await tx
    .select({ id: course.id, title: course.title, titleAr: course.titleAr, published: course.published, sectionId: section.id, section: section.name, grade: gradeLevel.name, ordinal: gradeLevel.ordinal, year: academicYear.name, subjectCode: subject.code, subjectName: subject.name, subjectNameAr: subject.nameAr })
    .from(course)
    .innerJoin(section, eq(section.id, course.sectionId))
    .innerJoin(academicYear, eq(academicYear.id, section.academicYearId))
    .innerJoin(gradeLevel, eq(gradeLevel.id, section.gradeLevelId))
    .leftJoin(subject, eq(subject.id, section.subjectId))
    .where(inArray(course.id, courseIds))
    .orderBy(asc(gradeLevel.ordinal), asc(section.name))
  const sectionIds = rows.map((r) => r.sectionId)
  const [teachers, sizes] = await Promise.all([
    tx.select({ sectionId: enrollment.sectionId, name: person.fullName, nameAr: person.fullNameAr }).from(enrollment).innerJoin(person, eq(person.id, enrollment.personId)).where(and(inArray(enrollment.sectionId, sectionIds), active("teacher"))),
    tx.select({ sectionId: enrollment.sectionId, n: count() }).from(enrollment).where(and(inArray(enrollment.sectionId, sectionIds), active("student"))).groupBy(enrollment.sectionId),
  ])
  return rows.map((r) => ({
    ...r,
    role: roles.get(r.id)!,
    teachers: teachers.filter((t) => t.sectionId === r.sectionId).map(({ name, nameAr }) => ({ name, nameAr })),
    students: sizes.find((x) => x.sectionId === r.sectionId)?.n ?? 0,
  }))
}

@Controller("lms/courses")
export class CoursesController {
  // My courses: ones I teach or (published) take. With ?school=, the office sees every course of that school's current year.
  @Get()
  list(@CurrentAuth() auth: Auth, @Query() query: unknown) {
    const q = parse(z.object({ school: z.uuid().optional() }), query)
    return withTenant(auth, async (tx) => {
      const roles = new Map<string, CourseRole>()
      const mine = await tx
        .select({ id: course.id, role: enrollment.role, published: course.published })
        .from(enrollment)
        .innerJoin(course, eq(course.sectionId, enrollment.sectionId))
        .where(and(eq(enrollment.personId, auth.personId), isNull(enrollment.endsOn)))
      for (const m of mine) if (m.role === "teacher" || m.published) roles.set(m.id, m.role === "teacher" ? "teacher" : "student")
      if (q.school) {
        if (!canEditStudents(auth, q.school)) throw new ForbiddenException()
        const today = new Date().toISOString().slice(0, 10)
        const all = await tx
          .select({ id: course.id })
          .from(course)
          .innerJoin(section, eq(section.id, course.sectionId))
          .innerJoin(academicYear, eq(academicYear.id, section.academicYearId))
          .where(and(eq(academicYear.schoolId, q.school), sql`${academicYear.startsOn} <= ${today} and ${academicYear.endsOn} >= ${today}`))
        for (const c of all) if (!roles.has(c.id)) roles.set(c.id, "office")
      }
      return summaries(tx, [...roles.keys()], roles)
    })
  }

  @Get(":id")
  detail(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      const a = await courseAccess(tx, auth, id)
      const [summary] = await summaries(tx, [id], new Map([[id, a.role]]))
      // Class list for teachers and the office; students don't see classmates' details here.
      const students = a.canEdit
        ? await tx
            .select({ personId: person.id, fullName: person.fullName, fullNameAr: person.fullNameAr })
            .from(enrollment)
            .innerJoin(person, eq(person.id, enrollment.personId))
            .where(and(eq(enrollment.sectionId, a.section.id), active("student")))
            .orderBy(asc(person.fullName))
        : []
      return { ...summary, description: a.course.description, schoolId: a.schoolId, canEdit: a.canEdit, classList: students }
    })
  }

  @Patch(":id")
  edit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(editBody, body)
    return withTenant(auth, async (tx) => {
      const a = await courseAccess(tx, auth, id)
      if (!a.canEdit) throw new ForbiddenException()
      const [updated] = await tx.update(course).set(b).where(eq(course.id, id)).returning()
      return updated
    })
  }
}
