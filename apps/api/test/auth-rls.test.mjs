// Needs: db pushed + setup + seed, Keycloak with realm import, API running (pnpm start).
import assert from "node:assert/strict"
import { after, test } from "node:test"
import postgres from "postgres"

const DEMO = "10000000-0000-4000-8000-000000000001"
const OTHER = "10000000-0000-4000-8000-000000000002"
const api = `http://localhost:${process.env.API_PORT ?? 4000}/v1`
const app = postgres(process.env.DATABASE_URL, { max: 1 })
after(() => app.end())

const asTenant = (tenantId, fn) =>
  app.begin(async (tx) => {
    if (tenantId) await tx`select set_config('app.tenant_id', ${tenantId}, true)`
    return fn(tx)
  })

test("RLS: no tenant set → tenant tables empty", async () => {
  const rows = await asTenant(null, (tx) => tx`select id from core.person`)
  assert.equal(rows.length, 0)
})

test("RLS: tenant sees only its own rows", async () => {
  const rows = await asTenant(DEMO, (tx) => tx`select tenant_id from core.person`)
  assert.ok(rows.length > 0)
  assert.ok(rows.every((r) => r.tenant_id === DEMO))
})

test("RLS: cannot write into another tenant", async () => {
  await assert.rejects(asTenant(DEMO, (tx) => tx`insert into core.person (tenant_id, full_name) values (${OTHER}, 'x')`), /row-level security/)
})

test("audit_log is append-only for app role", async () => {
  await assert.rejects(asTenant(DEMO, (tx) => tx`delete from core.audit_log`), /permission denied/)
})

const token = async (username) => {
  const res = await fetch(`${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}/protocol/openid-connect/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "password", client_id: "ischool-dev", username, password: "dev" }),
  })
  assert.equal(res.status, 200, await res.clone().text())
  return (await res.json()).access_token
}
const me = (t) => fetch(`${api}/me`, { headers: t ? { authorization: `Bearer ${t}` } : {} })

test("API: /me without token → 401, health is public", async () => {
  assert.equal((await me()).status, 401)
  assert.equal((await me("garbage")).status, 401)
  assert.equal((await fetch(`${api}/health`)).status, 200)
})

test("API: each login resolves to its own tenant", async () => {
  const demo = await (await me(await token("admin@demo.school"))).json()
  assert.equal(demo.tenantId, DEMO)
  assert.equal(demo.person.fullName, "Demo Admin")
  assert.deepEqual(demo.roles, [{ role: "tenant_admin", schoolId: null }])

  const other = await (await me(await token("teacher@other.school"))).json()
  assert.equal(other.tenantId, OTHER)
  assert.equal(other.roles[0].role, "teacher")
})
