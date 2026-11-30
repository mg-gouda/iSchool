// Needs API + Keycloak + Mailpit up, DB seeded (current year 2026–27, Grade 6).
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { activate, call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = `att.${run}@demo.school`
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())
const S = {}
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
const phone = () => `0106${Math.floor(1e6 + Math.random() * 9e6)}`

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const year = st.years.find((y) => y.name === "2026–27").id
  const g6 = st.gradeLevels.find((g) => g.name === "Grade 6").id
  const sec = async (name) => (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year, gradeLevelId: g6, name })).body.id
  S.hr = await sec(`6-${run}`); S.other = await sec(`6x-${run}`)
  S.kids = []
  for (const n of ["Ali", "Bassel", "Celine"]) S.kids.push((await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/students`, { fullName: `${n} ${run}`, gradeLevelId: g6, guardians: [{ fullName: "P", relation: "father", phone: phone() }] })).body)
  await call(ADMIN, "POST", `/sections/${S.hr}/enrollments`, { studentIds: S.kids.map((k) => k.id) })
  S.teacher = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/staff`, { fullName: `Att Teacher ${run}`, email: TEACHER, roles: ["teacher"] })).body.personId
  await call(ADMIN, "POST", `/sections/${S.hr}/teachers`, { personId: S.teacher })
  await activate(TEACHER)
})

const marks = (statuses) => S.kids.map((k, i) => ({ studentId: k.id, status: statuses[i] }))

test("day view before taking: roster, not taken", async () => {
  const d = (await call(ADMIN, "GET", `/sections/${S.hr}/attendance`)).body
  assert.deepEqual([d.date, d.taken, d.canRecord, d.students.length], [today, false, true, 3])
  assert.ok(d.students.every((s) => s.status === null))
})

test("record, then correct the same day (no duplicates), event for guardians", async () => {
  const res = await call(ADMIN, "PUT", `/sections/${S.hr}/attendance`, { date: today, marks: marks(["present", "present", "absent"]) })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const fix = await call(ADMIN, "PUT", `/sections/${S.hr}/attendance`, { date: today, marks: [{ studentId: S.kids[2].id, status: "late", note: "bus" }] })
  assert.equal(fix.status, 200)
  const d = (await call(ADMIN, "GET", `/sections/${S.hr}/attendance`)).body
  assert.equal(d.taken, true)
  assert.deepEqual(d.counts, { present: 2, absent: 0, late: 1, excused: 0 })
  assert.equal(d.students.find((s) => s.studentId === S.kids[2].id).note, "bus")
  const [{ n }] = await db`select count(*)::int n from sms.attendance where section_id = ${S.hr} and date = ${today}`
  assert.equal(n, 3)
  const [ev] = await db`select payload from core.outbox where topic = 'attendance.recorded' and payload->>'sectionId' = ${S.hr} order by id limit 1`
  assert.deepEqual(ev.payload.absent, [S.kids[2].personId])
})

test("rules: no future dates, not outside the year, only students of the class", async () => {
  const future = await call(ADMIN, "PUT", `/sections/${S.hr}/attendance`, { date: "2099-01-01", marks: marks(["present", "present", "present"]) })
  assert.deepEqual([future.status, future.body.code], [400, "future"])
  const old = await call(ADMIN, "PUT", `/sections/${S.hr}/attendance`, { date: "2020-01-05", marks: marks(["present", "present", "present"]) })
  assert.deepEqual([old.status, old.body.code], [400, "outside_year"])
  const stranger = await call(ADMIN, "PUT", `/sections/${S.other}/attendance`, { date: today, marks: marks(["present", "present", "present"]) })
  assert.equal(stranger.status, 400)
})

test("class teacher can record their class only", async () => {
  const mine = await call(TEACHER, "PUT", `/sections/${S.hr}/attendance`, { date: today, marks: marks(["present", "excused", "late"]) })
  assert.equal(mine.status, 200, JSON.stringify(mine.body))
  assert.equal((await call(TEACHER, "PUT", `/sections/${S.other}/attendance`, { date: today, marks: [] })).status, 400, "validation first")
  assert.equal((await call(TEACHER, "PUT", `/sections/${S.other}/attendance`, { date: today, marks: marks(["present", "present", "present"]) })).status, 403)
  const [{ recorded_by }] = await db`select recorded_by from sms.attendance where section_id = ${S.hr} and person_id = ${S.kids[1].personId} and date = ${today}`
  assert.equal(recorded_by, S.teacher)
  const ov = (await call(TEACHER, "GET", `/schools/${DEMO_SCHOOL}/attendance`)).body
  const row = ov.classes.find((c) => c.id === S.hr)
  assert.deepEqual([row.mine, row.taken, row.students, row.late, ov.canRecordAll], [true, true, 3, 1, false])
  assert.equal(ov.classes.find((c) => c.id === S.other).mine, false)
})

test("student history: counts + only the exceptions listed", async () => {
  const h = (await call(ADMIN, "GET", `/students/${S.kids[2].id}/attendance`)).body
  assert.equal(h.counts.late, 1)
  assert.deepEqual(h.records.map((r) => [r.date, r.status]), [[today, "late"]])
})

test("other group sees nothing", async () => {
  assert.equal((await call("teacher@other.school", "GET", `/sections/${S.hr}/attendance`)).status, 404)
  assert.equal((await call("teacher@other.school", "GET", `/schools/${DEMO_SCHOOL}/attendance`)).status, 403)
})
