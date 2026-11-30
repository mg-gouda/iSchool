// CSV student import. Always validates the whole file; the real import runs inside a transaction that is
// rolled back for a dry run or when any row fails, so the preview shows exactly what a commit would do
// (codes, guardians linked to existing records) and a commit is all-or-nothing.
import { BadRequestException, Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common"
import { and, asc, desc, eq, inArray, isNull, lte, gte } from "drizzle-orm"
import { z } from "zod"
import { assertEditStudents, CurrentAuth, type Auth } from "../auth/auth"
import { parse } from "../common/validate"
import { withTenant } from "../db/client"
import { academicYear, enrollment, gradeLevel, person, section } from "../db/schema/core"
import { student } from "../db/schema/sms"
import { emit } from "../outbox/outbox"
import { gender, isoDateFrom, latinDigits, parseCsv, relation } from "./csv"
import { admitBody, admitInTx } from "./students.controller"
import { schoolOr404 } from "./school"

const MAX_ROWS = 2000
const guardianCols = (n: number) => ["name", "name_ar", "relation", "phone", "email", "national_id"].map((k) => `guardian${n}_${k}`)
export const COLUMNS = ["student_code", "full_name", "full_name_ar", "national_id", "birth_date", "gender", "grade", "homeroom", "admitted_on", ...guardianCols(1), ...guardianCols(2)]

// zod path (admitBody) → CSV column, so errors point at the cell the user must fix.
const pathToColumn = (path: string) => {
  const g = path.match(/^guardians\.(\d+)\.(\w+)$/)
  if (g) return `guardian${Number(g[1]) + 1}_${{ fullName: "name", fullNameAr: "name_ar", nationalId: "national_id" }[g[2]] ?? g[2]}`
  return ({ fullName: "full_name", fullNameAr: "full_name_ar", nationalId: "national_id", birthDate: "birth_date", code: "student_code", gradeLevelId: "grade", admittedOn: "admitted_on", guardians: "guardian1_name" } as Record<string, string>)[path] ?? path
}

const importBody = z.object({ csv: z.string().min(1).max(6_000_000), dryRun: z.boolean().default(true), academicYearId: z.uuid().nullish() })

// `params` lets clients translate the message (e.g. { row: 3 }) without parsing English.
type RowError = { line: number; column?: string; code: string; message: string; params?: Record<string, string | number> }
class Rollback extends Error {
  constructor(readonly report: object) {
    super("rollback")
  }
}

@Controller("schools/:id/students/import")
export class ImportController {
  @Post()
  @HttpCode(200)
  async import(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) schoolId: string, @Body() body: unknown) {
    assertEditStudents(auth, schoolId)
    const b = parse(importBody, body)
    const rows = parseCsv(b.csv)
    const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"))
    if (!header.includes("full_name")) throw new BadRequestException({ message: "The file needs a full_name column (use the template)", code: "missing_columns" })
    const unknownColumns = header.filter((h) => h && !COLUMNS.includes(h))
    // Record index + 1 = spreadsheet row number (header is row 1). Fully blank rows are skipped.
    const data = rows
      .slice(1)
      .map((r, i) => ({ line: i + 2, c: Object.fromEntries(header.map((h, j) => [h, latinDigits((r[j] ?? "").trim())])) as Record<string, string> }))
      .filter((r) => Object.values(r.c).some(Boolean))
    if (!data.length) throw new BadRequestException({ message: "The file has no student rows", code: "empty" })
    if (data.length > MAX_ROWS) throw new BadRequestException({ message: `At most ${MAX_ROWS} students per file`, code: "too_many" })

    try {
      return await withTenant(auth, async (tx) => {
        await schoolOr404(tx, schoolId)
        const today = new Date().toISOString().slice(0, 10)
        const grades = await tx.select().from(gradeLevel).where(eq(gradeLevel.schoolId, schoolId))
        const [year] = await tx
          .select()
          .from(academicYear)
          .where(and(eq(academicYear.schoolId, schoolId), b.academicYearId ? eq(academicYear.id, b.academicYearId) : and(lte(academicYear.startsOn, today), gte(academicYear.endsOn, today))))
          .orderBy(desc(academicYear.startsOn))
          .limit(1)
        const homerooms = year ? await tx.select().from(section).where(and(eq(section.academicYearId, year.id), isNull(section.subjectId))).orderBy(asc(section.name)) : []
        const key = (v: string) => v.trim().toLowerCase()

        // Existing students this file would duplicate: by student code or national ID.
        const codes = data.map((r) => r.c.student_code).filter(Boolean)
        const nids = data.map((r) => r.c.national_id).filter(Boolean)
        const existingCodes = new Set(
          codes.length ? (await tx.select({ code: student.code }).from(student).where(and(eq(student.schoolId, schoolId), inArray(student.code, codes)))).map((x) => x.code) : [],
        )
        const existingNids = new Map(
          nids.length
            ? (
                await tx
                  .select({ nid: person.nationalId, code: student.code })
                  .from(student)
                  .innerJoin(person, eq(person.id, student.personId))
                  .where(and(eq(student.schoolId, schoolId), inArray(person.nationalId, nids)))
              ).map((x) => [x.nid!, x.code])
            : [],
        )

        const errors: RowError[] = []
        const err = (line: number, column: string | undefined, code: string, message: string, params?: RowError["params"]) => errors.push({ line, column, code, message, params })
        const seenCodes = new Map<string, number>()
        const seenNids = new Map<string, number>()
        const valid: { line: number; data: z.infer<typeof admitBody>; homeroom?: (typeof homerooms)[number] }[] = []

        for (const { line, c } of data) {
          const before = errors.length
          let gradeId = c.grade ? grades.find((g) => key(g.name) === key(c.grade))?.id : undefined
          if (c.grade && !gradeId) err(line, "grade", "unknown_grade", `No grade named "${c.grade}" in this school`, { value: c.grade })
          const hr = c.homeroom ? homerooms.find((h) => key(h.name) === key(c.homeroom)) : undefined
          if (c.homeroom && !year) err(line, "homeroom", "no_year", "No current academic year to place students in")
          else if (c.homeroom && !hr) err(line, "homeroom", "unknown_homeroom", `No homeroom named "${c.homeroom}" in ${year!.name}`, { value: c.homeroom, year: year!.name })
          else if (hr && gradeId && hr.gradeLevelId !== gradeId) err(line, "homeroom", "homeroom_grade", `Homeroom "${hr.name}" belongs to another grade`, { value: hr.name })
          if (hr && !c.grade) gradeId = hr.gradeLevelId // homeroom implies the grade

          for (const [col, value, seen, existing, dupCode] of [
            ["student_code", c.student_code, seenCodes, existingCodes.has(c.student_code) ? c.student_code : undefined, "duplicate_code"],
            ["national_id", c.national_id, seenNids, existingNids.get(c.national_id), "already_student"],
          ] as const) {
            if (!value) continue
            if (seen.has(value)) err(line, col, "duplicate_in_file", `Same as row ${seen.get(value)}`, { row: seen.get(value)! })
            else if (existing) err(line, col, dupCode, `Already a student here (code ${existing})`, { code: existing })
            seen.set(value, line)
          }

          const guardians = [1, 2]
            .map((n) => {
              const g = (k: string) => c[`guardian${n}_${k}`] ?? ""
              return { fullName: g("name"), fullNameAr: g("name_ar"), relation: relation(g("relation") || "guardian"), phone: g("phone"), email: g("email"), nationalId: g("national_id") }
            })
            .filter((g) => g.fullName || g.phone || g.email || g.nationalId)
          const parsed = admitBody.safeParse({
            fullName: c.full_name, fullNameAr: c.full_name_ar, nationalId: c.national_id, birthDate: isoDateFrom(c.birth_date ?? ""),
            gender: gender(c.gender ?? ""), code: c.student_code, gradeLevelId: gradeId ?? "", admittedOn: isoDateFrom(c.admitted_on || today), guardians,
          })
          if (!parsed.success) for (const i of parsed.error.issues) err(line, pathToColumn(i.path.join(".")), i.code === "custom" ? "invalid" : i.code, i.message)
          if (errors.length === before && parsed.success) valid.push({ line, data: parsed.data, homeroom: hr })
        }

        // Run the real thing (savepoint per row so one surprise DB error doesn't hide the rest).
        const preview = []
        let guardiansLinked = 0
        let guardiansCreated = 0
        for (const v of valid) {
          try {
            const created = await tx.transaction(async (sp) => {
              const s = await admitInTx(sp, auth, schoolId, v.data)
              if (v.homeroom) {
                await sp.insert(enrollment).values({ tenantId: auth.tenantId, sectionId: v.homeroom.id, personId: s.personId, role: "student", startsOn: today })
                await emit(sp, "enrollment.added", { sectionId: v.homeroom.id, personIds: [s.personId] })
              }
              return s
            })
            guardiansLinked += created.guardians.filter((g) => g.reused).length
            guardiansCreated += created.guardians.filter((g) => !g.reused).length
            if (preview.length < 100)
              preview.push({ line: v.line, id: created.id, code: created.code, fullName: v.data.fullName, gradeLevelId: created.gradeLevelId, homeroom: v.homeroom?.name ?? null, guardians: created.guardians })
          } catch (e) {
            const code = (e as { cause?: { code?: string } }).cause?.code
            err(v.line, code === "23505" ? "student_code" : undefined, code === "23505" ? "duplicate_code" : "failed", code === "23505" ? "Student code already in use" : "Could not save this row")
          }
        }

        errors.sort((a, b) => a.line - b.line)
        const report = {
          dryRun: b.dryRun,
          committed: !b.dryRun && !errors.length,
          total: data.length,
          valid: data.length - new Set(errors.map((e) => e.line)).size,
          errors,
          unknownColumns,
          academicYear: year ? { id: year.id, name: year.name } : null,
          summary: { guardiansCreated, guardiansLinked, placedInHomeroom: valid.filter((v) => v.homeroom).length },
          preview,
        }
        if (!report.committed) throw new Rollback(report)
        return report
      })
    } catch (e) {
      if (e instanceof Rollback) return e.report
      throw e
    }
  }
}
