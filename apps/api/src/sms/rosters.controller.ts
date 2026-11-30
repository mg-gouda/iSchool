// Class rosters: which students are in which section. Rows end (ends_on) instead of being deleted,
// so history and audit survive; re-enrolling reopens the same row. LMS syncs courses from the events (P3).
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from "@nestjs/common"
import { and, asc, eq, inArray, isNotNull, isNull, ne, notInArray, sql } from "drizzle-orm"
import { z } from "zod"
import { assertEditStudents, assertViewSchool, CurrentAuth, type Auth } from "../auth/auth"
import { parse } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { academicYear, enrollment, gradeLevel, person, roleAssignment, section, subject } from "../db/schema/core"
import { student } from "../db/schema/sms"
import { emit } from "../outbox/outbox"

const enrollBody = z
  .object({ studentIds: z.array(z.uuid()).max(500).default([]), allInGrade: z.boolean().default(false) })
  .refine((b) => b.allInGrade || b.studentIds.length, { message: "choose students or allInGrade", path: ["studentIds"] })

const active = and(eq(enrollment.role, "student"), isNull(enrollment.endsOn))

export async function sectionOr404(tx: Tx, id: string) {
  const [row] = await tx
    .select({ section, year: academicYear, grade: gradeLevel, subject })
    .from(section)
    .innerJoin(academicYear, eq(academicYear.id, section.academicYearId))
    .innerJoin(gradeLevel, eq(gradeLevel.id, section.gradeLevelId))
    .leftJoin(subject, eq(subject.id, section.subjectId))
    .where(eq(section.id, id))
  if (!row) throw new NotFoundException("Class not found")
  return { ...row, schoolId: row.year.schoolId }
}

const studentColumns = { id: student.id, personId: student.personId, code: student.code, status: student.status, fullName: person.fullName, fullNameAr: person.fullNameAr }

