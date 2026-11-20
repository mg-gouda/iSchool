import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import * as core from "./schema/core"

// Connects as non-superuser `ischool_app`: tenant-scoped tables return nothing outside withTenant().
export const pg = postgres(process.env.DATABASE_URL!)
export const db = drizzle(pg, { schema: core })

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
// `Auth` satisfies this, so route handlers just pass it through. personId omitted = system write.
export type TenantCtx = { tenantId: string; personId?: string }

// Every tenant-scoped read/write goes through here; RLS + audit actor key off these tx-local settings.
export const withTenant = <T>(ctx: TenantCtx, fn: (tx: Tx) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${ctx.tenantId}, true), set_config('app.actor_id', ${ctx.personId ?? ""}, true)`)
    return fn(tx)
  })
