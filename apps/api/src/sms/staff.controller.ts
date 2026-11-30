// Staff = people with teacher / staff (registrar) / school_admin roles at a school, plus an optional login.
// Logins live in Keycloak; core.account maps the Keycloak user to the person.
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common"
import { and, asc, eq, inArray, notInArray } from "drizzle-orm"
import { z } from "zod"
import { assertManageSchool, assertViewSchool, CurrentAuth, type Auth } from "../auth/auth"
import { createUser, deleteUser, getUser, logoutUser, sendInvite, setEnabled } from "../common/keycloak"
import { blank, optionalText, parse, phone, text } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { account, person, roleAssignment, school } from "../db/schema/core"
import { emit } from "../outbox/outbox"
import { schoolOr404 } from "./school"

const STAFF_ROLES = ["teacher", "staff", "school_admin"] as const
const roles = z.array(z.enum(STAFF_ROLES)).min(1, "choose at least one role").transform((r) => [...new Set(r)])
const staffBody = z.object({ fullName: text(), fullNameAr: optionalText(), email: z.email().transform((e) => e.toLowerCase()), phone: blank(phone), roles, invite: z.boolean().default(true) })
const isTenantAdmin = (auth: Auth) => auth.roles.some((r) => r.role === "tenant_admin")
const appUrl = () => process.env.SMS_URL ?? "http://localhost:3200"

// Only group admins hand out (or take away) school-admin.
function assertCanGrant(auth: Auth, before: string[], after: string[]) {
  if (before.includes("school_admin") !== after.includes("school_admin") && !isTenantAdmin(auth)) throw new ForbiddenException("Only group admins can change school admins")
}

async function staffRoles(tx: Tx, schoolId: string, personId: string) {
  const rows = await tx
    .select({ role: roleAssignment.role })
    .from(roleAssignment)
    .where(and(eq(roleAssignment.schoolId, schoolId), eq(roleAssignment.personId, personId), inArray(roleAssignment.role, [...STAFF_ROLES])))
  return rows.map((r) => r.role)
}

type LoginStatus = "none" | "invited" | "active" | "disabled"
const statusOf = (u: Awaited<ReturnType<typeof getUser>>): LoginStatus => (!u ? "none" : !u.enabled ? "disabled" : u.requiredActions.length ? "invited" : "active")

@Controller("schools/:id/staff")
export class StaffController {
  @Get()
  async list(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string) {
    assertViewSchool(auth, schoolId)
    const rows = await withTenant(auth, (tx) =>
      tx
        .select({ personId: person.id, fullName: person.fullName, fullNameAr: person.fullNameAr, email: person.email, phone: person.phone, role: roleAssignment.role, keycloakSub: account.keycloakSub })
        .from(roleAssignment)
        .innerJoin(person, eq(person.id, roleAssignment.personId))
        .leftJoin(account, eq(account.personId, person.id))
        .where(and(eq(roleAssignment.schoolId, schoolId), inArray(roleAssignment.role, [...STAFF_ROLES])))
        .orderBy(asc(person.fullName)),
    )
    const byPerson = new Map<string, (typeof rows)[number] & { roles: string[] }>()
    for (const r of rows) byPerson.set(r.personId, { ...r, roles: [...(byPerson.get(r.personId)?.roles ?? []), r.role] })
    // ponytail: one Keycloak lookup per staff member; batch via the users search API if staff lists grow past a few hundred.
    return Promise.all(
      [...byPerson.values()].map(async ({ role: _, keycloakSub, ...s }) => ({ ...s, login: statusOf(keycloakSub ? await getUser(keycloakSub) : null) })),
    )
  }

