// Guardian notices. attendance.recorded → reconcile notices for that class/day from the *current* marks
// (so a one-student correction can't confuse it): create what's missing, cancel pending ones no longer true.
// A poller then sends due notices across tenants via sms.claim_notifications().
import { Controller, Get, Injectable, Logger, NotFoundException, OnApplicationShutdown, OnModuleInit, Param, ParseUUIDPipe, Query } from "@nestjs/common"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import { assertEditStudents, assertViewSchool, CurrentAuth, type Auth } from "../auth/auth"
import { isoDate, parse } from "../common/validate"
import { db, withTenant } from "../db/client"
import { guardianLink, person, school } from "../db/schema/core"
import { attendance, notification, student } from "../db/schema/sms"
import { OutboxService, type OutboxEvent } from "../outbox/outbox"
import { deliver } from "./channels"
import { render } from "./templates"

type Recorded = { sectionId: string; schoolId: string; date: string; periodId?: string | null }
const KIND = { absent: "absence", late: "late" } as const
const delayMinutes = () => Number(process.env.NOTIFY_DELAY_MINUTES ?? 10)

async function reconcile(e: OutboxEvent) {
  const { sectionId, schoolId, date, periodId } = e.payload as Recorded
  if (periodId) return // single lessons never message parents; the daily register does
  await withTenant({ tenantId: e.tenantId }, async (tx) => {
    const [sch] = await tx.select().from(school).where(eq(school.id, schoolId))
    const marks = await tx
      .select({ status: attendance.status, personId: attendance.personId, studentId: student.id, fullName: person.fullName, fullNameAr: person.fullNameAr })
      .from(attendance)
      .innerJoin(student, and(eq(student.personId, attendance.personId), eq(student.schoolId, schoolId)))
      .innerJoin(person, eq(person.id, attendance.personId))
      .where(and(eq(attendance.sectionId, sectionId), eq(attendance.date, date), isNull(attendance.periodId)))
    if (!sch || !marks.length) return

    const notify = marks.filter((m) => m.status === "absent" || m.status === "late")
    const guardians = notify.length
      ? await tx
          .select({ studentPersonId: guardianLink.studentId, id: person.id, phone: person.phone, email: person.email })
          .from(guardianLink)
          .innerJoin(person, eq(person.id, guardianLink.guardianId))
          .where(inArray(guardianLink.studentId, notify.map((m) => m.personId)))
      : []

    const wanted = notify.flatMap((m) => {
      const kind = KIND[m.status as keyof typeof KIND]
      const student = (sch.locale === "ar" && m.fullNameAr) || m.fullName
      const text = render(kind, sch.locale, { student, school: (sch.locale === "ar" && sch.nameAr) || sch.name, date })
      // SMS reaches Egyptian parents most reliably; email when there's no phone.
      return guardians
        .filter((g) => g.studentPersonId === m.personId && (g.phone || g.email))
        .map((g) => ({
          tenantId: e.tenantId, recipientId: g.id, studentId: m.studentId, kind, date,
          channel: g.phone ? "sms" : "email", address: (g.phone ?? g.email)!, locale: sch.locale, subject: text.subject, body: text.body,
        }))
    })

    // Cancel pending notices that no longer match a student's current mark.
    const current = new Map(marks.map((m) => [m.studentId, KIND[m.status as keyof typeof KIND] as string | undefined]))
    const pending = await tx
      .select({ id: notification.id, studentId: notification.studentId, kind: notification.kind })
      .from(notification)
      .where(and(eq(notification.date, date), eq(notification.status, "pending"), inArray(notification.studentId, [...current.keys()])))
    const stale = pending.filter((p) => current.get(p.studentId) !== p.kind).map((p) => p.id)
    if (stale.length) await tx.update(notification).set({ status: "cancelled" }).where(inArray(notification.id, stale))

    if (wanted.length)
      await tx
        .insert(notification)
        .values(wanted.map((w) => ({ ...w, sendAfter: sql`now() + make_interval(mins => ${delayMinutes()})` })))
        // Re-marked after a cancel: reopen the same row (still one notice per guardian/student/day/kind).
        .onConflictDoUpdate({
          target: [notification.recipientId, notification.studentId, notification.date, notification.kind, notification.channel],
          set: { status: "pending", sendAfter: sql`now() + make_interval(mins => ${delayMinutes()})`, attempts: 0, lastError: null },
          setWhere: eq(notification.status, "cancelled"),
        })
  })
}

