// Needs API + Keycloak + Mailpit up, DB seeded (2026–27, Grade 5, MATH/SCI, Sun–Thu bell with 7 periods).
import assert from "node:assert/strict"
import { before, test } from "node:test"
import { activate, call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = `tt.${run}@demo.school`
const S = {}
const post = (p, b) => call(ADMIN, "POST", p, b)
const place = (sec, weekday, periodId, room) => post(`/sections/${sec}/schedule`, { weekday, periodId, room })

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const year = st.years.find((y) => y.name === "2026–27").id
  const g5 = st.gradeLevels.find((g) => g.name === "Grade 5").id
  const subj = (c) => st.subjects.find((x) => x.code === c).id
  const sec = async (name, subjectId = null) => (await post(`/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year, gradeLevelId: g5, subjectId, name })).body.id
  S.hr = await sec(`5H-${run}`); S.math = await sec(`Math 5H-${run}`, subj("MATH")); S.sci = await sec(`Sci 5H-${run}`, subj("SCI")); S.club = await sec(`Arabic club ${run}`, subj("ARAB"))
  S.kids = []
  for (const n of ["Nour", "Hamza"]) S.kids.push((await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `${n} ${run}`, gradeLevelId: g5, guardians: [{ fullName: "P", relation: "father", phone: `0103${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body.id)
  for (const s of [S.hr, S.math, S.sci]) await post(`/sections/${s}/enrollments`, { studentIds: S.kids })
  S.teacher = (await post(`/schools/${DEMO_SCHOOL}/staff`, { fullName: `Timetable Teacher ${run}`, email: TEACHER, roles: ["teacher"] })).body.personId
  for (const s of [S.math, S.sci]) await post(`/sections/${s}/teachers`, { personId: S.teacher })
  await activate(TEACHER)
  S.bell = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/bell`)).body
  S.p = S.bell.periods.map((p) => p.id)
})

test("bell schedule: Sun–Thu, 7 periods in order", () => {
  assert.deepEqual(S.bell.days, [0, 1, 2, 3, 4])
  assert.deepEqual(S.bell.periods.map((p) => [p.ordinal, p.startsAt]).slice(0, 2), [[1, "08:00"], [2, "08:50"]])
})

test("place, and the same class twice in one slot is refused", async () => {
  const r = await place(S.math, 0, S.p[0])
  assert.equal(r.status, 201, JSON.stringify(r.body))
  S.mathEntry = r.body.id
  assert.equal((await place(S.math, 0, S.p[0])).status, 409)
})

test("clashes are named: same teacher and same students", async () => {
  const r = await place(S.sci, 0, S.p[0])
  assert.equal(r.status, 409)
  const kinds = r.body.conflicts.map((c) => [c.type, c.section, c.detail]).sort()
  assert.deepEqual(kinds, [["students", `Math 5H-${run}`, "2"], ["teacher", `Math 5H-${run}`, `Timetable Teacher ${run}`]])
})

test("room clash is case-insensitive; closed days refused", async () => {
  assert.equal((await place(S.math, 0, S.p[1], `Lab ${run}`)).status, 201)
  const r = await place(S.club, 0, S.p[1], `LAB ${run}`)
  assert.deepEqual([r.status, r.body.conflicts.map((c) => c.type)], [409, ["room"]])
  const fri = await place(S.club, 5, S.p[0])
  assert.deepEqual([fri.status, fri.body.code], [400, "closed_day"])
})

test("views: homeroom shows its students' classes; student and teacher weeks", async () => {
  const hr = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/timetable?section=${S.hr}`)).body
  assert.equal(hr.entries.filter((e) => e.sectionId === S.math).length, 2)
  assert.deepEqual(hr.entries[0].teachers.map((t) => t.name), [`Timetable Teacher ${run}`])
  const kid = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/timetable?student=${S.kids[0]}`)).body
  assert.equal(kid.entries.length, 2)
  const mine = (await call(TEACHER, "GET", `/schools/${DEMO_SCHOOL}/timetable?teacher=me`)).body
  assert.deepEqual(mine.entries.map((e) => e.sectionId), [S.math, S.math])
  assert.equal((await place(S.club, 1, S.p[0])).status, 201, "office places")
  assert.equal((await call(TEACHER, "POST", `/sections/${S.club}/schedule`, { weekday: 2, periodId: S.p[0] })).status, 403, "teachers don't edit the timetable")
})

test("removing frees the slot", async () => {
  assert.equal((await call(ADMIN, "DELETE", `/schedule/${S.mathEntry}`)).status, 204)
  assert.equal((await place(S.sci, 0, S.p[0])).status, 201)
})

test("bell edits keep period ids; a period in use can't be removed", async () => {
  const periods = S.bell.periods.map(({ id, name, startsAt, endsAt }) => ({ id, name: name.replace("Period", "P"), startsAt, endsAt }))
  const ok = await call(ADMIN, "PUT", `/schools/${DEMO_SCHOOL}/bell`, { days: [0, 1, 2, 3, 4], periods })
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  assert.deepEqual(ok.body.periods.map((p) => p.id), S.p)
  assert.equal((await call(ADMIN, "PUT", `/schools/${DEMO_SCHOOL}/bell`, { days: [0, 1, 2, 3, 4], periods: periods.slice(1) })).status, 409)
  const overlap = await call(ADMIN, "PUT", `/schools/${DEMO_SCHOOL}/bell`, { days: [0], periods: [{ name: "A", startsAt: "08:00", endsAt: "09:00" }, { name: "B", startsAt: "08:30", endsAt: "09:30" }] })
  assert.equal(overlap.status, 400)
  // restore names for other tests / demo
  await call(ADMIN, "PUT", `/schools/${DEMO_SCHOOL}/bell`, { days: [0, 1, 2, 3, 4], periods: S.bell.periods.map(({ id, name, startsAt, endsAt }) => ({ id, name, startsAt, endsAt })) })
})
