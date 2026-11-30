// Students + guardians. A student is a core.person with an sms.student row for one school;
// guardians are core.persons linked via core.guardian_link, shared across siblings.
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common"
import { and, asc, count, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm"
import { z } from "zod"
import { assertEditStudents, assertViewSchool, CurrentAuth, type Auth } from "../auth/auth"
import { blank, isoDate, likeEscape, optionalText, parse, phone, text } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { academicYear, enrollment, guardianLink, person, roleAssignment, section, subject } from "../db/schema/core"
import { student } from "../db/schema/sms"
import { emit } from "../outbox/outbox"
import { assertGradeInSchool, schoolOr404 } from "./school"

const PAGE_SIZE = 50
const statuses = ["active", "withdrawn", "graduated"] as const

const guardianBody = z
  .object({
    fullName: text(),
    fullNameAr: optionalText(),
    relation: z.enum(["father", "mother", "guardian"]),
    phone: blank(phone),
    email: blank(z.email()),
    nationalId: optionalText(30),
  })
  .refine((g) => g.phone || g.email, { message: "phone or email is required", path: ["phone"] })

const personFields = {
  fullName: text(),
  fullNameAr: optionalText(),
  nationalId: optionalText(30),
  birthDate: blank(isoDate),
  gender: blank(z.enum(["male", "female"])),
}
export const admitBody = z.object({
  ...personFields,
  code: optionalText(30),
  gradeLevelId: blank(z.uuid()),
  admittedOn: blank(isoDate),
  guardians: z.array(guardianBody).min(1, "at least one guardian is required").max(4),
})
const editBody = z.object({ ...personFields, code: text(30), gradeLevelId: blank(z.uuid()), status: z.enum(statuses) }).partial()
const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: blank(z.enum(statuses)),
  grade: blank(z.uuid()),
  page: z.coerce.number().int().min(1).default(1),
})

type Guardian = z.infer<typeof guardianBody>
export type AdmitData = z.infer<typeof admitBody>

// Next free numeric code for the school: <year>0001, <year>0002… Concurrent admits can collide → 409, retry.
async function nextCode(tx: Tx, schoolId: string) {
  const [{ max }] = await tx
    .select({ max: sql<string | null>`max(${student.code}::bigint)::text` })
    .from(student)
    .where(and(eq(student.schoolId, schoolId), sql`${student.code} ~ '^[0-9]{1,15}$'`))
  return max ? String(BigInt(max) + 1n) : `${new Date().getFullYear()}0001`
}

// Reuse the guardian if this group already knows them (siblings share parents): national ID, then phone, then email.
async function linkGuardian(tx: Tx, auth: Auth, schoolId: string, studentPersonId: string, g: Guardian) {
  const match = g.nationalId ? eq(person.nationalId, g.nationalId) : g.phone ? eq(person.phone, g.phone) : eq(person.email, g.email!)
  let [existing] = await tx.select({ id: person.id }).from(person).where(match).limit(1)
  const reused = !!existing
  if (!existing)
    [existing] = await tx
      .insert(person)
      .values({ tenantId: auth.tenantId, fullName: g.fullName, fullNameAr: g.fullNameAr, nationalId: g.nationalId, phone: g.phone, email: g.email })
      .returning({ id: person.id })
  await tx.insert(roleAssignment).values({ tenantId: auth.tenantId, personId: existing.id, role: "guardian", schoolId }).onConflictDoNothing()
  await tx.insert(guardianLink).values({ tenantId: auth.tenantId, guardianId: existing.id, studentId: studentPersonId, relation: g.relation }).onConflictDoNothing()
  return { personId: existing.id, reused }
}

// Shared by single admit and CSV import, so both follow identical rules. Grade must already be checked.
export async function admitInTx(tx: Tx, auth: Auth, schoolId: string, { guardians, code, gradeLevelId, admittedOn, ...p }: AdmitData) {
  const [sp] = await tx.insert(person).values({ ...p, tenantId: auth.tenantId }).returning({ id: person.id })
  const [created] = await tx
    .insert(student)
    .values({ tenantId: auth.tenantId, personId: sp.id, schoolId, code: code ?? (await nextCode(tx, schoolId)), gradeLevelId, admittedOn })
    .returning()
  await tx.insert(roleAssignment).values({ tenantId: auth.tenantId, personId: sp.id, role: "student", schoolId }).onConflictDoNothing()
  const linked = []
  for (const g of guardians) linked.push(await linkGuardian(tx, auth, schoolId, sp.id, g))
  await emit(tx, "student.admitted", { studentId: created.id, personId: sp.id, schoolId, gradeLevelId })
  return { ...created, guardians: linked }
}

async function studentOr404(tx: Tx, id: string) {
  const [row] = await tx.select({ student, person }).from(student).innerJoin(person, eq(person.id, student.personId)).where(eq(student.id, id))
  if (!row) throw new NotFoundException("Student not found")
  return row
}

