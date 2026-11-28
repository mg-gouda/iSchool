// Needs API + Keycloak up, DB seeded (db:reset gives KG1–Grade 6 in the demo school).
import assert from "node:assert/strict"
import { after, test } from "node:test"
import postgres from "postgres"
import { call, DEMO_SCHOOL, OTHER_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = "teacher@other.school"
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())

const digits = () => String(Math.floor(1e7 + Math.random() * 9e7))
const fatherPhone = `010${digits()}`
const grade = async () => (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body.gradeLevels[2].id
const admit = (body) => call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/students`, body)
const kid = (name, guardians, extra = {}) => ({ fullName: `${name} ${run}`, fullNameAr: "طالب", birthDate: "2019-03-02", gender: "male", guardians, ...extra })
const father = (phone = fatherPhone) => ({ fullName: `Father ${run}`, relation: "father", phone })

let first
test("admit: student + two guardians, auto code, student.admitted event", async () => {
  const res = await admit(kid("Omar", [father(), { fullName: `Mother ${run}`, relation: "mother", email: `mother.${run}@example.com` }], { gradeLevelId: await grade() }))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  first = res.body
  assert.match(first.code, /^\d+$/, "numeric auto code")
  assert.deepEqual(first.guardians.map((g) => g.reused), [false, false])
  const [ev] = await db`select topic from core.outbox where payload->>'studentId' = ${first.id}`
  assert.equal(ev.topic, "student.admitted")
  const [audit] = await db`select actor_id from core.audit_log where entity = 'student' and entity_id = ${first.id}`
  assert.ok(audit.actor_id, "audited with actor")
})

test("sibling: same father (phone typed differently) is reused, siblings show both ways", async () => {
  const formatted = `${fatherPhone.slice(0, 3)} ${fatherPhone.slice(3, 7)}-${fatherPhone.slice(7)}`
  const res = await admit(kid("Laila", [father(formatted)]))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  assert.equal(res.body.guardians[0].reused, true)
  assert.equal(res.body.guardians[0].personId, first.guardians[0].personId)
  assert.equal(Number(res.body.code), Number(first.code) + 1, "codes are sequential")

  const detail = (await call(ADMIN, "GET", `/students/${res.body.id}`)).body
  assert.deepEqual(detail.siblings.map((s) => s.id), [first.id])
  assert.equal(detail.guardians[0].phone, fatherPhone, "phone stored normalized")
  const firstDetail = (await call(ADMIN, "GET", `/students/${first.id}`)).body
  assert.equal(firstDetail.guardians.length, 2)
  assert.ok(firstDetail.siblings.some((s) => s.id === res.body.id))
})

test("list: search by name and code, filter by status, totals", async () => {
  const byName = await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/students?q=${encodeURIComponent(`Omar ${run}`)}`)
  assert.equal(byName.body.total, 1)
  const byCode = await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/students?q=${first.code}`)
  assert.ok(byCode.body.items.some((s) => s.id === first.id))
  const wild = await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/students?q=%25`)
  assert.equal(wild.status, 200, "LIKE wildcards are escaped, not an error")
})

test("validation: guardians required, contact required, grade must be this school's, code unique", async () => {
  assert.equal((await admit(kid("NoGuardian", []))).status, 400)
  const noContact = await admit(kid("NoContact", [{ fullName: "X", relation: "father" }]))
  assert.equal(noContact.status, 400)
  assert.equal(noContact.body.issues[0].path, "guardians.0.phone")
  assert.equal((await admit(kid("BadGrade", [father()], { gradeLevelId: "00000000-0000-4000-8000-0000000000cc" }))).status, 400)
  assert.equal((await admit(kid("BadPhone", [father("12ab")]))).status, 400)
  assert.equal((await admit(kid("DupCode", [father()], { code: first.code }))).status, 409)
})

test("edit: status change is saved and announced", async () => {
  const res = await call(ADMIN, "PATCH", `/students/${first.id}`, { status: "withdrawn", fullNameAr: "عمر" })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.status, "withdrawn")
  const withdrawn = await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/students?status=withdrawn&q=${first.code}`)
  assert.equal(withdrawn.body.total, 1)
  const [ev] = await db`select payload from core.outbox where topic = 'student.status_changed' and payload->>'studentId' = ${first.id}`
  assert.deepEqual([ev.payload.from, ev.payload.to], ["active", "withdrawn"])
})

test("guardians: add then remove; last guardian can't be removed", async () => {
  const solo = (await admit(kid("Solo", [father(`011${digits()}`)]))).body
  const only = solo.guardians[0].personId
  assert.equal((await call(ADMIN, "DELETE", `/students/${solo.id}/guardians/${only}`)).status, 400)
  const added = await call(ADMIN, "POST", `/students/${solo.id}/guardians`, { fullName: `Aunt ${run}`, relation: "guardian", phone: `012${digits()}` })
  assert.equal(added.status, 201)
  assert.equal((await call(ADMIN, "DELETE", `/students/${solo.id}/guardians/${added.body.personId}`)).status, 204)
})

test("authz: other group can't see demo students; teachers view but can't admit", async () => {
  assert.equal((await call(TEACHER, "GET", `/schools/${DEMO_SCHOOL}/students`)).status, 403)
  assert.equal((await call(TEACHER, "GET", `/students/${first.id}`)).status, 404, "RLS hides other group's student")
  assert.equal((await call(TEACHER, "GET", `/schools/${OTHER_SCHOOL}/students`)).status, 200)
  assert.equal((await call(TEACHER, "POST", `/schools/${OTHER_SCHOOL}/students`, kid("T", [father()]))).status, 403)
})
