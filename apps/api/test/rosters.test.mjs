// Needs API + Keycloak up, DB seeded (Grade 4 + MATH in the demo school). Each run uses its own academic year.
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())

const S = {}
const post = (path, body) => call(ADMIN, "POST", path, body)
const phone = () => `015${Math.floor(1e7 + Math.random() * 9e7)}`
const roster = async (sec) => (await call(ADMIN, "GET", `/sections/${sec}`)).body.students.map((s) => s.id)

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  S.grade = st.gradeLevels.find((g) => g.name === "Grade 4").id
  S.math = st.subjects.find((x) => x.code === "MATH").id
  S.year = (await post(`/schools/${DEMO_SCHOOL}/years`, { name: `R ${run}`, startsOn: "2050-09-01", endsOn: "2051-06-30" })).body.id
  const section = async (name, subjectId = null) => (await post(`/schools/${DEMO_SCHOOL}/sections`, { academicYearId: S.year, gradeLevelId: S.grade, subjectId, name })).body.id
  S.h1 = await section("4A"); S.h2 = await section("4B"); S.m = await section("Math 4", S.math)
  const kid = async (n) => (await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `${n} ${run}`, gradeLevelId: S.grade, guardians: [{ fullName: "P", relation: "mother", phone: phone() }] })).body.id
  S.a = await kid("Amr"); S.b = await kid("Basma"); S.c = await kid("Chadi"); S.d = await kid("Dina")
  await call(ADMIN, "PATCH", `/students/${S.d}`, { status: "withdrawn" })
})

test("enroll: adds, is idempotent, announces", async () => {
  const res = await post(`/sections/${S.h1}/enrollments`, { studentIds: [S.a, S.b] })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  assert.deepEqual(res.body, { added: 2, alreadyEnrolled: 0 })
  assert.deepEqual((await post(`/sections/${S.h1}/enrollments`, { studentIds: [S.a, S.b] })).body, { added: 0, alreadyEnrolled: 2 })
  assert.deepEqual((await roster(S.h1)).sort(), [S.a, S.b].sort())
  const [ev] = await db`select payload from core.outbox where topic = 'enrollment.added' and payload->>'sectionId' = ${S.h1}`
  assert.equal(ev.payload.personIds.length, 2)
})

test("rule: one homeroom per year; different subject is fine", async () => {
  const clash = await post(`/sections/${S.h2}/enrollments`, { studentIds: [S.a] })
  assert.equal(clash.status, 409)
  assert.deepEqual(clash.body.conflicts, [{ studentId: S.a, section: "4A" }])
  assert.equal(clash.body.kind, "homeroom")
  assert.equal((await post(`/sections/${S.m}/enrollments`, { studentIds: [S.a] })).status, 201)
})

test("only active students of this school", async () => {
  const res = await post(`/sections/${S.h2}/enrollments`, { studentIds: [S.d, "00000000-0000-4000-8000-0000000000dd"] })
  assert.equal(res.status, 400)
  assert.equal(res.body.invalid.length, 2)
})

test("remove ends the enrollment; moving homerooms then works; re-adding restores the row", async () => {
  assert.equal((await call(ADMIN, "DELETE", `/sections/${S.h1}/enrollments/${S.b}`)).status, 204)
  assert.deepEqual(await roster(S.h1), [S.a])
  assert.equal((await call(ADMIN, "DELETE", `/sections/${S.h1}/enrollments/${S.b}`)).status, 404, "already removed")
  assert.equal((await post(`/sections/${S.h2}/enrollments`, { studentIds: [S.b] })).status, 201)
  assert.equal((await post(`/sections/${S.h1}/enrollments`, { studentIds: [S.b] })).status, 409, "now in 4B")
  await call(ADMIN, "DELETE", `/sections/${S.h2}/enrollments/${S.b}`)
  assert.deepEqual((await post(`/sections/${S.h1}/enrollments`, { studentIds: [S.b] })).body, { added: 1, alreadyEnrolled: 0 })
  const rows = await db`select ends_on from core.enrollment e join sms.student s on s.person_id = e.person_id where s.id = ${S.b} and e.section_id = ${S.h1}`
  assert.equal(rows.length, 1, "same row reopened, not duplicated")
  assert.equal(rows[0].ends_on, null)
  const [ended] = await db`select count(*)::int as n from core.outbox where topic = 'enrollment.removed' and payload->>'sectionId' = ${S.h1}`
  assert.ok(ended.n >= 1)
})

test("eligible + enroll whole grade", async () => {
  const eligible = (await call(ADMIN, "GET", `/sections/${S.m}/eligible`)).body.map((s) => s.id)
  assert.ok(eligible.includes(S.b) && eligible.includes(S.c))
  assert.ok(!eligible.includes(S.a), "already in class") 
  assert.ok(!eligible.includes(S.d), "withdrawn")
  const all = await post(`/sections/${S.m}/enrollments`, { allInGrade: true })
  assert.equal(all.status, 201)
  assert.ok(all.body.added >= 2)
  assert.deepEqual((await call(ADMIN, "GET", `/sections/${S.m}/eligible`)).body, [])
})

test("student detail lists classes; structure counts students", async () => {
  const a = (await call(ADMIN, "GET", `/students/${S.a}`)).body
  assert.deepEqual(a.classes.map((c) => c.id).sort(), [S.h1, S.m].sort())
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  assert.equal(st.sections.find((x) => x.id === S.h1).studentCount, 2)
})

test("authz: other group can't see the class", async () => {
  assert.equal((await call("teacher@other.school", "GET", `/sections/${S.h1}`)).status, 404)
  assert.equal((await call("teacher@other.school", "POST", `/sections/${S.h1}/enrollments`, { studentIds: [S.a] })).status, 404)
})