@Controller()
export class StudentsController {
  @Get("schools/:id/students")
  list(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Query() query: unknown) {
    assertViewSchool(auth, schoolId)
    const q = parse(listQuery, query)
    const term = q.q && `%${likeEscape(q.q)}%`
    const where = and(
      eq(student.schoolId, schoolId),
      q.status ? eq(student.status, q.status) : undefined,
      q.grade ? eq(student.gradeLevelId, q.grade) : undefined,
      term ? or(ilike(person.fullName, term), ilike(person.fullNameAr, term), ilike(student.code, term), eq(person.nationalId, q.q!)) : undefined,
    )
    return withTenant(auth, async (tx) => {
      const [items, [{ total }]] = await Promise.all([
        tx
          .select({
            id: student.id, code: student.code, status: student.status, gradeLevelId: student.gradeLevelId,
            fullName: person.fullName, fullNameAr: person.fullNameAr, birthDate: person.birthDate,
          })
          .from(student)
          .innerJoin(person, eq(person.id, student.personId))
          .where(where)
          .orderBy(asc(person.fullName))
          .limit(PAGE_SIZE)
          .offset((q.page - 1) * PAGE_SIZE),
        tx.select({ total: count() }).from(student).innerJoin(person, eq(person.id, student.personId)).where(where),
      ])
      return { items, total, page: q.page, pageSize: PAGE_SIZE }
    })
  }

  @Post("schools/:id/students")
  admit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Body() body: unknown) {
    assertEditStudents(auth, schoolId)
    const data = parse(admitBody, body)
    return withTenant(auth, async (tx) => {
      await schoolOr404(tx, schoolId)
      if (data.gradeLevelId) await assertGradeInSchool(tx, data.gradeLevelId, schoolId)
      return admitInTx(tx, auth, schoolId, data)
    })
  }

  @Get("students/:id")
  detail(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      const row = await studentOr404(tx, id)
      assertViewSchool(auth, row.student.schoolId)
      const guardians = await tx
        .select({
          personId: person.id, fullName: person.fullName, fullNameAr: person.fullNameAr, relation: guardianLink.relation,
          phone: person.phone, email: person.email, nationalId: person.nationalId,
        })
        .from(guardianLink)
        .innerJoin(person, eq(person.id, guardianLink.guardianId))
        .where(eq(guardianLink.studentId, row.person.id))
        .orderBy(asc(guardianLink.relation))
      // Siblings = other students sharing any guardian.
      const siblings = guardians.length
        ? await tx
            .selectDistinct({ id: student.id, code: student.code, fullName: person.fullName, fullNameAr: person.fullNameAr })
            .from(guardianLink)
            .innerJoin(student, eq(student.personId, guardianLink.studentId))
            .innerJoin(person, eq(person.id, student.personId))
            .where(and(inArray(guardianLink.guardianId, guardians.map((g) => g.personId)), ne(student.id, id)))
        : []
      // Current classes (open enrollments), newest year first.
      const classes = await tx
        .select({ id: section.id, name: section.name, year: academicYear.name, subjectCode: subject.code, subjectName: subject.name, subjectNameAr: subject.nameAr })
        .from(enrollment)
        .innerJoin(section, eq(section.id, enrollment.sectionId))
        .innerJoin(academicYear, eq(academicYear.id, section.academicYearId))
        .leftJoin(subject, eq(subject.id, section.subjectId))
        .where(and(eq(enrollment.personId, row.person.id), isNull(enrollment.endsOn)))
        .orderBy(desc(academicYear.startsOn), asc(subject.code))
      return { ...row.student, person: row.person, guardians, siblings, classes }
    })
  }

  @Patch("students/:id")
  edit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { code, gradeLevelId, status, ...p } = parse(editBody, body)
    return withTenant(auth, async (tx) => {
      const row = await studentOr404(tx, id)
      assertEditStudents(auth, row.student.schoolId)
      if (gradeLevelId) await assertGradeInSchool(tx, gradeLevelId, row.student.schoolId)
      if (Object.keys(p).length) await tx.update(person).set(p).where(eq(person.id, row.person.id))
      const s = { code, gradeLevelId, status }
      if (Object.values(s).some((v) => v !== undefined)) await tx.update(student).set(s).where(eq(student.id, id))
      if (status && status !== row.student.status) await emit(tx, "student.status_changed", { studentId: id, from: row.student.status, to: status })
      return (await studentOr404(tx, id)).student
    })
  }

  @Post("students/:id/guardians")
  addGuardian(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const g = parse(guardianBody, body)
    return withTenant(auth, async (tx) => {
      const row = await studentOr404(tx, id)
      assertEditStudents(auth, row.student.schoolId)
      return linkGuardian(tx, auth, row.student.schoolId, row.person.id, g)
    })
  }

  @Delete("students/:id/guardians/:guardianId")
  @HttpCode(204)
  async removeGuardian(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Param("guardianId", ParseUUIDPipe) guardianId: string) {
    await withTenant(auth, async (tx) => {
      const row = await studentOr404(tx, id)
      assertEditStudents(auth, row.student.schoolId)
      const links = await tx.select({ guardianId: guardianLink.guardianId }).from(guardianLink).where(eq(guardianLink.studentId, row.person.id))
      if (!links.some((l) => l.guardianId === guardianId)) throw new NotFoundException("Guardian not linked to this student")
      if (links.length === 1) throw new BadRequestException("A student needs at least one guardian")
      await tx.delete(guardianLink).where(and(eq(guardianLink.studentId, row.person.id), eq(guardianLink.guardianId, guardianId)))
    })
  }
}
