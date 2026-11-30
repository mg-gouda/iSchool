"use server"

import { apiSend } from "@ischool/auth/server"
import { failure, str } from "@ischool/ui/form-state"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"

export type LoginResult = { error?: string; sentTo?: string; slip?: { name: string; username: string; password: string } } | null
type Created = { method: "invite" | "slip"; username: string; password?: string }

export async function createLogin(studentId: string, names: Record<string, string>, _: LoginResult, f: FormData): Promise<LoginResult> {
  const personId = str(f.get("personId"))
  const res = await apiSend<Created>("POST", `/people/${personId}/login`, { method: str(f.get("method")) })
  revalidatePath(`/students/${studentId}`)
  if (!res.ok) {
    if (res.body?.code === "no_email") return { error: (await getTranslations("logins"))("noEmail") }
    return { error: (await failure(res))?.error }
  }
  return res.data.password ? { slip: { name: names[personId], username: res.data.username, password: res.data.password } } : { sentTo: res.data.username }
}

export type ClassSlips = { slips?: { name: string; username: string; password: string }[]; error?: string; none?: boolean } | null

export async function classSlips(sectionId: string, _: ClassSlips): Promise<ClassSlips> {
  const res = await apiSend<{ fullName: string; fullNameAr: string | null; username: string; password: string }[]>("POST", `/sections/${sectionId}/logins`)
  if (!res.ok) return { error: (await failure(res))?.error }
  revalidatePath(`/classes/${sectionId}`)
  if (!res.data.length) return { none: true }
  return { slips: res.data.map((s) => ({ name: s.fullNameAr ? `${s.fullName} · ${s.fullNameAr}` : s.fullName, username: s.username, password: s.password })) }
}
