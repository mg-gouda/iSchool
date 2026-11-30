// Student + parent logins (invite / printable slip) and parents' LMS view. Needs API + Keycloak + Mailpit, DB seeded.
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { activate, call, DEMO_SCHOOL, finishFirstLogin, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())
const S = {}
const post = (p, b) => call(ADMIN, "POST", p, b)
const parentEmail = `parent.${run}@example.com`
const kcToken = (username, password) =>
  fetch(`${process.env.KEYCLOAK_URL}/realms/ischool/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password", client_id: "ischool-dev", username, password }) })

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const g3 = st.gradeLevels.find((g) => g.name === "Grade 3").id
  S.eng = (await post(`/schools/${DEMO_SCHOOL}/sections`, { academicYearId: st.years.find((y) => y.name === "2026–27").id, gradeLevelId: g3, subjectId: st.subjects.find((x) => x.code === "ENG").id, name: `English 3L-${run}` })).body.id
  S.a = (await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `Mariam ${run}`, fullNameAr: "مريم", gradeLevelId: g3, guardians: [{ fullName: `Parent ${run}`, relation: "mother", email: parentEmail, phone: `0105${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body
  S.b = (await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `Fares ${run}`, gradeLevelId: g3, guardians: [{ fullName: "Phone Dad", relation: "father", phone: `0105${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body
  await post(`/sections/${S.eng}/enrollments`, { studentIds: [S.a.id, S.b.id] })
  for (let i = 0; i < 40 && !S.course; i++) [S.course] = await db`select id from lms.course where section_id = ${S.eng}`, await new Promise((r) => setTimeout(r, 400))
})

test("student + guardians listed with login status", async () => {
  const rows = (await call(ADMIN, "GET", `/students/${S.a.id}/logins`)).body
  assert.deepEqual(rows.map((r) => [r.kind, r.login]).sort(), [["guardian", "none"], ["student", "none"]])
})

test("slip: username from group + student code, one-time password that must be replaced", async () => {
  const r = await post(`/people/${S.a.personId}/login`, { method: "slip" })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  // suffix when Keycloak still holds the name from an earlier run (db:reset keeps Keycloak users)
  assert.match(r.body.username, new RegExp(`^demo-${S.a.code}(-[a-z0-9]+)?$`))
  S.aUser = r.body.username
  assert.match(r.body.password, /^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/)
  const first = await kcToken(r.body.username, r.body.password)
  assert.equal(first.status, 400, "temporary password alone can't get a token")
  assert.match((await first.json()).error_description, /not fully set up/i)
  await finishFirstLogin(r.body.username)
  const me = await call(r.body.username, "GET", "/me")
  assert.equal(me.body.person.id, S.a.personId)
  assert.deepEqual(me.body.roles, [{ role: "student", schoolId: DEMO_SCHOOL }])
  // Forgotten password: a new slip resets it, and first sign-in is required again.
  const again = (await post(`/people/${S.a.personId}/login`, { method: "slip" })).body
  assert.notEqual(again.password, r.body.password)
  assert.equal((await call(ADMIN, "GET", `/students/${S.a.id}/logins`)).body.find((x) => x.kind === "student").login, "invited")
})

test("parent: email invitation; sees the child's course once published, labelled with the child", async () => {
  const parent = (await call(ADMIN, "GET", `/students/${S.a.id}/logins`)).body.find((x) => x.kind === "guardian")
  const inv = await post(`/people/${parent.personId}/login`, { method: "invite" })
  assert.deepEqual([inv.status, inv.body.inviteSent], [201, true])
  const box = (await (await fetch(`http://localhost:8026/api/v1/search?query=${encodeURIComponent(`to:"${parentEmail}"`)}`)).json()).messages
  assert.equal(box.length, 1)
  await activate(parentEmail)
  assert.ok(!(await call(parentEmail, "GET", "/lms/courses")).body.some((c) => c.id === S.course.id), "not before publishing")
  await call(ADMIN, "PATCH", `/lms/courses/${S.course.id}`, { published: true })
  const c = (await call(parentEmail, "GET", "/lms/courses")).body.find((x) => x.id === S.course.id)
  assert.deepEqual([c.role, c.children.map((k) => k.name)], ["guardian", [`Mariam ${run}`]])
  const d = (await call(parentEmail, "GET", `/lms/courses/${S.course.id}`)).body
  assert.deepEqual([d.canEdit, d.classList], [false, []])
})

test("class slips: only students without a login; phone-only parent can't get an email invite", async () => {
  const slips = (await post(`/sections/${S.eng}/logins`)).body
  assert.deepEqual(slips.map((s) => s.studentId), [S.b.id])
  assert.match(slips[0].username, new RegExp(`^demo-${S.b.code}(-[a-z0-9]+)?$`))
  assert.deepEqual((await post(`/sections/${S.eng}/logins`)).body, [])
  const dad = (await call(ADMIN, "GET", `/students/${S.b.id}/logins`)).body.find((x) => x.kind === "guardian")
  const r = await post(`/people/${dad.personId}/login`, { method: "invite" })
  assert.deepEqual([r.status, r.body.code], [400, "no_email"])
})

test("only the office creates logins", async () => {
  assert.equal((await call(S.aUser, "POST", `/people/${S.b.personId}/login`, { method: "slip" })).status, 403)
  assert.equal((await call("teacher@other.school", "POST", `/people/${S.b.personId}/login`, { method: "slip" })).status, 404)
})
