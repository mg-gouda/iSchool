// Form field groups shared by admit / edit / add-guardian. Ids are prefixed so several groups can share a page.
import { Field } from "@ischool/ui/field"
import { Select } from "@ischool/ui/select"
import { getTranslations } from "next-intl/server"

export const statusTone = { active: "success", withdrawn: "warning", graduated: "neutral" } as const

type Grade = { id: string; name: string }
export type StudentDefaults = Partial<Record<"fullName" | "fullNameAr" | "nationalId" | "birthDate" | "gender" | "gradeLevelId" | "code", string | null>>

export async function StudentFields({ grades, defaults = {}, codeHint }: { grades: Grade[]; defaults?: StudentDefaults; codeHint?: boolean }) {
  const t = await getTranslations("students.fields")
  const d = (k: keyof StudentDefaults) => defaults[k] ?? undefined
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("fullName")} name="fullName" id="s-fullName" defaultValue={d("fullName")} required dir="ltr" autoComplete="off" />
      <Field label={t("fullNameAr")} name="fullNameAr" id="s-fullNameAr" defaultValue={d("fullNameAr")} dir="rtl" lang="ar" autoComplete="off" />
      <Field label={t("birthDate")} name="birthDate" id="s-birthDate" type="date" defaultValue={d("birthDate")} />
      <Select label={t("gender")} name="gender" id="s-gender" defaultValue={d("gender") ?? ""}>
        <option value="">{t("unspecified")}</option>
        <option value="male">{t("male")}</option>
        <option value="female">{t("female")}</option>
      </Select>
      <Field label={t("nationalId")} name="nationalId" id="s-nationalId" defaultValue={d("nationalId")} dir="ltr" inputMode="numeric" hint={t("nationalIdHint")} />
      <Select label={t("grade")} name="gradeLevelId" id="s-grade" defaultValue={d("gradeLevelId") ?? ""}>
        <option value="">{t("noGrade")}</option>
        {grades.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </Select>
      <Field label={t("code")} name="code" id="s-code" defaultValue={d("code")} dir="ltr" required={!codeHint} hint={codeHint ? t("codeHint") : undefined} />
    </div>
  )
}

export async function GuardianFields({ prefix, required }: { prefix: string; required?: boolean }) {
  const t = await getTranslations("students.guardian")
  const id = (k: string) => `${prefix}-${k}`
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("fullName")} name={`${prefix}FullName`} id={id("fullName")} required={required} dir="ltr" autoComplete="off" />
      <Field label={t("fullNameAr")} name={`${prefix}FullNameAr`} id={id("fullNameAr")} dir="rtl" lang="ar" autoComplete="off" />
      <Select label={t("relation")} name={`${prefix}Relation`} id={id("relation")} required={required}>
        <option value="father">{t("father")}</option>
        <option value="mother">{t("mother")}</option>
        <option value="guardian">{t("guardian")}</option>
      </Select>
      <Field label={t("phone")} name={`${prefix}Phone`} id={id("phone")} type="tel" dir="ltr" inputMode="tel" placeholder="010 1234 5678" />
      <Field label={t("email")} name={`${prefix}Email`} id={id("email")} type="email" dir="ltr" />
      <Field label={t("nationalId")} name={`${prefix}NationalId`} id={id("nationalId")} dir="ltr" inputMode="numeric" />
    </div>
  )
}
