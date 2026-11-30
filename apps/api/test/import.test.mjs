// Needs API + Keycloak up, DB seeded (current year 2026–27 with Grade 5 in the demo school).
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import postgres from "postgres"
import { call, DEMO_SCHOOL, run } from "./helpers.mjs"

const ADMIN = "admin@demo.school"
const db = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 })
after(() => db.end())

const nid = () => String(2e13 + Math.floor(Math.random() * 9e12))
const phone = `0122${Math.floor(1e6 + Math.random() * 9e6)}`
const arabicDigits = (s) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])
const imp = (csv, dryRun = true) => call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/students/import`, { csv, dryRun })
const countByRun = async () => (await db`select count(*)::int n from core.person p join sms.student s on s.person_id = p.id where p.full_name like ${"%" + run}`)[0].n
const HR = `5A-${run}`
const ids = [nid(), nid(), nid()]
const header = "full_name,full_name_ar,national_id,birth_date,gender,grade,homeroom,guardian1_name,guardian1_relation,guardian1_phone,guardian2_name,guardian2_relation,guardian2_email"
const good = [
  header,
  `Hana Saad ${run},هنا سعد,${ids[0]},14/03/2016,أنثى,Grade 5,${HR},Saad Ali ${run},الأب,${phone},Mona Adel,mother,mona.${run}@example.com`,
  // sibling: father's phone typed in Arabic-Indic digits with spaces
  `Ziad Saad ${run},زياد سعد,${ids[1]},2017-09-02,ذكر,Grade 5,,Saad Ali ${run},أب,"${arabicDigits(phone.slice(0, 4))} ${arabicDigits(phone.slice(4))}",,,`,
  `"Nada, Jr ${run}",,${ids[2]},,f,,${HR},Guardian ${run},guardian,0111${Math.floor(1e6 + Math.random() * 9e6)},,,`,
].join("\r\n")

let hrId
before(async () => {
  const st = (await call(ADMIN, "GET", `/schools/${DEMO_SCHOOL}/structure`)).body
  const year = st.years.find((y) => y.name === "2026–27")
  const g5 = st.gradeLevels.find((g) => g.name === "Grade 5").id
  hrId = (await call(ADMIN, "POST", `/schools/${DEMO_SCHOOL}/sections`, { academicYearId: year.id, gradeLevelId: g5, name: HR })).body.id
})

test("dry run: validates everything, previews real outcome, saves nothing", async () => {
  const res = await imp(good)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const r = res.body
  assert.deepEqual(r.errors, [])
  assert.equal(r.committed, false)
  assert.equal(r.valid, 3)
  assert.equal(r.academicYear.name, "2026–27")
  assert.deepEqual(r.summary, { guardiansCreated: 3, guardiansLinked: 1, placedInHomeroom: 2 })
  assert.equal(r.preview[1].guardians[0].reused, true, "sibling links to the father created two rows above")
  assert.equal(r.preview[2].fullName, `Nada, Jr ${run}`, "quoted comma kept")
  assert.equal(await countByRun(), 0, "rolled back")
})

test("commit: all rows saved, homeroom placed, events written", async () => {
  const r = (await imp(good, false)).body
  assert.equal(r.committed, true, JSON.stringify(r.errors))
  assert.equal(await countByRun(), 3)
  const roster = (await call(ADMIN, "GET", `/sections/${hrId}`)).body.students
  assert.equal(roster.length, 2)
  const hana = roster.find((s) => s.fullName.startsWith("Hana"))
  const detail = (await call(ADMIN, "GET", `/students/${hana.id}`)).body
  assert.equal(detail.person.birthDate, "2016-03-14", "DD/MM/YYYY read as day-first")
  assert.equal(detail.person.gender, "female")
  assert.deepEqual(detail.guardians.map((g) => g.relation).sort(), ["father", "mother"])
  assert.ok(detail.siblings.some((s) => s.fullName.startsWith("Ziad")))
  const [ev] = await db`select count(*)::int n from core.outbox where topic = 'enrollment.added' and payload->>'sectionId' = ${hrId}`
  assert.equal(ev.n, 2)
})

test("re-import: existing students are caught, nothing duplicated", async () => {
  const r = (await imp(good, false)).body
  assert.equal(r.committed, false)
  assert.deepEqual(r.errors.map((e) => [e.line, e.column, e.code]), [[2, "national_id", "already_student"], [3, "national_id", "already_student"], [4, "national_id", "already_student"]])
  assert.equal(await countByRun(), 3)
})

test("errors: each points at row + column; a commit with errors saves nothing", async () => {
  const bad = [
    "student_code,full_name,grade,homeroom,guardian1_name,guardian1_phone,mystery",
    `X1,Ok ${run}b,Grade 5,,P,0109${Math.floor(1e6 + Math.random() * 9e6)},`,
    `X1,Dup Code ${run}b,,,P,0109${Math.floor(1e6 + Math.random() * 9e6)},`,
    `,Bad Grade ${run}b,Grade 99,,P,01091234567,`,
    `,Bad Phone ${run}b,,,P,12ab,`,
    `,,,,P,01091234567,`,
    `,No HR ${run}b,,Nope,P,01091234567,`,
    `,Wrong HR ${run}b,Grade 3,${HR},P,01091234567,`,
    `,No Guardian ${run}b,,,,,`,
    ",,,,,,",
  ].join("\n")
  const r = (await imp(bad, false)).body
  assert.equal(r.committed, false)
  assert.deepEqual(r.unknownColumns, ["mystery"])
  const got = r.errors.map((e) => `${e.line}:${e.column}:${e.code}`)
  for (const want of ["3:student_code:duplicate_in_file", "4:grade:unknown_grade", "5:guardian1_phone:invalid_format", "6:full_name:too_small", "7:homeroom:unknown_homeroom", "8:homeroom:homeroom_grade", "9:guardian1_name:too_small"])
    assert.ok(got.includes(want), `missing ${want} in ${got.join(", ")}`)
  assert.equal(r.total, 8, "blank row skipped")
  assert.equal((await db`select count(*)::int n from core.person where full_name like ${"%" + run + "b"}`)[0].n, 0)
})

test("Excel quirks: BOM, semicolons, quoted newline", async () => {
  const csv = "﻿full_name;guardian1_name;guardian1_phone\r\n" + `"Multi\nLine ${run}c";Dad;0128${Math.floor(1e6 + Math.random() * 9e6)}\r\n`
  const r = (await imp(csv)).body
  assert.deepEqual(r.errors, [])
  assert.equal(r.preview[0].fullName, `Multi\nLine ${run}c`)
})

test("file-level problems and authz", async () => {
  const missing = await imp("name,phone\nA,1")
  assert.equal(missing.status, 400)
  assert.equal(missing.body.code, "missing_columns")
  assert.equal((await imp("full_name\n")).body.code, "empty")
  assert.equal((await call("teacher@other.school", "POST", `/schools/${DEMO_SCHOOL}/students/import`, { csv: good })).status, 403)
})
