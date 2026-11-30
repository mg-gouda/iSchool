// Daily attendance per class. Recorded by the class's teacher or by school staff (registrars/admins).
// Saving a day again corrects it (upsert); every save is audited.
import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Put, Query } from "@nestjs/common"
import { and, asc, count, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm"
import { z } from "zod"
import { assertViewSchool, canEditStudents, CurrentAuth, type Auth } from "../auth/auth"
import { isoDate, optionalText, parse, todayLocal } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { academicYear, enrollment, gradeLevel, person, section } from "../db/schema/core"
import { attendance, student } from "../db/schema/sms"
import { emit } from "../outbox/outbox"
import { sectionOr404 } from "./rosters.controller"

const STATUSES = ["present", "absent", "late", "excused"] as const
const dateQuery = z.object({ date: isoDate.optional() })
const saveBody = z.object({
  date: isoDate,
  marks: z.array(z.object({ studentId: z.uuid(), status: z.enum(STATUSES), note: optionalText(200) })).min(1).max(500),
})
const rangeQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() })

async function isSectionTeacher(tx: Tx, sectionId: string, personId: string) {
  const [row] = await tx
    .select({ id: enrollment.id })
    .from(enrollment)
    .where(and(eq(enrollment.sectionId, sectionId), eq(enrollment.personId, personId), eq(enrollment.role, "teacher"), isNull(enrollment.endsOn)))
  return !!row
}

const canRecord = async (tx: Tx, auth: Auth, sectionId: string, schoolId: string) => canEditStudents(auth, schoolId) || (await isSectionTeacher(tx, sectionId, auth.personId))

const tally = (rows: { status: string }[]) => Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length])) as Record<(typeof STATUSES)[number], number>

