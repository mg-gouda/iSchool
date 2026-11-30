// Needs API (with NotificationsService) + Keycloak + Mailpit (:8026) up, DB seeded (demo school locale "ar").
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
const S = {}
const phone = `0109${Math.floor(1e6 + Math.random() * 9e6)}`
const email = `mum.${run}@example.com`
const until = async (fn, ms = 30000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 500))) {
    const v = await fn()
    if (v) return v
  }
  throw new Error("timed out waiting")
}
const notices = (studentId) => db`select id, kind, channel, address, status, body, send_after > now() as delayed from sms.notification where student_id = ${studentId} order by created_at`
const save = (marks) => call(ADMIN, "PUT", `/sections/${S.hr}/attendance`, { date: today, marks: marks.map(([id, status]) => ({ studentId: id, status })) })
// The outbox handler runs asynchronously: wait until it has processed every attendance.recorded event.
const handled = () => until(async () => (await db`select count(*)::int n from core.outbox where topic = 'attendance.recorded' and processed_at is null`)[0].n === 0)

before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const g = st.gradeLevels.find((x) => x.name === "Grade 3").id
  S.hr = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/sections`, { academicYearId: st.years.find((y) => y.name === "2026–27").id, gradeLevelId: g, name: `N-${run}` })).body.id
  S.a = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/students`, { fullName: `Yassin ${run}`, fullNameAr: `ياسين ${run}`, gradeLevelId: g, guardians: [{ fullName: "Dad", relation: "father", phone }] })).body
  S.b = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/students`, { fullName: `Lina ${run}`, fullNameAr: `لينا ${run}`, gradeLevelId: g, guardians: [{ fullName: "Mum", relation: "mother", email }] })).body
  await call(ADMIN, "POST", `/sections/${S.hr}/enrollments`, { studentIds: [S.a.id, S.b.id] })
})

test("absent / late → one delayed notice per guardian, SMS when there's a phone, email otherwise", async () => {
  assert.equal((await save([[S.a.id, "absent"], [S.b.id, "late"]])).status, 200)
  await handled()
  const [a] = await notices(S.a.id)
  const [b] = await notices(S.b.id)
  assert.deepEqual([a.kind, a.channel, a.address, a.status, a.delayed], ["absence", "sms", phone, "pending", true])
  assert.deepEqual([b.kind, b.channel, b.address, b.status], ["late", "email", email, "pending"])
  assert.match(a.body, new RegExp(`غياب ياسين ${run}`), "school language (ar), Arabic name")
})

test("correction inside the grace window cancels; re-marking reopens the same notice", async () => {
  const [before] = await notices(S.a.id)
  await save([[S.a.id, "present"]])
  await handled()
  assert.equal((await notices(S.a.id))[0].status, "cancelled")
  assert.equal((await notices(S.b.id))[0].status, "pending", "other students untouched")
  await save([[S.a.id, "absent"]])
  await handled()
  const rows = await notices(S.a.id)
  assert.deepEqual([rows.length, rows[0].id, rows[0].status], [1, before.id, "pending"])
  await save([[S.a.id, "absent"], [S.b.id, "late"]])
  await handled()
  assert.equal((await notices(S.b.id)).length, 1, "re-saving never duplicates")
})

test("sender delivers when due: SMS (dev driver) and email land in Mailpit", async () => {
  await db`update sms.notification set send_after = now() where student_id in (${S.a.id}, ${S.b.id}) and status = 'pending'`
  await until(async () => (await notices(S.a.id))[0].status === "sent" && (await notices(S.b.id))[0].status === "sent", 40000)
  const box = async (to) => (await (await fetch(`http://localhost:8026/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()).messages ?? []
  const [sms] = await box(`sms+${phone}@sms.dev.local`)
  assert.equal(sms.Subject, `[SMS] ${phone}`)
  const [mail] = await box(email)
  assert.match(mail.Subject, new RegExp(`تأخر لينا ${run}`))
})

test("logs: per student for anyone who sees the school; school-wide for the office only", async () => {
  const s = await call(ADMIN, "GET", `/students/${S.a.id}/notifications`)
  assert.deepEqual(s.body.map((n) => [n.kind, n.status, n.recipient]), [["absence", "sent", "Dad"]])
  const school = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/notifications?date=${today}`)).body
  assert.ok(school.some((n) => n.studentId === S.b.id && n.channel === "email" && n.student === `Lina ${run}`))
  assert.equal((await call("teacher@other.school", "GET", `/schools/${DEMO_SCHOOL}/notifications`)).status, 403)
  assert.equal((await call("teacher@other.school", "GET", `/students/${S.a.id}/notifications`)).status, 404)
})
