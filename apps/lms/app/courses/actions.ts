"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { failure, str } from "@ischool/ui/form-state"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"

export async function editCourse(id: string, _: FormState, f: FormData): Promise<FormState> {
  const res = await apiSend("PATCH", `/lms/courses/${id}`, { title: str(f.get("title")), titleAr: str(f.get("titleAr")), description: str(f.get("description")) })
  if (!res.ok) return failure(res)
  revalidatePath(`/courses/${id}`)
  return { ok: Date.now(), notice: (await getTranslations("course"))("saved") }
}

export async function setPublished(id: string, published: boolean, _: FormState): Promise<FormState> {
  const res = await apiSend("PATCH", `/lms/courses/${id}`, { published })
  if (!res.ok) return failure(res)
  revalidatePath(`/courses/${id}`)
  revalidatePath("/")
  return { ok: Date.now() }
}
