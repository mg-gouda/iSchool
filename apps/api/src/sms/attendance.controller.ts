// Attendance per class: the daily register (homerooms, period = null) or one timetabled lesson (period set).
// Recorded by the class's teacher or school staff; saving again corrects it (upsert); every save is audited.
import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Put, Query } from "@nestjs/common"
import { and, asc, count, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm"
import { z } from "zod"
import { assertViewSchool, canEditStudents, CurrentAuth, type Auth } from "../auth/auth"
import { isoDate, optionalText, parse, todayLocal } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { academicYear, enrollment, gradeLevel, person, section } from "../db/schema/core"
import { attendance, period, scheduleEntry, student } from "../db/schema/sms"
import { emit } from "../outbox/outbox"
import { sectionOr404 } from "./rosters.controller"

const STATUSES = ["present", "absent", "late", "excused"] as const
const dateQuery = z.object({ date: isoDate.optional(), period: z.uuid().optional() })
const saveBody = z.object({
  date: isoDate,
  periodId: z.uuid().nullish(),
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

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay()

// The class's lessons on that date (from the timetable), in period order.
const lessonsOn = (tx: Tx, sectionId: string, date: string) =>
  tx
    .select({ periodId: period.id, name: period.name, startsAt: period.startsAt, endsAt: period.endsAt, room: scheduleEntry.room })
    .from(scheduleEntry)
    .innerJoin(period, eq(period.id, scheduleEntry.periodId))
    .where(and(eq(scheduleEntry.sectionId, sectionId), eq(scheduleEntry.weekday, weekdayOf(date))))
    .orderBy(asc(period.ordinal))

// Daily register only for homerooms; a lesson only when the timetable has the class in that period that day.
function checkSlot(isHomeroom: boolean, periodId: string | null | undefined, lessons: { periodId: string }[]) {
  if (!periodId && !isHomeroom) throw new BadRequestException({ message: "Subject classes take attendance per lesson: choose a period", code: "needs_period" })
  if (periodId && !lessons.some((l) => l.periodId === periodId)) throw new BadRequestException({ message: "This class isn't timetabled in that period on that day", code: "not_scheduled" })
}
const samePeriod = (periodId: string | null | undefined) => (periodId ? eq(attendance.periodId, periodId) : isNull(attendance.periodId))
const hhmm = (l: { startsAt: string; endsAt: string }) => ({ startsAt: l.startsAt.slice(0, 5), endsAt: l.endsAt.slice(0, 5) })

const tally = (rows: { status: string }[]) => Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length])) as Record<(typeof STATUSES)[number], number>

