"use server"

import { api, apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"
import { failure } from "@ischool/ui/form-state"

type Conflict = { studentId: string; section: string }

async function enroll(sectionId: string, body: { studentIds?: string[]; allInGrade?: boolean }): Promise<FormState> {
  const res = await apiSend("POST", `/sections/${sectionId}/enrollments`, body)
  if (res.ok) {
    revalidatePath(`/classes/${sectionId}`)
    return { ok: Date.now() }
  }
  // Rule clash: name each student and the class they're already in.
  const conflicts = res.body?.conflicts as Conflict[] | undefined
  if (res.status === 409 && conflicts) {
    const t = await getTranslations("classes")
    const eligible = await api<{ id: string; fullName: string }[]>(`/sections/${sectionId}/eligible`)
    const name = (id: string) => eligible.find((s) => s.id === id)?.fullName ?? id
    return { error: [t(res.body?.kind === "homeroom" ? "conflictHomeroom" : "conflict"), ...conflicts.map((c) => `${name(c.studentId)} → ${c.section}`)].join("\n") }
  }
  return failure(res)
}

export async function enrollSelected(sectionId: string, _: FormState, f: FormData) {
  const studentIds = f.getAll("studentId").filter((v): v is string => typeof v === "string")
  if (!studentIds.length) return { error: (await getTranslations("classes"))("pickSome") }
  return enroll(sectionId, { studentIds })
}

export async function enrollGrade(sectionId: string, _: FormState) {
  return enroll(sectionId, { allInGrade: true })
}

export async function removeFromClass(sectionId: string, studentId: string) {
  await apiSend("DELETE", `/sections/${sectionId}/enrollments/${studentId}`)
  revalidatePath(`/classes/${sectionId}`)
}

export async function assignTeacher(sectionId: string, _: FormState, f: FormData): Promise<FormState> {
  const personId = f.get("personId")
  if (typeof personId !== "string" || !personId) return { error: (await getTranslations("classes"))("pickTeacher") }
  const res = await apiSend("POST", `/sections/${sectionId}/teachers`, { personId })
  if (!res.ok) return failure(res)
  revalidatePath(`/classes/${sectionId}`)
  return { ok: Date.now() }
}

export async function unassignTeacher(sectionId: string, personId: string) {
  await apiSend("DELETE", `/sections/${sectionId}/teachers/${personId}`)
  revalidatePath(`/classes/${sectionId}`)
}
