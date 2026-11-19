import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import * as core from "./schema/core"

export const db = drizzle(postgres(process.env.DATABASE_URL!), { schema: core })