  @Post()
  async add(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Body() body: unknown) {
    assertManageSchool(auth, schoolId)
    const b = parse(staffBody, body)
    let createdKc: string | undefined
    try {
      const result = await withTenant(auth, async (tx) => {
        const sch = await schoolOr404(tx, schoolId)
        // Same email = same human (a teacher who is also a parent keeps one record).
        let [p] = await tx.select({ id: person.id }).from(person).where(eq(person.email, b.email)).limit(1)
        if (!p) [p] = await tx.insert(person).values({ tenantId: auth.tenantId, fullName: b.fullName, fullNameAr: b.fullNameAr, email: b.email, phone: b.phone }).returning({ id: person.id })
        const before = await staffRoles(tx, schoolId, p.id)
        assertCanGrant(auth, before, [...new Set([...before, ...b.roles])])
        await tx.insert(roleAssignment).values(b.roles.map((role) => ({ tenantId: auth.tenantId, personId: p.id, role, schoolId }))).onConflictDoNothing()
        const [acc] = await tx.select().from(account).where(eq(account.personId, p.id))
        if (b.invite && !acc) {
          createdKc = await createUser({ email: b.email, fullName: b.fullName, locale: sch.locale })
          await tx.insert(account).values({ tenantId: auth.tenantId, personId: p.id, keycloakSub: createdKc })
        }
        await emit(tx, "staff.added", { personId: p.id, schoolId, roles: b.roles })
        return { personId: p.id, reused: before.length > 0, hasLogin: !!acc || !!createdKc }
      })
      // Email only after the DB commit, so an invitation never points at a rolled-back record.
      const inviteSent = createdKc ? await sendInvite(createdKc, appUrl()).then(() => true, () => false) : false
      return { ...result, inviteSent }
    } catch (e) {
      if (createdKc) await deleteUser(createdKc) // no orphan logins if the DB side failed
      throw e
    }
  }

  @Patch(":personId")
  async setRoles(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Param("personId", ParseUUIDPipe) personId: string, @Body() body: unknown) {
    assertManageSchool(auth, schoolId)
    const next = parse(z.object({ roles }), body).roles
    return withTenant(auth, async (tx) => {
      const before = await staffRoles(tx, schoolId, personId)
      if (!before.length) throw new NotFoundException("Not a staff member of this school")
      assertCanGrant(auth, before, next)
      if (personId === auth.personId && before.includes("school_admin") && !next.includes("school_admin")) throw new BadRequestException("You can't remove your own admin role")
      await tx.delete(roleAssignment).where(and(eq(roleAssignment.schoolId, schoolId), eq(roleAssignment.personId, personId), inArray(roleAssignment.role, [...STAFF_ROLES]), notInArray(roleAssignment.role, next)))
      await tx.insert(roleAssignment).values(next.map((role) => ({ tenantId: auth.tenantId, personId, role, schoolId }))).onConflictDoNothing()
      return { personId, roles: next }
    })
  }

  // Create a login for existing staff, or resend the invitation while it's still pending.
  @Post(":personId/invite")
  @HttpCode(200)
  async invite(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Param("personId", ParseUUIDPipe) personId: string) {
    assertManageSchool(auth, schoolId)
    let createdKc: string | undefined
    try {
      const sub = await withTenant(auth, async (tx) => {
        if (!(await staffRoles(tx, schoolId, personId)).length) throw new NotFoundException("Not a staff member of this school")
        const [p] = await tx.select().from(person).where(eq(person.id, personId))
        const [acc] = await tx.select().from(account).where(eq(account.personId, personId))
        if (acc) {
          const status = statusOf(await getUser(acc.keycloakSub))
          if (status !== "invited") throw new ConflictException(status === "active" ? "This person already uses their login" : "Login is disabled; enable it first")
          return acc.keycloakSub
        }
        if (!p.email) throw new BadRequestException("Add an email address first")
        const [sch] = await tx.select({ locale: school.locale }).from(school).where(eq(school.id, schoolId))
        createdKc = await createUser({ email: p.email, fullName: p.fullName, locale: sch.locale })
        await tx.insert(account).values({ tenantId: auth.tenantId, personId, keycloakSub: createdKc })
        return createdKc
      })
      await sendInvite(sub, appUrl())
      return { inviteSent: true }
    } catch (e) {
      if (createdKc) await deleteUser(createdKc)
      throw e
    }
  }

  @Post(":personId/login")
  @HttpCode(200)
  async setLogin(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Param("personId", ParseUUIDPipe) personId: string, @Body() body: unknown) {
    assertManageSchool(auth, schoolId)
    const { enabled } = parse(z.object({ enabled: z.boolean() }), body)
    if (!enabled && personId === auth.personId) throw new BadRequestException("You can't disable your own login")
    const sub = await withTenant(auth, async (tx) => {
      if (!(await staffRoles(tx, schoolId, personId)).length) throw new NotFoundException("Not a staff member of this school")
      const [acc] = await tx.select().from(account).where(eq(account.personId, personId))
      if (!acc) throw new NotFoundException("No login to change")
      await emit(tx, enabled ? "staff.login_enabled" : "staff.login_disabled", { personId, schoolId })
      return acc.keycloakSub
    })
    await setEnabled(sub, enabled)
    if (!enabled) await logoutUser(sub) // end their sessions now; access tokens still live ≤5 min
    return { enabled }
  }
}
