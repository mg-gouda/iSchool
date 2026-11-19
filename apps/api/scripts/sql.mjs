// Usage: node scripts/sql.mjs file.sql [...] — runs as DATABASE_ADMIN_URL (superuser).
import { readFileSync } from "node:fs"
import postgres from "postgres"

const sql = postgres(process.env.DATABASE_ADMIN_URL, { onnotice: () => {} })
for (const f of process.argv.slice(2)) await sql.unsafe(readFileSync(f, "utf8"))
await sql.end()