@Controller()
export class AttendanceController {
  @Get("sections/:id/attendance")
  day(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Query() query: unknown) {
    const q = parse(dateQuery, query)
    const date = q.date ?? todayLocal()
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertViewSchool(auth, s.schoolId)
      const isHomeroom = !s.section.subjectId
      const lessons = (await lessonsOn(tx, id, date)).map((l) => ({ ...l, ...hhmm(l) }))
      // No period asked: homerooms show the daily register; subject classes their first lesson that day.
      const periodId = q.period ?? (isHomeroom ? null : (lessons[0]?.periodId ?? null))
      // A subject class on a day without lessons: nothing to record, but still a valid (read-only) view.
      if (periodId || (!isHomeroom && q.period)) checkSlot(isHomeroom, periodId, lessons)
      const students = await tx
        .select({ studentId: student.id, personId: student.personId, code: student.code, fullName: person.fullName, fullNameAr: person.fullNameAr, status: attendance.status, note: attendance.note })
        .from(enrollment)
        .innerJoin(student, and(eq(student.personId, enrollment.personId), eq(student.schoolId, s.schoolId)))
        .innerJoin(person, eq(person.id, student.personId))
        .leftJoin(attendance, and(eq(attendance.sectionId, id), eq(attendance.personId, enrollment.personId), eq(attendance.date, date), samePeriod(periodId)))
        .where(and(eq(enrollment.sectionId, id), eq(enrollment.role, "student"), isNull(enrollment.endsOn)))
        .orderBy(asc(person.fullName))
      const marked = students.filter((x) => x.status) as { status: string }[]
      return {
        section: s.section, grade: s.grade, year: s.year, subject: s.subject, schoolId: s.schoolId, date, today: todayLocal(),
        periodId, isHomeroom, lessons,
        canRecord: (isHomeroom || !!periodId) && (await canRecord(tx, auth, id, s.schoolId)),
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
      checkSlot(!s.section.subjectId, b.periodId, await lessonsOn(tx, id, b.date))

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
        .values(b.marks.map((m) => ({ tenantId: auth.tenantId, sectionId: id, personId: personOf.get(m.studentId)!, date: b.date, periodId: b.periodId ?? null, status: m.status, note: m.note, recordedBy: auth.personId })))
        .onConflictDoUpdate({
          target: [attendance.sectionId, attendance.personId, attendance.date, attendance.periodId],
          set: { status: sql`excluded.status`, note: sql`excluded.note`, recordedBy: auth.personId, recordedAt: sql`now()` },
        })
      const of = (st: string) => b.marks.filter((m) => m.status === st).map((m) => personOf.get(m.studentId)!)
      // Guardian notices (P2c) react to the daily register only (periodId null), never to single lessons.
      await emit(tx, "attendance.recorded", { sectionId: id, schoolId: s.schoolId, date: b.date, periodId: b.periodId ?? null, absent: of("absent"), late: of("late") })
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
        .select({ date: attendance.date, status: attendance.status, note: attendance.note, section: section.name, period: period.name })
        .from(attendance)
        .innerJoin(section, eq(section.id, attendance.sectionId))
        .leftJoin(period, eq(period.id, attendance.periodId))
        .where(and(eq(attendance.personId, st.personId), gte(attendance.date, from), lte(attendance.date, to)))
        .orderBy(sql`${attendance.date} desc`)
      // Counts = daily register (one per school day); lesson marks only appear in the list.
      return { from, to, counts: tally(rows.filter((r) => !r.period)), records: rows.filter((r) => r.status !== "present") }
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
            tx.select({ id: attendance.sectionId, status: attendance.status, n: count() }).from(attendance).where(and(inArray(attendance.sectionId, ids), eq(attendance.date, date), isNull(attendance.periodId))).groupBy(attendance.sectionId, attendance.status),
            tx.select({ id: enrollment.sectionId }).from(enrollment).where(and(inArray(enrollment.sectionId, ids), eq(enrollment.personId, auth.personId), eq(enrollment.role, "teacher"), isNull(enrollment.endsOn))),
          ])
        : [[], [], []]
      // The signed-in teacher's lessons that day, from the timetable, with whether each was taken.
      const lessons = await tx
        .select({ sectionId: section.id, section: section.name, periodId: period.id, period: period.name, startsAt: period.startsAt, endsAt: period.endsAt, ordinal: period.ordinal, room: scheduleEntry.room })
        .from(scheduleEntry)
        .innerJoin(period, eq(period.id, scheduleEntry.periodId))
        .innerJoin(section, eq(section.id, scheduleEntry.sectionId))
        .innerJoin(enrollment, and(eq(enrollment.sectionId, section.id), eq(enrollment.personId, auth.personId), eq(enrollment.role, "teacher"), isNull(enrollment.endsOn)))
        .where(and(eq(section.academicYearId, year.id), eq(scheduleEntry.weekday, weekdayOf(date))))
        .orderBy(asc(period.ordinal))
      const taken = lessons.length
        ? await tx
            .selectDistinct({ sectionId: attendance.sectionId, periodId: attendance.periodId })
            .from(attendance)
            .where(and(eq(attendance.date, date), inArray(attendance.sectionId, lessons.map((l) => l.sectionId))))
        : []
      const n = (id: string, status?: string) => marks.filter((m) => m.id === id && (!status || m.status === status)).reduce((a, m) => a + m.n, 0)
      return {
        date,
        year: { id: year.id, name: year.name },
        canRecordAll: canEditStudents(auth, schoolId),
        myLessons: lessons.map((l) => ({ ...l, ...hhmm(l), taken: taken.some((t) => t.sectionId === l.sectionId && t.periodId === l.periodId) })),
        classes: homerooms.map((h) => ({
          ...h, students: sizes.find((x) => x.id === h.id)?.n ?? 0, taken: n(h.id) > 0, absent: n(h.id, "absent"), late: n(h.id, "late"), mine: mine.some((x) => x.id === h.id),
        })),
      }
    })
  }
}
