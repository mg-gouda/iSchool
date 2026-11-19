import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import * as core from "./schema/core"

// Connects as non-superuser `ischool_app`: tenant-scoped tables return nothing outside withTenant().
export const db = drizzle(postgres(process.env.DATABASE_URL!), { schema: core })

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// Every tenant-scoped read/write goes through here; RLS keys off the tx-local setting.
export const withTenant = <T>(tenantId: string, fn: (tx: Tx) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`)
    return fn(tx)
  })
