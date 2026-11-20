"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"

async function send(path: string, body: unknown): Promise<FormState> {
  const res = await apiSend("POST", path, body)
  if (res.ok) {
    revalidatePath("/setup")
    return { ok: Date.now() }
  }
  const t = await getTranslations("errors")
  const key = ({ 409: "conflict", 403: "forbidden", 400: "invalid" } as const)[res.status as 409 | 403 | 400] ?? "failed"
  return { error: t(key, { detail: res.message }) }
}

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "")

export async function createYear(schoolId: string, _: FormState, f: FormData) {
  const terms = [0, 1, 2]
    .map((i) => ({ name: str(f.get(`term${i}Name`)), startsOn: str(f.get(`term${i}Start`)), endsOn: str(f.get(`term${i}End`)) }))
    .filter((t) => t.name || t.startsOn || t.endsOn) // blank rows ignored; half-filled rows reach the API and fail validation
  return send(`/schools/${schoolId}/years`, { name: str(f.get("name")), startsOn: str(f.get("startsOn")), endsOn: str(f.get("endsOn")), terms })
}

export async function createGrade(schoolId: string, _: FormState, f: FormData) {
  return send(`/schools/${schoolId}/grade-levels`, { name: str(f.get("name")), ordinal: str(f.get("ordinal")) })
}

export async function createSubject(schoolId: string, _: FormState, f: FormData) {
  return send(`/schools/${schoolId}/subjects`, { code: str(f.get("code")), name: str(f.get("name")), nameAr: str(f.get("nameAr")) })
}

export async function createSection(schoolId: string, _: FormState, f: FormData) {
  return send(`/schools/${schoolId}/sections`, {
    academicYearId: str(f.get("academicYearId")),
    gradeLevelId: str(f.get("gradeLevelId")),
    subjectId: str(f.get("subjectId")) || null,
    name: str(f.get("name")),
  })
}
