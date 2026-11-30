// LMS courses provisioned from SMS classes. Needs API + Keycloak + Mailpit up, DB seeded.
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { activate, call, DEMO, DEMO_SCHOOL, loginFor, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = `course.${run}@demo.school`
const STUDENT = `kid.${run}@demo.school`
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())
const S = {}
const post = (p, b) => call(ADMIN, "POST", p, b)
const until = async (fn, ms = 20000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 400))) { const v = await fn(); if (v) return v }
  throw new Error("timed out")
}

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const year = st.years.find((y) => y.name === "2026–27").id
  const g = st.gradeLevels.find((x) => x.name === "Grade 2").id
  const sec = async (name, subjectId = null) => (await post(`/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year, gradeLevelId: g, subjectId, name })).body.id
  S.hr = await sec(`2C-${run}`)
  S.eng = await sec(`English 2C-${run}`, st.subjects.find((x) => x.code === "ENG").id)
  const kid = (await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `Kid ${run}`, gradeLevelId: g, guardians: [{ fullName: "P", relation: "father", phone: `0108${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body
  S.kid = kid
  await post(`/sections/${S.eng}/enrollments`, { studentIds: [kid.id] })
  S.teacher = (await post(`/schools/${DEMO_SCHOOL}/staff`, { fullName: `Course Teacher ${run}`, email: TEACHER, roles: ["teacher"] })).body.personId
  await post(`/sections/${S.eng}/teachers`, { personId: S.teacher })
  await activate(TEACHER)
  await loginFor(db, DEMO, kid.personId, STUDENT)
  S.course = await until(async () => (await db`select id, title, published from lms.course where section_id = ${S.eng}`)[0])
})

test("provisioning: subject class → course (named after the class); homeroom → none", async () => {
  assert.deepEqual([S.course.title, S.course.published], [`English 2C-${run}`, false])
  const hr = await db`select count(*)::int n from lms.course where section_id = ${S.hr}`
  assert.equal(hr[0].n, 0)
})

test("teacher: sees the course with class list, can edit", async () => {
  const mine = (await call(TEACHER, "GET", "/lms/courses")).body
  const c = mine.find((x) => x.id === S.course.id)
  assert.deepEqual([c.role, c.students, c.teachers[0].name], ["teacher", 1, `Course Teacher ${run}`])
  const d = (await call(TEACHER, "GET", `/lms/courses/${S.course.id}`)).body
  assert.deepEqual([d.canEdit, d.classList.map((s) => s.fullName)], [true, [`Kid ${run}`]])
})

test("student: nothing until published, then read-only without classmates' details", async () => {
  assert.ok(!(await call(STUDENT, "GET", "/lms/courses")).body.some((x) => x.id === S.course.id))
  assert.equal((await call(STUDENT, "GET", `/lms/courses/${S.course.id}`)).status, 404)
  const pub = await call(TEACHER, "PATCH", `/lms/courses/${S.course.id}`, { published: true, description: "Reading and phonics", titleAr: "اللغة الإنجليزية" })
  assert.equal(pub.status, 200, JSON.stringify(pub.body))
  const mine = (await call(STUDENT, "GET", "/lms/courses")).body.find((x) => x.id === S.course.id)
  assert.deepEqual([mine.role, mine.titleAr], ["student", "اللغة الإنجليزية"])
  const d = (await call(STUDENT, "GET", `/lms/courses/${S.course.id}`)).body
  assert.deepEqual([d.canEdit, d.classList, d.description], [false, [], "Reading and phonics"])
  assert.equal((await call(STUDENT, "PATCH", `/lms/courses/${S.course.id}`, { title: "hacked" })).status, 403)
})

test("roster comes live from SMS: removing the student hides the course from them", async () => {
  await call(ADMIN, "DELETE", `/sections/${S.eng}/enrollments/${S.kid.id}`)
  assert.ok(!(await call(STUDENT, "GET", "/lms/courses")).body.some((x) => x.id === S.course.id))
  assert.equal((await call(STUDENT, "GET", `/lms/courses/${S.course.id}`)).status, 404)
})

test("office sees every course of the school; other groups see nothing", async () => {
  const all = (await call(ADMIN, "GET", `/lms/courses?school=${DEMO_SCHOOL}`)).body
  assert.equal(all.find((x) => x.id === S.course.id).role, "office")
  assert.equal((await call(TEACHER, "GET", `/lms/courses?school=${DEMO_SCHOOL}`)).status, 403)
  assert.equal((await call("teacher@other.school", "GET", `/lms/courses/${S.course.id}`)).status, 404)
})
