import { Controller, Get } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { db } from "../db/client"

@Controller("health")
export class HealthController {
  @Get()
  async check() {
    await db.execute(sql`select 1`)
    return { ok: true }
  }
}
