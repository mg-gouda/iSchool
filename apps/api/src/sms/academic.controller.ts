// Academic structure (SMS is its source of truth): schools, years + terms, grade levels, subjects, sections.
import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common"
import { and, asc, eq, getTableColumns, inArray, sql } from "drizzle-orm"
import { z } from "zod"
import { assertManageSchool, assertViewSchool, canViewSchool, CurrentAuth, Roles, type Auth } from "../auth/auth"
import { endsAfterStart, isoDate, optionalText, parse, text } from "../common/validate"
import { withTenant } from "../db/client"
import { academicYear, gradeLevel, school, section, subject, term } from "../db/schema/core"
import { emit } from "../outbox/outbox"
import { schoolOr404 } from "./school"

const curriculum = z.enum(["national", "igcse", "american"])
const schoolBody = z.object({ name: text(), nameAr: optionalText(), curriculum, locale: z.enum(["ar", "en"]).default("ar") })
const termBody = z.object({ name: text(80), startsOn: isoDate, endsOn: isoDate }).refine(...endsAfterStart)
const yearBody = z
  .object({ name: text(80), startsOn: isoDate, endsOn: isoDate, terms: z.array(termBody).max(6).default([]) })
  .refine(...endsAfterStart)
  .refine((y) => y.terms.every((t) => t.startsOn >= y.startsOn && t.endsOn <= y.endsOn), { message: "terms must fall inside the year", path: ["terms"] })
const gradeBody = z.object({ name: text(80), ordinal: z.coerce.number().int().min(-2).max(20) })
const subjectBody = z.object({ code: text(20).transform((c) => c.toUpperCase()), name: text(120), nameAr: optionalText(120) })
const sectionBody = z.object({ academicYearId: z.uuid(), gradeLevelId: z.uuid(), subjectId: z.uuid().nullish(), name: text(80) })


@Controller("schools")
export class AcademicController {
  @Get()
  async list(@CurrentAuth() auth: Auth) {
    const rows = await withTenant(auth, (tx) => tx.select().from(school).orderBy(asc(school.name)))
    return rows.filter((s) => canViewSchool(auth, s.id))
  }

  @Post()
  @Roles("tenant_admin")
  create(@CurrentAuth() auth: Auth, @Body() body: unknown) {
    const data = parse(schoolBody, body)
    return withTenant(auth, async (tx) => (await tx.insert(school).values({ ...data, tenantId: auth.tenantId }).returning())[0])
  }

  @Get(":id/structure")
  structure(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    assertViewSchool(auth, id)
    return withTenant(auth, async (tx) => {
      const sch = await schoolOr404(tx, id)
      const years = await tx.select().from(academicYear).where(eq(academicYear.schoolId, id)).orderBy(asc(academicYear.startsOn))
      const yearIds = years.map((y) => y.id)
      const [terms, grades, subjects, sections] = await Promise.all([
        yearIds.length ? tx.select().from(term).where(inArray(term.academicYearId, yearIds)).orderBy(asc(term.startsOn)) : [],
        tx.select().from(gradeLevel).where(eq(gradeLevel.schoolId, id)).orderBy(asc(gradeLevel.ordinal)),
        tx.select().from(subject).where(eq(subject.schoolId, id)).orderBy(asc(subject.code)),
        yearIds.length
          ? tx
              .select({
                ...getTableColumns(section),
                // Qualified by hand: inside a subquery Drizzle renders ${section.id} as bare "id", which binds to e.id.
                studentCount: sql<number>`(select count(*)::int from core.enrollment e where e.section_id = "section"."id" and e.role = 'student' and e.ends_on is null)`,
              })
              .from(section)
              .where(inArray(section.academicYearId, yearIds))
              .orderBy(asc(section.name))
          : [],
      ])
      return {
        school: sch,
        years: years.map((y) => ({ ...y, terms: terms.filter((t) => t.academicYearId === y.id) })),
        gradeLevels: grades,
        subjects,
        sections,
      }
    })
  }

  @Post(":id/years")
  createYear(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    assertManageSchool(auth, id)
    const { terms, ...year } = parse(yearBody, body)
    return withTenant(auth, async (tx) => {
      await schoolOr404(tx, id)
      const [created] = await tx.insert(academicYear).values({ ...year, schoolId: id, tenantId: auth.tenantId }).returning()
      const createdTerms = terms.length
        ? await tx.insert(term).values(terms.map((t) => ({ ...t, academicYearId: created.id, tenantId: auth.tenantId }))).returning()
        : []
      return { ...created, terms: createdTerms }
    })
  }

  @Post(":id/grade-levels")
  createGrade(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    assertManageSchool(auth, id)
    const data = parse(gradeBody, body)
    return withTenant(auth, async (tx) => {
      await schoolOr404(tx, id)
      return (await tx.insert(gradeLevel).values({ ...data, schoolId: id, tenantId: auth.tenantId }).returning())[0]
    })
  }

  @Post(":id/subjects")
  createSubject(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    assertManageSchool(auth, id)
    const data = parse(subjectBody, body)
    return withTenant(auth, async (tx) => {
      await schoolOr404(tx, id)
      return (await tx.insert(subject).values({ ...data, schoolId: id, tenantId: auth.tenantId }).returning())[0]
    })
  }

  // Emits section.created → LMS provisions the course (P3). Homeroom sections (no subject) emit too; LMS decides.
  @Post(":id/sections")
  createSection(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    assertManageSchool(auth, id)
    const data = parse(sectionBody, body)
    return withTenant(auth, async (tx) => {
      await schoolOr404(tx, id)
      // Year, grade and subject must all belong to this school (FKs alone allow mixing schools).
      const [[year], [grade], [subj]] = await Promise.all([
        tx.select({ id: academicYear.id }).from(academicYear).where(and(eq(academicYear.id, data.academicYearId), eq(academicYear.schoolId, id))),
        tx.select({ id: gradeLevel.id }).from(gradeLevel).where(and(eq(gradeLevel.id, data.gradeLevelId), eq(gradeLevel.schoolId, id))),
        data.subjectId ? tx.select({ id: subject.id }).from(subject).where(and(eq(subject.id, data.subjectId), eq(subject.schoolId, id))) : [{ id: null }],
      ])
      if (!year || !grade || !subj) throw new BadRequestException("Year, grade and subject must belong to this school")

      const [created] = await tx.insert(section).values({ ...data, subjectId: data.subjectId ?? null, tenantId: auth.tenantId }).returning()
      await emit(tx, "section.created", { sectionId: created.id, schoolId: id, academicYearId: created.academicYearId, gradeLevelId: created.gradeLevelId, subjectId: created.subjectId })
      return created
    })
  }
}
