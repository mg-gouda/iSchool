// Course outline: units + lessons. Needs API + Keycloak + Mailpit up, DB seeded.
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { activate, call, DEMO, DEMO_SCHOOL, loginFor, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = `outline.${run}@demo.school`
const STUDENT = `okid.${run}@demo.school`
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())
const S = {}
const post = (p, b) => call(ADMIN, "POST", p, b)
const T = (m, p, b) => call(TEACHER, m, p, b)
const until = async (fn, ms = 20000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 400))) { const v = await fn(); if (v) return v }
  throw new Error("timed out")
}

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const year = st.years.find((y) => y.name === "2026–27").id
  const g = st.gradeLevels.find((x) => x.name === "Grade 2").id
  const sec = (await post(`/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year, gradeLevelId: g, subjectId: st.subjects.find((x) => x.code === "ENG").id, name: `English 2O-${run}` })).body.id
  const kid = (await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `OKid ${run}`, gradeLevelId: g, guardians: [{ fullName: "P", relation: "father", phone: `0109${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body
  await post(`/sections/${sec}/enrollments`, { studentIds: [kid.id] })
  const teacher = (await post(`/schools/${DEMO_SCHOOL}/staff`, { fullName: `Outline Teacher ${run}`, email: TEACHER, roles: ["teacher"] })).body.personId
  await post(`/sections/${sec}/teachers`, { personId: teacher })
  await activate(TEACHER)
  await loginFor(db, DEMO, kid.personId, STUDENT)
  S.course = (await until(async () => (await db`select id from lms.course where section_id = ${sec}`)[0])).id
  await T("PATCH", `/lms/courses/${S.course}`, { published: true })
})

test("teacher builds an outline; order follows creation, move swaps", async () => {
  const u1 = await T("POST", `/lms/courses/${S.course}/units`, { title: "Phonics" })
  assert.equal(u1.status, 201, JSON.stringify(u1.body))
  S.u1 = u1.body.id
  S.u2 = (await T("POST", `/lms/courses/${S.course}/units`, { title: "Reading" })).body.id
  S.l1 = (await T("POST", `/lms/units/${S.u1}/lessons`, { title: "Short vowels", body: "a e i o u", published: true })).body.id
  S.l2 = (await T("POST", `/lms/units/${S.u1}/lessons`, { title: "Long vowels" })).body.id
  assert.equal((await T("POST", `/lms/units/${S.u2}/move`, { dir: "up" })).status, 204)
  assert.equal((await T("POST", `/lms/lessons/${S.l2}/move`, { dir: "up" })).status, 204)
  assert.equal((await T("POST", `/lms/lessons/${S.l2}/move`, { dir: "up" })).status, 204) // already first: no-op
  const d = (await T("GET", `/lms/courses/${S.course}`)).body
  assert.deepEqual(d.units.map((u) => [u.title, u.lessons.map((l) => l.title)]), [["Reading", []], ["Phonics", ["Long vowels", "Short vowels"]]])
})

test("student sees only published lessons, empty units hidden; drafts 404", async () => {
  const d = (await call(STUDENT, "GET", `/lms/courses/${S.course}`)).body
  assert.deepEqual(d.units.map((u) => [u.title, u.lessons.map((l) => l.title)]), [["Phonics", ["Short vowels"]]])
  const l = (await call(STUDENT, "GET", `/lms/lessons/${S.l1}`)).body
  assert.deepEqual([l.title, l.body, l.canEdit, l.prev, l.next], ["Short vowels", "a e i o u", false, null, null])
  assert.equal((await call(STUDENT, "GET", `/lms/lessons/${S.l2}`)).status, 404)
  assert.equal((await call(STUDENT, "PATCH", `/lms/lessons/${S.l1}`, { title: "x" })).status, 403)
  assert.equal((await call(STUDENT, "POST", `/lms/courses/${S.course}/units`, { title: "x" })).status, 403)
})

test("teacher sees prev/next across drafts; publishing reveals the lesson", async () => {
  const l = (await T("GET", `/lms/lessons/${S.l1}`)).body
  assert.deepEqual([l.canEdit, l.prev?.id, l.next], [true, S.l2, null])
  await T("PATCH", `/lms/lessons/${S.l2}`, { published: true, body: "ai, ee, oa" })
  const s = (await call(STUDENT, "GET", `/lms/lessons/${S.l2}`)).body
  assert.deepEqual([s.body, s.next?.id], ["ai, ee, oa", S.l1])
})

test("unit delete refuses while it has lessons; lessons delete; audit records it", async () => {
  assert.equal((await T("DELETE", `/lms/units/${S.u1}`)).status, 409)
  assert.equal((await T("DELETE", `/lms/units/${S.u2}`)).status, 204)
  assert.equal((await T("DELETE", `/lms/lessons/${S.l2}`)).status, 204)
  const a = await db`select action from core.audit_log where entity = 'lesson' and entity_id = ${S.l2} order by id`
  assert.deepEqual(a.map((r) => r.action), ["insert", "update", "update", "delete"])
  assert.equal((await call("teacher@other.school", "GET", `/lms/lessons/${S.l1}`)).status, 404)
})
