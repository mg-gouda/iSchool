// Needs: db migrated + setup + seed, and `pnpm build` (imports the compiled outbox worker).
import assert from "node:assert/strict"
import { after, test } from "node:test"
import postgres from "postgres"
import { pg as appPool } from "../dist/db/client.js"
import { drainOutbox } from "../dist/outbox/outbox.js"

const DEMO = "10000000-0000-4000-8000-000000000001"
const ADMIN = "30000000-0000-4000-8000-000000000001"
const app = postgres(process.env.DATABASE_URL, { max: 1 })
after(() => Promise.all([app.end(), appPool.end()]))

const asTenant = (fn, actor = ADMIN) =>
  app.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${DEMO}, true), set_config('app.actor_id', ${actor}, true)`
    return fn(tx)
  })
const auditFor = (id) => asTenant((tx) => tx`select action, actor_id, diff from core.audit_log where entity = 'person' and entity_id = ${id} order by id`)

test("audit: insert/update/delete logged with actor and column-level diff", async () => {
  const [{ id }] = await asTenant((tx) => tx`insert into core.person (tenant_id, full_name) values (${DEMO}, 'Audit Probe') returning id`)
  await asTenant((tx) => tx`update core.person set full_name = 'Audit Probe 2' where id = ${id}`)
  await asTenant((tx) => tx`update core.person set full_name = 'Audit Probe 2' where id = ${id}`) // no-op → not logged
  await asTenant((tx) => tx`delete from core.person where id = ${id}`)

  const rows = await auditFor(id)
  assert.deepEqual(rows.map((r) => r.action), ["insert", "update", "delete"])
  assert.ok(rows.every((r) => r.actor_id === ADMIN))
  assert.deepEqual(rows[1].diff, { full_name: ["Audit Probe", "Audit Probe 2"] })
  assert.equal(rows[2].diff.full_name, "Audit Probe 2")
})

test("audit: every tenant table (all module schemas) has the audit trigger", async () => {
  const missing = await app`
    select c.table_schema || '.' || c.table_name as t from information_schema.columns c
    where c.table_schema in ('core', 'sms', 'lms') and c.column_name = 'tenant_id' and c.table_name not in ('audit_log', 'outbox')
      and not exists (select 1 from pg_trigger t where t.tgrelid = (c.table_schema || '.' || c.table_name)::regclass and t.tgname = 'audit')`
  assert.deepEqual(missing.map((r) => r.t), [], "add the audit trigger in a migration (see drizzle/0003_students.sql)")
})

// Unique topics so the running API's worker (which only claims topics it has handlers for) never touches these rows.
const topic = (name) => `test.${name}.${Date.now()}`
const emit = (t, payload) => asTenant((tx) => tx`insert into core.outbox (tenant_id, topic, payload) values (${DEMO}, ${t}, ${tx.json(payload)}) returning id`)
const row = (id) => app`select processed_at, attempts, last_error, available_at > now() as delayed from core.outbox where id = ${id}`.then((r) => r[0])

test("outbox: handler receives event, row marked processed", async () => {
  const t = topic("ok")
  const [{ id }] = await emit(t, { sectionId: "abc" })
  const seen = []
  await drainOutbox(new Map([[t, async (e) => void seen.push(e)]]))
  assert.equal(seen.length, 1)
  assert.equal(seen[0].tenantId, DEMO)
  assert.deepEqual(seen[0].payload, { sectionId: "abc" })
  assert.ok((await row(id)).processed_at)
})

test("outbox: failing handler → retried later with backoff, error kept", async () => {
  const t = topic("fail")
  const [{ id }] = await emit(t, {})
  await drainOutbox(new Map([[t, async () => { throw new Error("boom") }]]))
  const r = await row(id)
  assert.equal(r.processed_at, null)
  assert.equal(r.attempts, 1)
  assert.match(r.last_error, /boom/)
  assert.equal(r.delayed, true)
  // Not due yet → second drain skips it.
  assert.equal(await drainOutbox(new Map([[t, async () => {}]])), 0)
})

test("outbox: events without a handler wait instead of failing", async () => {
  const [{ id }] = await emit(topic("orphan"), {})
  await drainOutbox(new Map([["something.else", async () => {}]]))
  const r = await row(id)
  assert.equal(r.attempts, 0)
  assert.equal(r.processed_at, null)
})