type Claimed = { id: string; tenant_id: string; channel: string; address: string; subject: string | null; body: string; locale: string; attempts: number }

@Injectable()
export class NotificationsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger("Notifications")
  private timer?: NodeJS.Timeout
  private sending = false
  constructor(private readonly outbox: OutboxService) {}

  onModuleInit() {
    this.outbox.on("attendance.recorded", reconcile)
    this.timer = setInterval(() => void this.send(), Number(process.env.NOTIFY_POLL_SECONDS ?? 10) * 1000)
  }

  onApplicationShutdown() {
    clearInterval(this.timer)
  }

  async send() {
    if (this.sending) return
    this.sending = true
    try {
      const rows = (await db.execute(sql`select * from sms.claim_notifications(20)`)) as unknown as Claimed[]
      for (const r of rows) {
        const result = await deliver({ channel: r.channel, address: r.address, subject: r.subject, body: r.body, locale: r.locale }).then(
          () => null,
          (err: unknown) => String(err),
        )
        await withTenant({ tenantId: r.tenant_id }, (tx) =>
          tx
            .update(notification)
            .set(
              result === null
                ? { status: "sent", sentAt: sql`now()`, lastError: null }
                : // retry with backoff (2, 4, 8, 16 min); after 5 attempts it stays failed for staff to see
                  { status: r.attempts >= 5 ? "failed" : "pending", lastError: result, sendAfter: sql`now() + make_interval(mins => ${2 ** r.attempts})` },
            )
            .where(eq(notification.id, r.id)),
        )
        if (result) this.log.warn(`notice ${r.id} via ${r.channel} failed: ${result}`)
      }
    } catch (err) {
      this.log.error(err)
    } finally {
      this.sending = false
    }
  }
}

const columns = {
  id: notification.id, kind: notification.kind, date: notification.date, channel: notification.channel, address: notification.address,
  body: notification.body, status: notification.status, sendAfter: notification.sendAfter, sentAt: notification.sentAt, lastError: notification.lastError,
  recipient: person.fullName, recipientAr: person.fullNameAr, studentId: notification.studentId,
}

@Controller()
export class NotificationsController {
  @Get("students/:id/notifications")
  forStudent(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      const [st] = await tx.select({ schoolId: student.schoolId }).from(student).where(eq(student.id, id))
      if (!st) throw new NotFoundException("Student not found")
      assertViewSchool(auth, st.schoolId)
      return tx.select(columns).from(notification).innerJoin(person, eq(person.id, notification.recipientId)).where(eq(notification.studentId, id)).orderBy(desc(notification.createdAt)).limit(50)
    })
  }

  // Delivery log for the school office: "did the parent get told?"
  @Get("schools/:id/notifications")
  forSchool(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Query() query: unknown) {
    assertEditStudents(auth, schoolId)
    const q = parse(z.object({ date: isoDate.optional() }), query)
    return withTenant(auth, (tx) => {
      const studentName = (col: string) => sql<string | null>`(select p.${sql.raw(col)} from sms.student s join core.person p on p.id = s.person_id where s.id = ${notification.studentId})`
      return tx
        .select({ ...columns, student: studentName("full_name"), studentAr: studentName("full_name_ar") })
        .from(notification)
        .innerJoin(person, eq(person.id, notification.recipientId))
        .innerJoin(student, eq(student.id, notification.studentId))
        .where(and(eq(student.schoolId, schoolId), q.date ? eq(notification.date, q.date) : undefined))
        .orderBy(desc(notification.createdAt))
        .limit(200)
    })
  }
}