@Controller("sections")
export class RostersController {
  @Get(":id")
  roster(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertViewSchool(auth, s.schoolId)
      const students = await tx
        .select({ ...studentColumns, since: enrollment.startsOn })
        .from(enrollment)
        .innerJoin(student, and(eq(student.personId, enrollment.personId), eq(student.schoolId, s.schoolId)))
        .innerJoin(person, eq(person.id, student.personId))
        .where(and(eq(enrollment.sectionId, id), active))
        .orderBy(asc(person.fullName))
      const teachers = await tx
        .select({ personId: person.id, fullName: person.fullName, fullNameAr: person.fullNameAr, email: person.email })
        .from(enrollment)
        .innerJoin(person, eq(person.id, enrollment.personId))
        .where(and(eq(enrollment.sectionId, id), eq(enrollment.role, "teacher"), isNull(enrollment.endsOn)))
        .orderBy(asc(person.fullName))
      return { ...s, students, teachers }
    })
  }

  // Active students of the class's grade who aren't in it yet: the "add students" picker.
  @Get(":id/eligible")
  eligible(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertViewSchool(auth, s.schoolId)
      const inClass = tx.select({ p: enrollment.personId }).from(enrollment).where(and(eq(enrollment.sectionId, id), active))
      return tx
        .select(studentColumns)
        .from(student)
        .innerJoin(person, eq(person.id, student.personId))
        .where(and(eq(student.schoolId, s.schoolId), eq(student.gradeLevelId, s.grade.id), eq(student.status, "active"), notInArray(student.personId, inClass)))
        .orderBy(asc(person.fullName))
        .limit(500)
    })
  }

  @Post(":id/enrollments")
  enroll(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(enrollBody, body)
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertEditStudents(auth, s.schoolId)

      const picked = await tx
        .select({ id: student.id, personId: student.personId, status: student.status })
        .from(student)
        .where(
          b.allInGrade
            ? and(eq(student.schoolId, s.schoolId), eq(student.gradeLevelId, s.grade.id), eq(student.status, "active"))
            : and(eq(student.schoolId, s.schoolId), inArray(student.id, b.studentIds)),
        )
      const invalid = b.allInGrade ? [] : b.studentIds.filter((sid) => !picked.some((p) => p.id === sid && p.status === "active"))
      if (invalid.length) throw new BadRequestException({ message: "Only active students of this school can be enrolled", invalid })
      if (!picked.length) return { added: 0, alreadyEnrolled: 0 }

      // One class per subject per year (homeroom counts as a "subject" of its own).
      const conflicts = await tx
        .select({ personId: enrollment.personId, section: section.name })
        .from(enrollment)
        .innerJoin(section, eq(section.id, enrollment.sectionId))
        .where(
          and(
            active,
            inArray(enrollment.personId, picked.map((p) => p.personId)),
            eq(section.academicYearId, s.year.id),
            sql`${section.subjectId} is not distinct from ${s.section.subjectId}`,
            ne(section.id, id),
          ),
        )
      if (conflicts.length)
        throw new ConflictException({
          message: s.section.subjectId ? "Already in another class for this subject this year" : "Already in another homeroom this year",
          kind: s.section.subjectId ? "subject" : "homeroom",
          conflicts: conflicts.map((c) => ({ studentId: picked.find((p) => p.personId === c.personId)!.id, section: c.section })),
        })

      const added = await tx
        .insert(enrollment)
        .values(picked.map((p) => ({ tenantId: auth.tenantId, sectionId: id, personId: p.personId, role: "student", startsOn: sql`current_date` })))
        .onConflictDoUpdate({ target: [enrollment.sectionId, enrollment.personId], set: { endsOn: null, startsOn: sql`current_date` }, setWhere: isNotNull(enrollment.endsOn) })
        .returning({ personId: enrollment.personId })
      if (added.length) await emit(tx, "enrollment.added", { sectionId: id, personIds: added.map((a) => a.personId) })
      return { added: added.length, alreadyEnrolled: picked.length - added.length }
    })
  }

  // Teachers: anyone holding the teacher role at this school. No per-subject limit (co-teaching is normal).
  @Post(":id/teachers")
  async addTeacher(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { personId } = parse(z.object({ personId: z.uuid() }), body)
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertEditStudents(auth, s.schoolId)
      const [isTeacher] = await tx
        .select({ id: roleAssignment.id })
        .from(roleAssignment)
        .where(and(eq(roleAssignment.personId, personId), eq(roleAssignment.schoolId, s.schoolId), eq(roleAssignment.role, "teacher")))
      if (!isTeacher) throw new BadRequestException("Only teachers of this school can be assigned")
      const added = await tx
        .insert(enrollment)
        .values({ tenantId: auth.tenantId, sectionId: id, personId, role: "teacher", startsOn: sql`current_date` })
        .onConflictDoUpdate({ target: [enrollment.sectionId, enrollment.personId], set: { endsOn: null, role: "teacher", startsOn: sql`current_date` }, setWhere: isNotNull(enrollment.endsOn) })
        .returning({ personId: enrollment.personId })
      if (added.length) await emit(tx, "enrollment.added", { sectionId: id, personIds: [personId], role: "teacher" })
      return { added: added.length }
    })
  }

  @Delete(":id/teachers/:personId")
  @HttpCode(204)
  async removeTeacher(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Param("personId", ParseUUIDPipe) personId: string) {
    await withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertEditStudents(auth, s.schoolId)
      const ended = await tx
        .update(enrollment)
        .set({ endsOn: sql`current_date` })
        .where(and(eq(enrollment.sectionId, id), eq(enrollment.personId, personId), eq(enrollment.role, "teacher"), isNull(enrollment.endsOn)))
        .returning({ id: enrollment.id })
      if (!ended.length) throw new NotFoundException("Not a teacher of this class")
      await emit(tx, "enrollment.removed", { sectionId: id, personId, role: "teacher" })
    })
  }

  @Delete(":id/enrollments/:studentId")
  @HttpCode(204)
  async unenroll(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Param("studentId", ParseUUIDPipe) studentId: string) {
    await withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertEditStudents(auth, s.schoolId)
      const [st] = await tx.select({ personId: student.personId }).from(student).where(and(eq(student.id, studentId), eq(student.schoolId, s.schoolId)))
      const ended = st
        ? await tx
            .update(enrollment)
            .set({ endsOn: sql`current_date` })
            .where(and(eq(enrollment.sectionId, id), eq(enrollment.personId, st.personId), active))
            .returning({ id: enrollment.id })
        : []
      if (!ended.length) throw new NotFoundException("Student is not in this class")
      await emit(tx, "enrollment.removed", { sectionId: id, personId: st!.personId })
    })
  }
}
