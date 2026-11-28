import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { buttonClass } from "@ischool/ui/button"
import { Field } from "@ischool/ui/field"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import type { ReactNode } from "react"
import { canEditStudents, currentSchool, currentUser, me, smsNav } from "../../shell"
import { admitStudent } from "../actions"
import { GuardianFields, StudentFields } from "../fields"

const Group = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <fieldset className="flex flex-col gap-4 border-t border-line pt-6 first-of-type:border-t-0 first-of-type:pt-0">
    <legend className="contents">
      <span className="text-base font-semibold">{title}</span>
    </legend>
    {hint && <p className="-mt-2 max-w-[65ch] text-ink-muted">{hint}</p>}
    {children}
  </fieldset>
)

export default async function Admit({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const params = await searchParams
  const [t, user, nav, m, { school }] = await Promise.all([getTranslations("students"), currentUser(), smsNav(), me(), currentSchool(params.school)])
  if (!canEditStudents(m.roles, school.id)) notFound()
  const { gradeLevels } = await api<{ gradeLevels: { id: string; name: string }[] }>(`/schools/${school.id}/structure`)
  const today = new Date().toISOString().slice(0, 10)

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("admitTitle")} description={school.name} />
      <ActionForm action={admitStudent.bind(null, school.id)} className="flex max-w-3xl flex-col gap-8">
        <Group title={t("studentGroup")}>
          <StudentFields grades={gradeLevels} codeHint />
          <Field label={t("fields.admittedOn")} name="admittedOn" id="s-admittedOn" type="date" defaultValue={today} className="sm:max-w-[calc(50%-0.375rem)]" />
        </Group>
        <Group title={t("primaryGuardian")} hint={t("guardianHint")}>
          <GuardianFields prefix="g0" required />
        </Group>
        <details className="border-t border-line pt-6">
          <summary className="w-fit cursor-pointer list-none text-base font-semibold [&::-webkit-details-marker]:hidden">
            <span className="me-1.5 inline-block text-ink-muted rtl:-scale-x-100">›</span>
            {t("secondGuardian")}
          </summary>
          <div className="mt-4">
            <GuardianFields prefix="g1" />
          </div>
        </details>
        <div className="flex items-center gap-2 border-t border-line pt-6">
          <SubmitButton>{t("admitSubmit")}</SubmitButton>
          <Link href={`/students?school=${school.id}`} className={buttonClass({ variant: "ghost" })}>
            {t("cancel")}
          </Link>
        </div>
      </ActionForm>
    </AppShell>
  )
}
