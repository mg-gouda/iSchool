"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"
import { failure, str, type Describe } from "@ischool/ui/form-state"

const ids: Record<string, string> = { fullName: "st-fullName", fullNameAr: "st-fullNameAr", email: "st-email", phone: "st-phone", roles: "st-role-teacher" }

async function describer(): Promise<Describe> {
  const t = await getTranslations("staff.fields")
  return (path) => (ids[path] ? { id: ids[path], label: t(path) } : undefined)
}

const done = (notice?: string): FormState => {
  revalidatePath("/staff")
  return { ok: Date.now(), notice }
}

export async function addStaff(schoolId: string, _: FormState, f: FormData): Promise<FormState> {
  const email = str(f.get("email"))
  const res = await apiSend<{ inviteSent: boolean }>("POST", `/schools/${schoolId}/staff`, {
    fullName: str(f.get("fullName")),
    fullNameAr: str(f.get("fullNameAr")),
    email,
    phone: str(f.get("phone")),
    roles: f.getAll("role"),
    invite: f.get("invite") === "on",
  })
  if (!res.ok) return failure(res, await describer())
  return done(res.data.inviteSent ? (await getTranslations("staff"))("inviteSent", { email }) : undefined)
}

export async function saveRoles(schoolId: string, personId: string, _: FormState, f: FormData): Promise<FormState> {
  const res = await apiSend("PATCH", `/schools/${schoolId}/staff/${personId}`, { roles: f.getAll("role") })
  if (!res.ok) return failure(res)
  return done((await getTranslations("staff"))("rolesSaved"))
}

export async function invite(schoolId: string, personId: string, email: string, _: FormState): Promise<FormState> {
  const res = await apiSend("POST", `/schools/${schoolId}/staff/${personId}/invite`)
  if (!res.ok) return failure(res)
  return done((await getTranslations("staff"))("inviteSent", { email }))
}

export async function setLogin(schoolId: string, personId: string, enabled: boolean, _: FormState): Promise<FormState> {
  const res = await apiSend("POST", `/schools/${schoolId}/staff/${personId}/login`, { enabled })
  if (!res.ok) return failure(res)
  return done()
}
