import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import { eq, sql } from "drizzle-orm"
import { createRemoteJWKSet, jwtVerify } from "jose"
import { db, withTenant } from "../db/client"
import { roleAssignment } from "../db/schema/core"
import type { Auth, Role } from "./auth"

const issuer = `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM ?? "ischool"}`
const jwks = createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`))
// ischool-dev = password-grant client for tests; never accepted in prod.
const clients = new Set(process.env.NODE_ENV === "production" ? ["ischool-web"] : ["ischool-web", "ischool-dev"])

// Global: every route needs a valid Keycloak token + iSchool account unless @Public().
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const meta = <T>(key: string) => this.reflector.getAllAndOverride<T>(key, [ctx.getHandler(), ctx.getClass()])
    if (meta<boolean>("public")) return true

    const req = ctx.switchToHttp().getRequest()
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1]
    if (!token) throw new UnauthorizedException()
    const { payload } = await jwtVerify(token, jwks, { issuer }).catch(() => {
      throw new UnauthorizedException()
    })
    if (!payload.sub || !clients.has(payload.azp as string)) throw new UnauthorizedException()

    const [account] = await db.execute<{ tenant_id: string; person_id: string }>(sql`select * from core.resolve_account(${payload.sub})`)
    if (!account) throw new ForbiddenException("No iSchool account for this login")

    const roles = await withTenant({ tenantId: account.tenant_id, personId: account.person_id }, (tx) =>
      tx.select({ role: roleAssignment.role, schoolId: roleAssignment.schoolId }).from(roleAssignment).where(eq(roleAssignment.personId, account.person_id)),
    )
    req.auth = { sub: payload.sub, tenantId: account.tenant_id, personId: account.person_id, roles } as Auth

    const need = meta<Role[]>("roles")
    if (need && !roles.some((r) => need.includes(r.role as Role))) throw new ForbiddenException()
    return true
  }
}
