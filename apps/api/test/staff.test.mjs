// Needs API + Keycloak (with ischool-api service client) + Mailpit (:8026) up, DB seeded.
import assert from "node:assert/strict"
import { test } from "node:test"
import { call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const KC = process.env.KEYCLOAK_URL
const email = `teacher.${run}@demo.school`
const staffOf = async () => (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/staff`)).body
const mails = async (to) => (await (await fetch(`http://localhost:8026/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()).messages ?? []

// DEV ONLY: finish an invitation the way the email link would (set password, clear required actions).
async function activate(to) {
  const t = (await (await fetch(`${KC}/realms/master/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" }) })).json()).access_token
  const h = { authorization: `Bearer ${t}`, "content-type": "application/json" }
  const [u] = await (await fetch(`${KC}/admin/realms/ischool/users?exact=true&email=${encodeURIComponent(to)}`, { headers: h })).json()
  await fetch(`${KC}/admin/realms/ischool/users/${u.id}`, { method: "PUT", headers: h, body: JSON.stringify({ requiredActions: [], emailVerified: true }) })
  await fetch(`${KC}/admin/realms/ischool/users/${u.id}/reset-password`, { method: "PUT", headers: h, body: JSON.stringify({ type: "password", value: "dev", temporary: false }) })
}

let teacher
test("add teacher with invite: person + role + Keycloak user + invitation email", async () => {
  const res = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff`, { fullName: `Mona Teacher ${run}`, fullNameAr: "منى", email: email.toUpperCase(), roles: ["teacher"] })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  assert.deepEqual([res.body.reused, res.body.hasLogin, res.body.inviteSent], [false, true, true])
  teacher = res.body.personId
  const row = (await staffOf()).find((s) => s.personId === teacher)
  assert.equal(row.email, email, "email normalized to lower case")
  assert.deepEqual([row.roles, row.login], [["teacher"], "invited"])
  const [m] = await mails(email)
  assert.ok(m, "invitation email delivered to Mailpit")
})

test("same email again: reuses the person, adds the role, no second login", async () => {
  const res = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff`, { fullName: "Whatever", email, roles: ["staff"] })
  assert.equal(res.status, 201)
  assert.deepEqual([res.body.personId, res.body.reused, res.body.inviteSent], [teacher, true, false])
  assert.deepEqual((await staffOf()).find((s) => s.personId === teacher).roles.sort(), ["staff", "teacher"])
})

test("roles: replace; validation; group admin may grant school_admin", async () => {
  assert.equal((await call(ADMIN, "PATCH", `/schools/${DEMO_SCHOOL}/staff/${teacher}`, { roles: ["teacher"] })).status, 200)
  assert.equal((await call(ADMIN, "PATCH", `/schools/${DEMO_SCHOOL}/staff/${teacher}`, { roles: [] })).status, 400)
  assert.equal((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff`, { fullName: "X", email: "not-an-email", roles: ["teacher"] })).status, 400)
  const head = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff`, { fullName: `Head ${run}`, email: `head.${run}@demo.school`, roles: ["school_admin"], invite: false })
  assert.equal(head.status, 201)
  assert.equal(head.body.hasLogin, false)
  assert.equal((await staffOf()).find((s) => s.personId === head.body.personId).login, "none")
})

test("resend invitation; disable and re-enable login", async () => {
  assert.equal((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff/${teacher}/invite`)).status, 200)
  assert.ok((await mails(email)).length >= 2)
  assert.equal((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff/${teacher}/login`, { enabled: false })).status, 200)
  assert.equal((await staffOf()).find((s) => s.personId === teacher).login, "disabled")
  assert.equal((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff/${teacher}/invite`)).status, 409, "no invites while disabled")
  await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff/${teacher}/login`, { enabled: true })
  assert.equal((await staffOf()).find((s) => s.personId === teacher).login, "invited")
})

test("teacher assignment on a class; only teachers allowed", async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const sec = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/sections`, { academicYearId: st.years[0].id, gradeLevelId: st.gradeLevels[3].id, name: `T ${run}` })).body.id
  assert.equal((await call(ADMIN, "POST", `/sections/${sec}/teachers`, { personId: teacher })).status, 201)
  assert.deepEqual((await call(ADMIN, "GET", `/sections/${sec}`)).body.teachers.map((t) => t.personId), [teacher])
  const kid = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/students`, { fullName: `Kid ${run}`, guardians: [{ fullName: "P", relation: "father", phone: `0155${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body
  assert.equal((await call(ADMIN, "POST", `/sections/${sec}/teachers`, { personId: kid.personId })).status, 400)
  assert.equal((await call(ADMIN, "DELETE", `/sections/${sec}/teachers/${teacher}`)).status, 204)
  assert.deepEqual((await call(ADMIN, "GET", `/sections/${sec}`)).body.teachers, [])
})

test("provisioned login works and is scoped: teacher sees /me, can't manage staff", async () => {
  await activate(email)
  const me = await call(email, "GET", "/me")
  assert.equal(me.status, 200, JSON.stringify(me.body))
  assert.equal(me.body.person.id, teacher)
  assert.deepEqual(me.body.roles, [{ role: "teacher", schoolId: DEMO_SCHOOL }])
  assert.equal((await call(email, "GET", `/schools/${DEMO_SCHOOL}/staff`)).status, 200, "teachers can see colleagues")
  assert.equal((await call(email, "POST", `/schools/${DEMO_SCHOOL}/staff`, { fullName: "Y", email: `y.${run}@demo.school`, roles: ["teacher"] })).status, 403)
  assert.equal((await call(email, "POST", `/schools/${DEMO_SCHOOL}/students`, { fullName: "Z", guardians: [{ fullName: "P", relation: "father", phone: "01000000000" }] })).status, 403)
})
