// Logins for students and parents. Two ways in:
//  - invite: email link (same as staff); the person sets their own password.
//  - slip: username + one-time password for the office to print (young students have no email). Keycloak
//    forces a new password at first sign-in. iSchool returns the one-time password once and never stores it.
// Making a slip for an existing login resets its password the same way (forgotten-password path for the office).
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post } from "@nestjs/common"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { z } from "zod"
import { canEditStudents, CurrentAuth, type Auth } from "../auth/auth"
import { createUser, deleteUser, getUser, loginStatus, sendInvite, setTemporaryPassword, slipPassword } from "../common/keycloak"
import { parse } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { account, enrollment, guardianLink, person, school, tenant } from "../db/schema/core"
import { student } from "../db/schema/sms"
import { emit } from "../outbox/outbox"
import { sectionOr404 } from "./rosters.controller"

type Who = { personId: string; fullName: string; email: string | null; phone: string | null; schoolIds: string[]; code: string | null }
const appUrl = () => process.env.LMS_URL ?? "http://localhost:3201"

// A student (their school) or a guardian (their children's schools). Office rights in any of those schools are enough.
async function who(tx: Tx, personId: string): Promise<Who> {
  const [p] = await tx.select().from(person).where(eq(person.id, personId))
  if (!p) throw new NotFoundException("Person not found")
  const [st] = await tx.select({ schoolId: student.schoolId, code: student.code }).from(student).where(eq(student.personId, personId))
  const kids = st ? [] : await tx.select({ schoolId: student.schoolId }).from(guardianLink).innerJoin(student, eq(student.personId, guardianLink.studentId)).where(eq(guardianLink.guardianId, personId))
  const schoolIds = st ? [st.schoolId] : [...new Set(kids.map((k) => k.schoolId))]
  if (!schoolIds.length) throw new NotFoundException("Not a student or guardian")
  return { personId, fullName: p.fullName, email: p.email, phone: p.phone, schoolIds, code: st?.code ?? null }
}

async function ensureLogin(auth: Auth, personId: string, method: "invite" | "slip") {
  let created: string | undefined
  try {
    const r = await withTenant(auth, async (tx) => {
      const w = await who(tx, personId)
      if (!w.schoolIds.some((s) => canEditStudents(auth, s))) throw new ForbiddenException()
      const [acc] = await tx.select().from(account).where(eq(account.personId, personId))
      const [{ slug }] = await tx.select({ slug: tenant.slug }).from(tenant).where(eq(tenant.id, auth.tenantId))
      const [{ locale }] = await tx.select({ locale: school.locale }).from(school).where(eq(school.id, w.schoolIds[0]))
      if (acc) {
        const u = await getUser(acc.keycloakSub)
        if (method === "invite" && loginStatus(u) !== "invited") throw new ConflictException(loginStatus(u) === "active" ? "Already signed in; make a slip to reset the password" : "Login is disabled")
        if (method === "invite" && !u?.email) throw new BadRequestException({ message: "This login has no email; make a slip instead", code: "no_email" })
        return { sub: acc.keycloakSub, username: u?.username ?? null, isNew: false }
      }
      if (method === "invite" && !w.email) throw new BadRequestException({ message: "No email address; add one or make a slip", code: "no_email" })
      // Slip usernames: <group>-<student code> or <group>-<phone digits>; never the person's name.
      const base = `${slug}-${w.code ?? w.phone?.replace(/\D/g, "") ?? slipPassword().replace("-", "")}`
      for (const username of method === "invite" ? [undefined] : [base, `${base}-${slipPassword().slice(0, 2)}`]) {
        try {
          created = await createUser({ email: method === "invite" ? w.email : null, username, fullName: w.fullName, locale })
          break
        } catch (e) {
          if (!(e instanceof ConflictException) || username !== base) throw e
        }
      }
      await tx.insert(account).values({ tenantId: auth.tenantId, personId, keycloakSub: created! })
      await emit(tx, "login.created", { personId, method })
      return { sub: created!, username: method === "invite" ? w.email : base, isNew: true }
    })
    if (method === "invite") {
      await sendInvite(r.sub, appUrl())
      return { method, username: r.username, inviteSent: true }
    }
    const password = slipPassword()
    await setTemporaryPassword(r.sub, password)
    const u = await getUser(r.sub)
    return { method, username: u?.username ?? r.username, password }
  } catch (e) {
    if (created) await deleteUser(created)
    throw e
  }
}

@Controller()
export class LoginsController {
  // Student + guardians with their login status, for the student page.
  @Get("students/:id/logins")
  list(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) studentId: string) {
    return withTenant(auth, async (tx) => {
      const [st] = await tx.select().from(student).where(eq(student.id, studentId))
      if (!st || !canEditStudents(auth, st.schoolId)) throw new NotFoundException("Student not found")
      const people = await tx
        .select({ personId: person.id, fullName: person.fullName, fullNameAr: person.fullNameAr, email: person.email, phone: person.phone, relation: guardianLink.relation, sub: account.keycloakSub })
        .from(person)
        .leftJoin(guardianLink, and(eq(guardianLink.guardianId, person.id), eq(guardianLink.studentId, st.personId)))
        .leftJoin(account, eq(account.personId, person.id))
        .where(inArray(person.id, tx.select({ id: guardianLink.guardianId }).from(guardianLink).where(eq(guardianLink.studentId, st.personId)).union(tx.select({ id: person.id }).from(person).where(eq(person.id, st.personId)))))
        .orderBy(asc(guardianLink.relation))
      return Promise.all(
        people.map(async ({ sub, ...p }) => {
          const u = sub ? await getUser(sub) : null
          return { ...p, kind: p.personId === st.personId ? "student" : "guardian", login: loginStatus(u), username: u?.username ?? null }
        }),
      )
    })
  }

  @Post("people/:personId/login")
  create(@CurrentAuth() auth: Auth, @Param("personId", ParseUUIDPipe) personId: string, @Body() body: unknown) {
    const { method } = parse(z.object({ method: z.enum(["invite", "slip"]) }), body)
    return ensureLogin(auth, personId, method)
  }

  // First-day slips for a whole class: every enrolled student without a login yet.
  @Post("sections/:id/logins")
  async bulk(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) sectionId: string) {
    const students = await withTenant(auth, async (tx) => {
      const s = await sectionOr404(tx, sectionId)
      if (!canEditStudents(auth, s.schoolId)) throw new ForbiddenException()
      return tx
        .select({ studentId: student.id, personId: person.id, fullName: person.fullName, fullNameAr: person.fullNameAr, code: student.code })
        .from(enrollment)
        .innerJoin(student, and(eq(student.personId, enrollment.personId), eq(student.schoolId, s.schoolId)))
        .innerJoin(person, eq(person.id, student.personId))
        .leftJoin(account, eq(account.personId, person.id))
        .where(and(eq(enrollment.sectionId, sectionId), eq(enrollment.role, "student"), isNull(enrollment.endsOn), isNull(account.id)))
        .orderBy(asc(person.fullName))
    })
    const slips = []
    for (const s of students) slips.push({ ...s, ...(await ensureLogin(auth, s.personId, "slip")) })
    return slips
  }
}
