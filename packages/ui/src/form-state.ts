// Shared by SMS + LMS server actions: API failure → translated FormState.
import type { ApiIssue, ApiResult } from "@ischool/auth/server"
import type { FormState } from "./action-form"
import { getTranslations } from "next-intl/server"

// Maps an API issue path ("guardians.0.phone") to the form control id + its translated label.
export type Describe = (path: string) => { id: string; label: string } | undefined

// Messages the API sets itself (refines, regex), by English text → translation key. Checked before generic codes.
const custom: Record<string, string> = {
  "phone or email is required": "contact",
  "invalid phone number": "phone",
  "must end after it starts": "endBeforeStart",
  "at least one guardian is required": "guardianRequired",
}

// API failure → translated message for ActionForm. 400s list each field in the user's language and flag the inputs.
export async function failure(res: Extract<ApiResult<unknown>, { ok: false }>, describe?: Describe): Promise<FormState> {
  const t = await getTranslations("errors")
  if (res.status === 400 && res.issues?.length && describe) {
    const msg = (i: ApiIssue) =>
      custom[i.message] ? t(`issues.${custom[i.message]}`)
      : i.code === "too_small" ? t("issues.required")
      : i.code === "too_big" ? t("issues.tooLong")
      : i.code === "invalid_format" || i.code === "invalid_string" ? t("issues.format")
      : i.code === "invalid_value" || i.code === "invalid_enum_value" ? t("issues.choice")
      : i.message
    const lines = res.issues.map((i) => `${describe(i.path)?.label ?? i.path}: ${msg(i)}`)
    return { error: [t("checkFields"), ...lines].join("\n"), invalid: res.issues.map((i) => describe(i.path)?.id).filter((x) => x !== undefined) }
  }
  const key = ({ 409: "conflict", 403: "forbidden", 400: "invalid" } as const)[res.status as 409 | 403 | 400] ?? "failed"
  return { error: t(key, { detail: res.message }) }
}

export const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "")
