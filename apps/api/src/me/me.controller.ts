import { Controller, Get } from "@nestjs/common"
import { eq } from "drizzle-orm"
import { CurrentAuth, type Auth } from "../auth/auth"
import { withTenant } from "../db/client"
import { person, tenant } from "../db/schema/core"

@Controller("me")
export class MeController {
  @Get()
  async me(@CurrentAuth() auth: Auth) {
    const [row] = await withTenant(auth, (tx) =>
      tx.select({ person, tenantName: tenant.name }).from(person).innerJoin(tenant, eq(tenant.id, person.tenantId)).where(eq(person.id, auth.personId)),
    )
    return { tenantId: auth.tenantId, tenantName: row.tenantName, person: row.person, roles: auth.roles }
  }
}
