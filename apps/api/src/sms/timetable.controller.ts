// Bell schedule + manual timetable. A class (section) is placed in weekday × period slots; before saving,
// the API names any clash: the same teacher, the same students, or the same room in that slot.
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from "@nestjs/common"
import { and, asc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm"
import { z } from "zod"
import { assertEditStudents, assertManageSchool, assertViewSchool, CurrentAuth, type Auth } from "../auth/auth"
import { optionalText, parse, text } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { academicYear, enrollment, person, section, subject } from "../db/schema/core"
import { attendance, period, scheduleEntry, schoolWeek, student } from "../db/schema/sms"
import { sectionOr404 } from "./rosters.controller"
import { schoolOr404 } from "./school"

const DEFAULT_DAYS = [0, 1, 2, 3, 4] // Sun–Thu
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM")
const bellBody = z
  .object({
    days: z.array(z.number().int().min(0).max(6)).min(1).transform((d) => [...new Set(d)].sort()),
    periods: z.array(z.object({ id: z.uuid().nullish(), name: text(40), startsAt: hhmm, endsAt: hhmm })).min(1).max(14),
  })
  .refine((b) => b.periods.every((p, i) => p.startsAt < p.endsAt && (i === 0 || b.periods[i - 1].endsAt <= p.startsAt)), {
    message: "periods must be in order and not overlap",
    path: ["periods"],
  })
const placeBody = z.object({ weekday: z.number().int().min(0).max(6), periodId: z.uuid(), room: optionalText(40) })

const activeAs = (role: string) => and(eq(enrollment.role, role), isNull(enrollment.endsOn))

async function bell(tx: Tx, schoolId: string) {
  const [week] = await tx.select().from(schoolWeek).where(eq(schoolWeek.schoolId, schoolId))
  const periods = await tx.select().from(period).where(eq(period.schoolId, schoolId)).orderBy(asc(period.ordinal))
  return { days: week?.days ?? DEFAULT_DAYS, periods: periods.map((p) => ({ ...p, startsAt: p.startsAt.slice(0, 5), endsAt: p.endsAt.slice(0, 5) })) }
}

// Entries of the given classes, with subject + teacher names for display.
async function entriesFor(tx: Tx, sectionIds: string[]) {
  if (!sectionIds.length) return []
  const rows = await tx
    .select({
      id: scheduleEntry.id, sectionId: section.id, section: section.name, weekday: scheduleEntry.weekday, periodId: scheduleEntry.periodId, room: scheduleEntry.room,
      subjectCode: subject.code, subjectName: subject.name, subjectNameAr: subject.nameAr,
    })
    .from(scheduleEntry)
    .innerJoin(section, eq(section.id, scheduleEntry.sectionId))
    .leftJoin(subject, eq(subject.id, section.subjectId))
    .where(inArray(scheduleEntry.sectionId, sectionIds))
  const teachers = await tx
    .select({ sectionId: enrollment.sectionId, name: person.fullName, nameAr: person.fullNameAr })
    .from(enrollment)
    .innerJoin(person, eq(person.id, enrollment.personId))
    .where(and(inArray(enrollment.sectionId, [...new Set(rows.map((r) => r.sectionId))].concat(sectionIds)), activeAs("teacher")))
  return rows.map((r) => ({ ...r, teachers: teachers.filter((t) => t.sectionId === r.sectionId).map(({ name, nameAr }) => ({ name, nameAr })) }))
}

// Classes that share at least one student with `sectionId` (what those students actually sit through), plus itself.
async function overlapping(tx: Tx, sectionId: string) {
  const mine = tx.select({ p: enrollment.personId }).from(enrollment).where(and(eq(enrollment.sectionId, sectionId), activeAs("student")))
  const rows = await tx.selectDistinct({ id: enrollment.sectionId }).from(enrollment).where(and(inArray(enrollment.personId, mine), activeAs("student")))
  return [...new Set([sectionId, ...rows.map((r) => r.id)])]
}

@Controller()
export class TimetableController {
  @Get("schools/:id/bell")
  getBell(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string) {
    assertViewSchool(auth, schoolId)
    return withTenant(auth, (tx) => bell(tx, schoolId))
  }

  // Replace the bell schedule. Periods keep their ids (and placements) when edited; removing a used period is refused.
  @Put("schools/:id/bell")
  setBell(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Body() body: unknown) {
    assertManageSchool(auth, schoolId)
    const b = parse(bellBody, body)
    return withTenant(auth, async (tx) => {
      await schoolOr404(tx, schoolId)
      await tx.insert(schoolWeek).values({ tenantId: auth.tenantId, schoolId, days: b.days }).onConflictDoUpdate({ target: schoolWeek.schoolId, set: { days: b.days } })
      const keep = b.periods.map((p) => p.id).filter((x): x is string => !!x)
      const removed = await tx.select({ id: period.id }).from(period).where(and(eq(period.schoolId, schoolId), keep.length ? notInArray(period.id, keep) : undefined))
      if (removed.length) {
        const ids = removed.map((r) => r.id)
        const [used] = await tx.select({ id: scheduleEntry.id }).from(scheduleEntry).where(inArray(scheduleEntry.periodId, ids)).limit(1)
        if (used) throw new ConflictException({ message: "A removed period still has classes in the timetable. Move them first.", code: "period_in_use" })
        // Attendance history points at periods; keep them (rename instead of removing).
        const [taken] = await tx.select({ id: attendance.id }).from(attendance).where(inArray(attendance.periodId, ids)).limit(1)
        if (taken) throw new ConflictException({ message: "A removed period has attendance history. Rename it instead.", code: "period_has_attendance" })
        await tx.delete(period).where(inArray(period.id, removed.map((r) => r.id)))
      }
      // Shift ordinals out of the way first so the (school, ordinal) unique key can't collide mid-update.
      await tx.update(period).set({ ordinal: sql`${period.ordinal} + 1000` }).where(eq(period.schoolId, schoolId))
      for (const [i, p] of b.periods.entries()) {
        const values = { name: p.name, startsAt: p.startsAt, endsAt: p.endsAt, ordinal: i + 1 }
        if (p.id) {
          const [hit] = await tx.update(period).set(values).where(and(eq(period.id, p.id), eq(period.schoolId, schoolId))).returning({ id: period.id })
          if (!hit) throw new BadRequestException("Unknown period")
        } else await tx.insert(period).values({ ...values, tenantId: auth.tenantId, schoolId })
      }
      return bell(tx, schoolId)
    })
  }

  @Post("sections/:id/schedule")
  place(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(placeBody, body)
    return withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, id)
      assertEditStudents(auth, s.schoolId)
      const bs = await bell(tx, s.schoolId)
      if (!bs.days.includes(b.weekday)) throw new BadRequestException({ message: "The school is closed that day", code: "closed_day" })
      if (!bs.periods.some((p) => p.id === b.periodId)) throw new BadRequestException("Unknown period")

      // Everything else already in this slot, in the same academic year.
      const slot = await tx
        .select({ sectionId: scheduleEntry.sectionId, name: section.name, room: scheduleEntry.room })
        .from(scheduleEntry)
        .innerJoin(section, eq(section.id, scheduleEntry.sectionId))
        .where(and(eq(scheduleEntry.weekday, b.weekday), eq(scheduleEntry.periodId, b.periodId), eq(section.academicYearId, s.year.id), ne(section.id, id)))
      const conflicts: { type: "teacher" | "students" | "room"; section: string; detail: string }[] = []
      if (slot.length) {
        const others = slot.map((x) => x.sectionId)
        const nameOf = (sid: string) => slot.find((x) => x.sectionId === sid)!.name
        const teachers = await tx
          .select({ sectionId: enrollment.sectionId, name: person.fullName })
          .from(enrollment)
          .innerJoin(person, eq(person.id, enrollment.personId))
          .where(and(inArray(enrollment.sectionId, others), activeAs("teacher"), inArray(enrollment.personId, tx.select({ p: enrollment.personId }).from(enrollment).where(and(eq(enrollment.sectionId, id), activeAs("teacher"))))))
        for (const t of teachers) conflicts.push({ type: "teacher", section: nameOf(t.sectionId), detail: t.name })
        const shared = await tx
          .select({ sectionId: enrollment.sectionId, n: sql<number>`count(*)::int` })
          .from(enrollment)
          .where(and(inArray(enrollment.sectionId, others), activeAs("student"), inArray(enrollment.personId, tx.select({ p: enrollment.personId }).from(enrollment).where(and(eq(enrollment.sectionId, id), activeAs("student"))))))
          .groupBy(enrollment.sectionId)
        for (const x of shared) conflicts.push({ type: "students", section: nameOf(x.sectionId), detail: String(x.n) })
        if (b.room) for (const x of slot.filter((x) => x.room?.toLowerCase() === b.room!.toLowerCase())) conflicts.push({ type: "room", section: x.name, detail: b.room })
      }
      if (conflicts.length) throw new ConflictException({ message: "This slot clashes with another class", conflicts })

      const [created] = await tx
        .insert(scheduleEntry)
        .values({ tenantId: auth.tenantId, sectionId: id, weekday: b.weekday, periodId: b.periodId, room: b.room })
        .onConflictDoNothing()
        .returning()
      if (!created) throw new ConflictException({ message: "This class is already in that slot", conflicts: [] })
      return created
    })
  }

  @Delete("schedule/:entryId")
  @HttpCode(204)
  async remove(@CurrentAuth() auth: Auth, @Param("entryId", ParseUUIDPipe) entryId: string) {
    await withTenant(auth, async (tx) => {
      const [e] = await tx.select({ sectionId: scheduleEntry.sectionId }).from(scheduleEntry).where(eq(scheduleEntry.id, entryId))
      if (!e) throw new NotFoundException("Not in the timetable")
      assertEditStudents(auth, (await sectionOr404(tx, e.sectionId)).schoolId)
      await tx.delete(scheduleEntry).where(eq(scheduleEntry.id, entryId))
    })
  }

  // Week grid for a class (what its students sit through), a student, or the signed-in teacher.
  @Get("schools/:id/timetable")
  timetable(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Query() query: unknown) {
    assertViewSchool(auth, schoolId)
    const q = parse(z.object({ section: z.uuid().optional(), student: z.uuid().optional(), teacher: z.literal("me").optional() }), query)
    return withTenant(auth, async (tx) => {
      let ids: string[] = []
      if (q.section) ids = await overlapping(tx, (await sectionOr404(tx, q.section)).section.id)
      else if (q.student) {
        const [st] = await tx.select({ personId: student.personId }).from(student).where(and(eq(student.id, q.student), eq(student.schoolId, schoolId)))
        if (!st) throw new NotFoundException("Student not found")
        ids = (await tx.select({ id: enrollment.sectionId }).from(enrollment).where(and(eq(enrollment.personId, st.personId), activeAs("student")))).map((r) => r.id)
      } else if (q.teacher) {
        ids = (
          await tx
            .select({ id: enrollment.sectionId })
            .from(enrollment)
            .innerJoin(section, eq(section.id, enrollment.sectionId))
            .innerJoin(academicYear, eq(academicYear.id, section.academicYearId))
            .where(and(eq(enrollment.personId, auth.personId), activeAs("teacher"), eq(academicYear.schoolId, schoolId)))
        ).map((r) => r.id)
      }
      return { ...(await bell(tx, schoolId)), entries: await entriesFor(tx, ids) }
    })
  }
}
