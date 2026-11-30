// Per-lesson attendance on top of the timetable. Needs API + Keycloak + Mailpit up, DB seeded.
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { activate, call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const TEACHER = `lesson.${run}@demo.school`
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())
const S = {}
const post = (p, b) => call(ADMIN, "POST", p, b)
// Most recent Monday (weekday 1) on or before today, Cairo time: inside 2026–27 and a school day.
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
const d = new Date(`${today}T12:00:00Z`)
d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
const MONDAY = d.toISOString().slice(0, 10)

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const year = st.years.find((y) => y.name === "2026–27").id
  const g6 = st.gradeLevels.find((g) => g.name === "Grade 6").id
  const sec = async (name, subjectId = null) => (await post(`/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year, gradeLevelId: g6, subjectId, name })).body.id
  S.hr = await sec(`6L-${run}`); S.math = await sec(`Math 6L-${run}`, st.subjects.find((x) => x.code === "MATH").id)
  S.kids = []
  for (const n of ["Rana", "Tarek"]) S.kids.push((await post(`/schools/${DEMO_SCHOOL}/students`, { fullName: `${n} ${run}`, gradeLevelId: g6, guardians: [{ fullName: "P", relation: "mother", phone: `0107${Math.floor(1e6 + Math.random() * 9e6)}` }] })).body.id)
  for (const s of [S.hr, S.math]) await post(`/sections/${s}/enrollments`, { studentIds: S.kids })
  S.teacher = (await post(`/schools/${DEMO_SCHOOL}/staff`, { fullName: `Lesson Teacher ${run}`, email: TEACHER, roles: ["teacher"] })).body.personId
  await post(`/sections/${S.math}/teachers`, { personId: S.teacher })
  await activate(TEACHER)
  S.P = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/bell`)).body.periods.map((p) => p.id)
  S.entry = (await post(`/sections/${S.math}/schedule`, { weekday: 1, periodId: S.P[2] })).body.id
})

const marks = (a, b) => [{ studentId: S.kids[0], status: a }, { studentId: S.kids[1], status: b }]

test("subject class: day view defaults to its lesson; daily register and unscheduled periods refused", async () => {
  const v = (await call(ADMIN, "GET", `/sections/${S.math}/attendance?date=${MONDAY}`)).body
  assert.deepEqual([v.periodId, v.isHomeroom, v.lessons.map((l) => l.periodId), v.taken], [S.P[2], false, [S.P[2]], false])
  const daily = await call(ADMIN, "PUT", `/sections/${S.math}/attendance`, { date: MONDAY, marks: marks("present", "present") })
  assert.deepEqual([daily.status, daily.body.code], [400, "needs_period"])
  const wrong = await call(ADMIN, "PUT", `/sections/${S.math}/attendance`, { date: MONDAY, periodId: S.P[0], marks: marks("present", "present") })
  assert.deepEqual([wrong.status, wrong.body.code], [400, "not_scheduled"])
})

test("lesson marks are separate from the daily register, and never message parents", async () => {
  assert.equal((await call(TEACHER, "PUT", `/sections/${S.math}/attendance`, { date: MONDAY, periodId: S.P[2], marks: marks("absent", "present") })).status, 200)
  assert.equal((await call(ADMIN, "PUT", `/sections/${S.hr}/attendance`, { date: MONDAY, marks: marks("present", "absent") })).status, 200)
  const rows = await db`select a.period_id, a.status from sms.attendance a join sms.student s on s.person_id = a.person_id where s.id = ${S.kids[0]} and a.date = ${MONDAY} order by period_id nulls first`
  assert.deepEqual(rows.map((r) => [r.period_id, r.status]), [[null, "present"], [S.P[2], "absent"]])
  const lesson = (await call(ADMIN, "GET", `/sections/${S.math}/attendance?date=${MONDAY}&period=${S.P[2]}`)).body
  assert.deepEqual(lesson.counts, { present: 1, absent: 1, late: 0, excused: 0 })
  // wait for the outbox handler, then: only the daily absence (Tarek) produced a notice
  for (let i = 0; i < 40 && (await db`select count(*)::int n from core.outbox where topic = 'attendance.recorded' and processed_at is null`)[0].n; i++) await new Promise((r) => setTimeout(r, 500))
  const notices = await db`select student_id from sms.notification where student_id in (${S.kids[0]}, ${S.kids[1]}) and date = ${MONDAY}`
  assert.deepEqual(notices.map((n) => n.student_id), [S.kids[1]])
})

test("teacher's lessons that day, with taken status; history counts the daily register only", async () => {
  const ov = (await call(TEACHER, "GET", `/schools/${DEMO_SCHOOL}/attendance?date=${MONDAY}`)).body
  assert.deepEqual(ov.myLessons.map((l) => [l.sectionId, l.periodId, l.taken]), [[S.math, S.P[2], true]])
  const h = (await call(ADMIN, "GET", `/students/${S.kids[0]}/attendance?from=${MONDAY}&to=${MONDAY}`)).body
  assert.deepEqual(h.counts, { present: 1, absent: 0, late: 0, excused: 0 })
  assert.deepEqual(h.records.map((r) => [r.status, r.period]), [["absent", "Period 3"]])
})

test("a period with attendance history can't be removed from the bell", async () => {
  await call(ADMIN, "DELETE", `/schedule/${S.entry}`)
  const bell = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/bell`)).body
  const without = bell.periods.filter((p) => p.id !== S.P[2]).map(({ id, name, startsAt, endsAt }) => ({ id, name, startsAt, endsAt }))
  const r = await call(ADMIN, "PUT", `/schools/${DEMO_SCHOOL}/bell`, { days: bell.days, periods: without })
  assert.ok(r.status === 409 && ["period_has_attendance", "period_in_use"].includes(r.body.code), JSON.stringify(r.body))
})
