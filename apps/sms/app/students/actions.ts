"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { failure, str, type Describe } from "@ischool/ui/form-state"

const studentIds: Record<string, string> = {
  fullName: "s-fullName", fullNameAr: "s-fullNameAr", nationalId: "s-nationalId", birthDate: "s-birthDate",
  gender: "s-gender", gradeLevelId: "s-grade", code: "s-code", admittedOn: "s-admittedOn", status: "s-status",
}
const studentLabels: Record<string, string> = { gradeLevelId: "grade", status: "status" }

// Field ids/labels match fields.tsx. Guardian paths: "guardians.N.key" (admit) or "key" (add-guardian form, prefix g0).
async function describer(guardianOnly = false): Promise<Describe> {
  const t = await getTranslations("students")
  return (path) => {
    const g = guardianOnly ? ["0", path] : path.match(/^guardians\.(\d+)\.(\w+)$/)?.slice(1)
    if (g) {
      const [n, key] = g
      const who = guardianOnly ? "" : `${t(n === "0" ? "primaryGuardian" : "secondGuardianShort")} · `
      return { id: `g${n}-${key}`, label: who + t(`guardian.${key}`) }
    }
    if (path === "guardians") return { id: "g0-fullName", label: t("primaryGuardian") }
    const key = studentLabels[path] ?? path
    return studentIds[path] ? { id: studentIds[path], label: key === "status" ? t("status") : t(`fields.${key}`) } : undefined
  }
}

const guardianFrom = (f: FormData, p: string) => ({
  fullName: str(f.get(`${p}FullName`)),
  fullNameAr: str(f.get(`${p}FullNameAr`)),
  relation: str(f.get(`${p}Relation`)),
  phone: str(f.get(`${p}Phone`)),
  email: str(f.get(`${p}Email`)),
  nationalId: str(f.get(`${p}NationalId`)),
})

const personFrom = (f: FormData) => ({
  fullName: str(f.get("fullName")),
  fullNameAr: str(f.get("fullNameAr")),
  nationalId: str(f.get("nationalId")),
  birthDate: str(f.get("birthDate")),
  gender: str(f.get("gender")),
  gradeLevelId: str(f.get("gradeLevelId")),
})

export async function admitStudent(schoolId: string, _: FormState, f: FormData): Promise<FormState> {
  // Second guardian is optional: only sent if a name was typed.
  const guardians = [guardianFrom(f, "g0"), guardianFrom(f, "g1")].filter((g, i) => i === 0 || g.fullName)
  const res = await apiSend<{ id: string }>("POST", `/schools/${schoolId}/students`, {
    ...personFrom(f),
    code: str(f.get("code")),
    admittedOn: str(f.get("admittedOn")),
    guardians,
  })
  if (!res.ok) return failure(res, await describer())
  revalidatePath("/students")
  redirect(`/students/${res.data.id}`)
}

export async function editStudent(id: string, _: FormState, f: FormData): Promise<FormState> {
  const res = await apiSend("PATCH", `/students/${id}`, { ...personFrom(f), code: str(f.get("code")), status: str(f.get("status")) })
  if (!res.ok) return failure(res, await describer())
  revalidatePath(`/students/${id}`)
  return { ok: Date.now() }
}

export async function addGuardian(id: string, _: FormState, f: FormData): Promise<FormState> {
  const res = await apiSend("POST", `/students/${id}/guardians`, guardianFrom(f, "g0"))
  if (!res.ok) return failure(res, await describer(true))
  revalidatePath(`/students/${id}`)
  return { ok: Date.now() }
}

export async function removeGuardian(id: string, guardianId: string) {
  await apiSend("DELETE", `/students/${id}/guardians/${guardianId}`)
  revalidatePath(`/students/${id}`)
}
