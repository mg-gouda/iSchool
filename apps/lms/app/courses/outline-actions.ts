"use server"

import { apiSend } from "@ischool/auth/server"
import type { FormState } from "@ischool/ui/action-form"
import { failure, str } from "@ischool/ui/form-state"
import { getTranslations } from "next-intl/server"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

// Every outline change re-renders the course page (and any open lesson).
const done = (courseId: string): FormState => {
  revalidatePath(`/courses/${courseId}`)
  revalidatePath("/lessons", "layout")
  return { ok: Date.now() }
}

export async function addUnit(courseId: string, _: FormState, f: FormData) {
  const res = await apiSend("POST", `/lms/courses/${courseId}/units`, { title: str(f.get("title")) })
  return res.ok ? done(courseId) : failure(res)
}

export async function renameUnit(courseId: string, unitId: string, _: FormState, f: FormData) {
  const res = await apiSend("PATCH", `/lms/units/${unitId}`, { title: str(f.get("title")) })
  return res.ok ? done(courseId) : failure(res)
}

export async function removeUnit(courseId: string, unitId: string, _: FormState) {
  const res = await apiSend("DELETE", `/lms/units/${unitId}`)
  if (!res.ok && res.status === 409) return { error: (await getTranslations("outline"))("unitNotEmpty") }
  return res.ok ? done(courseId) : failure(res)
}

export async function move(courseId: string, kind: "units" | "lessons", id: string, dir: "up" | "down") {
  await apiSend("POST", `/lms/${kind}/${id}/move`, { dir })
  done(courseId)
}

// New lessons start as drafts; go straight to the lesson to write it.
export async function addLesson(courseId: string, unitId: string, _: FormState, f: FormData): Promise<FormState> {
  const res = await apiSend<{ id: string }>("POST", `/lms/units/${unitId}/lessons`, { title: str(f.get("title")) })
  if (!res.ok) return failure(res)
  done(courseId)
  redirect(`/lessons/${res.data.id}?edit`)
}

export async function editLesson(courseId: string, id: string, _: FormState, f: FormData): Promise<FormState> {
  const res = await apiSend("PATCH", `/lms/lessons/${id}`, { title: str(f.get("title")), body: str(f.get("body")) })
  if (!res.ok) return failure(res)
  done(courseId)
  return { ok: Date.now(), notice: (await getTranslations("outline"))("saved") }
}

export async function setLessonPublished(courseId: string, id: string, published: boolean, _: FormState) {
  const res = await apiSend("PATCH", `/lms/lessons/${id}`, { published })
  return res.ok ? done(courseId) : failure(res)
}

export async function removeLesson(courseId: string, id: string, _: FormState): Promise<FormState> {
  const res = await apiSend("DELETE", `/lms/lessons/${id}`)
  if (!res.ok) return failure(res)
  done(courseId)
  redirect(`/courses/${courseId}`)
}