@Controller()
export class AttendanceController {
  @Get("sections/:id/attendance")
  day(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Query() query: unknown) {
    const date = parse(dateQuery, query).date ?? todayLocal()
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertViewSchool(auth, s.schoolId)
      const students = await tx
        .select({ studentId: student.id, personId: student.personId, code: student.code, fullName: person.fullName, fullNameAr: person.fullNameAr, status: attendance.status, note: attendance.note })
        .from(enrollment)
        .innerJoin(student, and(eq(student.personId, enrollment.personId), eq(student.schoolId, s.schoolId)))
        .innerJoin(person, eq(person.id, student.personId))
        .leftJoin(attendance, and(eq(attendance.sectionId, id), eq(attendance.personId, enrollment.personId), eq(attendance.date, date)))
        .where(and(eq(enrollment.sectionId, id), eq(enrollment.role, "student"), isNull(enrollment.endsOn)))
        .orderBy(asc(person.fullName))
      const marked = students.filter((x) => x.status) as { status: string }[]
      return {
        section: s.section, grade: s.grade, year: s.year, subject: s.subject, schoolId: s.schoolId, date, today: todayLocal(),
        canRecord: await canRecord(tx, auth, id, s.schoolId),
        taken: marked.length > 0,
        counts: tally(marked),
        students,
      }
    })
  }

  @Put("sections/:id/attendance")
  save(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(saveBody, body)
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      if (!(await canRecord(tx, auth, id, s.schoolId))) throw new ForbiddenException("Only this class's teacher or school staff can take attendance")
      if (b.date > todayLocal()) throw new BadRequestException({ message: "Attendance can't be recorded for a future date", code: "future" })
      if (b.date < s.year.startsOn || b.date > s.year.endsOn) throw new BadRequestException({ message: "Date is outside this class's academic year", code: "outside_year" })

      const roster = await tx
        .select({ studentId: student.id, personId: student.personId })
        .from(enrollment)
        .innerJoin(student, and(eq(student.personId, enrollment.personId), eq(student.schoolId, s.schoolId)))
        .where(and(eq(enrollment.sectionId, id), eq(enrollment.role, "student"), isNull(enrollment.endsOn), inArray(student.id, b.marks.map((m) => m.studentId))))
      const personOf = new Map(roster.map((r) => [r.studentId, r.personId]))
      const outside = b.marks.filter((m) => !personOf.has(m.studentId)).map((m) => m.studentId)
      if (outside.length) throw new BadRequestException({ message: "Some students aren't in this class", invalid: outside })

      await tx
        .insert(attendance)
        .values(b.marks.map((m) => ({ tenantId: auth.tenantId, sectionId: id, personId: personOf.get(m.studentId)!, date: b.date, status: m.status, note: m.note, recordedBy: auth.personId })))
        .onConflictDoUpdate({
          target: [attendance.sectionId, attendance.personId, attendance.date],
          set: { status: sql`excluded.status`, note: sql`excluded.note`, recordedBy: auth.personId, recordedAt: sql`now()` },
        })
      const of = (st: string) => b.marks.filter((m) => m.status === st).map((m) => personOf.get(m.studentId)!)
      // Messaging (P2c) notifies guardians of absences from this event.
      await emit(tx, "attendance.recorded", { sectionId: id, schoolId: s.schoolId, date: b.date, absent: of("absent"), late: of("late") })
      return { saved: b.marks.length, counts: tally(b.marks) }
    })
  }

  @Get("students/:id/attendance")
  history(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) studentId: string, @Query() query: unknown) {
    const q = parse(rangeQuery, query)
    return withTenant(auth, async (tx) => {
      const [st] = await tx.select().from(student).where(eq(student.id, studentId))
      if (!st) throw new BadRequestException("Student not found")
      assertViewSchool(auth, st.schoolId)
      const today = todayLocal()
      // Default range: the academic year that contains today (else everything up to today).
      const [year] = await tx.select().from(academicYear).where(and(eq(academicYear.schoolId, st.schoolId), lte(academicYear.startsOn, today), gte(academicYear.endsOn, today)))
      const from = q.from ?? year?.startsOn ?? "1900-01-01"
      const to = q.to ?? today
      const rows = await tx
        .select({ date: attendance.date, status: attendance.status, note: attendance.note, section: section.name })
        .from(attendance)
        .innerJoin(section, eq(section.id, attendance.sectionId))
        .where(and(eq(attendance.personId, st.personId), gte(attendance.date, from), lte(attendance.date, to)))
        .orderBy(sql`${attendance.date} desc`)
      return { from, to, counts: tally(rows), records: rows.filter((r) => r.status !== "present") }
    })
  }

  // Who has taken attendance today: one row per homeroom of the year that contains the date.
  @Get("schools/:id/attendance")
  overview(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Query() query: unknown) {
    assertViewSchool(auth, schoolId)
    const date = parse(dateQuery, query).date ?? todayLocal()
    return withTenant(auth, async (tx) => {
      const [year] = await tx.select().from(academicYear).where(and(eq(academicYear.schoolId, schoolId), lte(academicYear.startsOn, date), gte(academicYear.endsOn, date)))
      if (!year) return { date, year: null, classes: [] }
      const homerooms = await tx
        .select({ id: section.id, name: section.name, grade: gradeLevel.name, ordinal: gradeLevel.ordinal })
        .from(section)
        .innerJoin(gradeLevel, eq(gradeLevel.id, section.gradeLevelId))
        .where(and(eq(section.academicYearId, year.id), isNull(section.subjectId)))
        .orderBy(asc(gradeLevel.ordinal), asc(section.name))
      const ids = homerooms.map((h) => h.id)
      const [sizes, marks, mine] = ids.length
        ? await Promise.all([
            tx.select({ id: enrollment.sectionId, n: count() }).from(enrollment).where(and(inArray(enrollment.sectionId, ids), eq(enrollment.role, "student"), isNull(enrollment.endsOn))).groupBy(enrollment.sectionId),
            tx.select({ id: attendance.sectionId, status: attendance.status, n: count() }).from(attendance).where(and(inArray(attendance.sectionId, ids), eq(attendance.date, date))).groupBy(attendance.sectionId, attendance.status),
            tx.select({ id: enrollment.sectionId }).from(enrollment).where(and(inArray(enrollment.sectionId, ids), eq(enrollment.personId, auth.personId), eq(enrollment.role, "teacher"), isNull(enrollment.endsOn))),
          ])
        : [[], [], []]
      const n = (id: string, status?: string) => marks.filter((m) => m.id === id && (!status || m.status === status)).reduce((a, m) => a + m.n, 0)
      return {
        date,
        year: { id: year.id, name: year.name },
        canRecordAll: canEditStudents(auth, schoolId),
        classes: homerooms.map((h) => ({
          ...h, students: sizes.find((x) => x.id === h.id)?.n ?? 0, taken: n(h.id) > 0, absent: n(h.id, "absent"), late: n(h.id, "late"), mine: mine.some((x) => x.id === h.id),
        })),
      }
    })
  }
}
