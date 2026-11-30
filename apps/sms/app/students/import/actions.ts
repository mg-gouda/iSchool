"use server"

import { apiSend } from "@ischool/auth/server"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"

export type ImportError = { line: number; column?: string; text: string }
export type ImportReport = {
  dryRun: boolean
  committed: boolean
  total: number
  valid: number
  errors: ImportError[]
  unknownColumns: string[]
  academicYear: { name: string } | null
  summary: { guardiansCreated: number; guardiansLinked: number; placedInHomeroom: number }
  preview: { line: number; code: string; fullName: string; homeroom: string | null; guardians: { reused: boolean }[] }[]
}
export type ImportState = { report?: ImportReport; error?: string; at?: number } | null

type RawError = { line: number; column?: string; code: string; message: string; params?: Record<string, string | number> }

// Excel "CSV (Comma delimited)" on Arabic Windows saves Windows-1256, not UTF-8: try UTF-8 strictly, then fall back.
function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1256").decode(bytes)
  }
}

// Row-error codes with their own wording; zod codes reuse the shared form messages.
const own = ["duplicate_in_file", "already_student", "duplicate_code", "unknown_grade", "unknown_homeroom", "homeroom_grade", "no_year", "failed"]
const custom: Record<string, string> = { "phone or email is required": "contact", "invalid phone number": "phone", "at least one guardian is required": "guardianRequired" }

export async function runImport(schoolId: string, _: ImportState, f: FormData): Promise<ImportState> {
  const t = await getTranslations("import")
  const file = f.get("file")
  if (!(file instanceof File) || !file.size) return { error: t("noFile") }
  if (file.size > 6_000_000) return { error: t("tooBig") }
  const dryRun = f.get("mode") !== "commit"
  const res = await apiSend<Omit<ImportReport, "errors"> & { errors: RawError[] }>("POST", `/schools/${schoolId}/students/import`, {
    csv: decode(new Uint8Array(await file.arrayBuffer())),
    dryRun,
  })
  if (!res.ok) {
    const code = res.body?.code as string | undefined
    return { error: code && ["missing_columns", "empty", "too_many"].includes(code) ? t(`fileErrors.${code}`) : res.message }
  }
  const te = await getTranslations("errors.issues")
  const text = (e: RawError) =>
    own.includes(e.code) ? t(`errors.${e.code}`, e.params ?? {})
    : custom[e.message] ? te(custom[e.message])
    : e.code === "too_small" ? te("required")
    : e.code === "too_big" ? te("tooLong")
    : e.code === "invalid_format" ? te("format")
    : e.code === "invalid_value" ? te("choice")
    : e.message
  if (res.data.committed) revalidatePath("/students")
  return { at: Date.now(), report: { ...res.data, errors: res.data.errors.map((e) => ({ line: e.line, column: e.column, text: text(e) })) } }
}
