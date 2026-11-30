"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"
import { failure, str } from "../../lib/form-state"

// Form fields: s:<studentId> = status, n:<studentId> = note.
export async function saveAttendance(sectionId: string, date: string, _: FormState, f: FormData): Promise<FormState> {
  const marks = [...f.keys()]
    .filter((k) => k.startsWith("s:"))
    .map((k) => ({ studentId: k.slice(2), status: str(f.get(k)), note: str(f.get(`n:${k.slice(2)}`)) }))
  const res = await apiSend<{ counts: Record<string, number> }>("PUT", `/sections/${sectionId}/attendance`, { date, marks })
  const t = await getTranslations("attendance")
  if (!res.ok) {
    const code = res.body?.code as string | undefined
    return code === "future" || code === "outside_year" ? { error: t(`errors.${code}`) } : failure(res)
  }
  revalidatePath(`/attendance/${sectionId}`)
  revalidatePath("/attendance")
  return { ok: Date.now(), notice: t("saved", res.data.counts) }
}
