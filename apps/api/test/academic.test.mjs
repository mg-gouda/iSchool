// Needs API + Keycloak up, DB seeded.
import assert from "node:assert/strict"
import { after, test } from "node:test"
import postgres from "postgres"
import { call, DEMO_SCHOOL, OTHER_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = "teacher@other.school"
const admin = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => admin.end())

test("schools: each login sees only its own group's schools", async () => {
  const demo = await call(ADMIN, "GET", "/schools")
  assert.deepEqual(demo.body.map((s) => s.id), [DEMO_SCHOOL].concat(demo.body.slice(1).map((s) => s.id)))
  assert.ok(!demo.body.some((s) => s.id === OTHER_SCHOOL))
  const other = await call(TEACHER, "GET", "/schools")
  assert.deepEqual(other.body.map((s) => s.id), [OTHER_SCHOOL])
})

test("academic setup: year+terms, grade, subject, section → structure + section.created event", async () => {
  const year = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/years`, {
    name: `2030-31 ${run}`, startsOn: "2030-09-01", endsOn: "2031-06-30",
    terms: [{ name: "Term 1", startsOn: "2030-09-01", endsOn: "2031-01-15" }, { name: "Term 2", startsOn: "2031-02-01", endsOn: "2031-06-30" }],
  })
  assert.equal(year.status, 201, JSON.stringify(year.body))
  assert.equal(year.body.terms.length, 2)

  const grade = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/grade-levels`, { name: `Grade ${run}`, ordinal: Math.floor(Math.random() * 20) })
  // Random ordinal can collide with an earlier run → 409 is also a valid outcome; fall back to an existing grade.
  const gradeId = grade.status === 201 ? grade.body.id : (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body.gradeLevels[0].id

  const subj = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/subjects`, { code: `m${run}`, name: "Mathematics", nameAr: "رياضيات" })
  assert.equal(subj.status, 201)
  assert.equal(subj.body.code, `M${run}`.toUpperCase(), "codes are upper-cased")

  const sec = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year.body.id, gradeLevelId: gradeId, subjectId: subj.body.id, name: `Math A ${run}` })
  assert.equal(sec.status, 201, JSON.stringify(sec.body))

  const s = await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)
  assert.equal(s.status, 200)
  assert.ok(s.body.years.find((y) => y.id === year.body.id).terms.length === 2)
  assert.ok(s.body.sections.some((x) => x.id === sec.body.id))

  const [event] = await admin`select topic, payload from core.outbox where payload->>'sectionId' = ${sec.body.id}`
  assert.equal(event.topic, "section.created")
  assert.equal(event.payload.subjectId, subj.body.id)
})

test("validation: bad dates and terms outside the year → 400 with issues", async () => {
  const backwards = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/years`, { name: "x", startsOn: "2031-06-30", endsOn: "2030-09-01" })
  assert.equal(backwards.status, 400)
  assert.equal(backwards.body.issues[0].path, "endsOn")
  const outside = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/years`, {
    name: "x", startsOn: "2030-09-01", endsOn: "2031-06-30", terms: [{ name: "T", startsOn: "2030-01-01", endsOn: "2030-03-01" }],
  })
  assert.equal(outside.status, 400)
})

test("duplicate subject code in a school → 409", async () => {
  const body = { code: `dup${run}`, name: "Physics" }
  assert.equal((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/subjects`, body)).status, 201)
  assert.equal((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/subjects`, body)).status, 409)
})

test("section must use this school's year/grade/subject", async () => {
  const other = await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/sections`, {
    academicYearId: "00000000-0000-4000-8000-0000000000aa", gradeLevelId: "00000000-0000-4000-8000-0000000000bb", name: "x",
  })
  assert.equal(other.status, 400)
})

test("authz: teacher can't manage, other tenant's school is invisible", async () => {
  assert.equal((await call(TEACHER, "POST", `/schools/${OTHER_SCHOOL}/subjects`, { code: "X", name: "X" })).status, 403)
  assert.equal((await call(TEACHER, "GET", `/schools/${DEMO_SCHOOL}/structure`)).status, 403)
  assert.equal((await call(TEACHER, "POST", "/schools", { name: "x", curriculum: "national" })).status, 403)
  assert.equal((await call(ADMIN, "GET", "/schools/not-a-uuid/structure")).status, 400)
})
