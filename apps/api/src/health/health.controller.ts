import { Controller, Get } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { Public } from "../auth/auth"
import { db } from "../db/client"

@Public()
@Controller("health")
export class HealthController {
  @Get()
  async check() {
    await db.execute(sql`select 1`)
    return { ok: true }
  }
}
