import { Controller, Get } from "@nestjs/common"
import { eq } from "drizzle-orm"
import { CurrentAuth, type Auth } from "../auth/auth"
import { withTenant } from "../db/client"
import { person } from "../db/schema/core"

@Controller("me")
export class MeController {
  @Get()
  async me(@CurrentAuth() auth: Auth) {
    const [me] = await withTenant(auth.tenantId, (tx) => tx.select().from(person).where(eq(person.id, auth.personId)))
    return { tenantId: auth.tenantId, person: me, roles: auth.roles }
  }
}
