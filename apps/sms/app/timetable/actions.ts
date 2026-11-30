"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"
import { failure, str } from "@ischool/ui/form-state"

type Conflict = { type: "teacher" | "students" | "room"; section: string; detail: string }

export async function placeClass(weekday: number, periodId: string, _: FormState, f: FormData): Promise<FormState> {
  const sectionId = str(f.get("sectionId"))
  const t = await getTranslations("timetable")
  if (!sectionId) return { error: t("pickClass") }
  const res = await apiSend("POST", `/sections/${sectionId}/schedule`, { weekday, periodId, room: str(f.get("room")) })
  if (!res.ok) {
    const conflicts = res.body?.conflicts as Conflict[] | undefined
    if (res.status === 409 && conflicts?.length) return { error: [t("clash"), ...conflicts.map((c) => t(`conflict.${c.type}`, { section: c.section, detail: c.detail }))].join("\n") }
    if (res.status === 409) return { error: t("already") }
    if (res.body?.code === "closed_day") return { error: t("closedDay") }
    return failure(res)
  }
  revalidatePath("/timetable")
  return { ok: Date.now() }
}

export async function removeEntry(entryId: string) {
  await apiSend("DELETE", `/schedule/${entryId}`)
  revalidatePath("/timetable")
}

// Setup → bell schedule. Rows p<i>Name/Start/End(/Id), blank rows ignored, "remove" checkbox drops a row.
export async function saveBell(schoolId: string, _: FormState, f: FormData): Promise<FormState> {
  const rows = [...f.keys()].filter((k) => /^p\d+Name$/.test(k)).map((k) => k.slice(0, -4))
  const periods = rows
    .filter((r) => str(f.get(`${r}Name`)) && f.get(`${r}Remove`) !== "on")
    .map((r) => ({ id: str(f.get(`${r}Id`)) || null, name: str(f.get(`${r}Name`)), startsAt: str(f.get(`${r}Start`)), endsAt: str(f.get(`${r}End`)) }))
  const days = f.getAll("day").map(Number)
  const res = await apiSend("PUT", `/schools/${schoolId}/bell`, { days, periods })
  if (!res.ok) {
    if (res.status === 409) return { error: (await getTranslations("timetable"))("periodInUse") }
    return failure(res)
  }
  revalidatePath("/setup")
  revalidatePath("/timetable")
  return { ok: Date.now(), notice: (await getTranslations("timetable"))("bellSaved") }
}
