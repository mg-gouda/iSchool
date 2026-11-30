import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { buttonClass } from "@ischool/ui/button"
import { ArrowLeft, Download } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { canEditStudents, currentSchool, currentUser, me, smsNav } from "../../shell"
import { runImport } from "./actions"
import { ImportForm } from "./import-form"

const guide = ["full_name", "full_name_ar", "student_code", "national_id", "birth_date", "gender", "grade", "homeroom", "guardianN"] as const

export default async function Import({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const params = await searchParams
  const [t, user, nav, m, { school }] = await Promise.all([getTranslations("import"), currentUser(), smsNav(), me(), currentSchool(params.school)])
  if (!canEditStudents(m.roles, school.id)) notFound()

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <Link href={`/students?school=${school.id}`} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader title={t("title")} description={school.name} />

      {/* Steps in reading order (1 then 2) in both directions; the working column is the wider one. */}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">

        <aside className="flex flex-col gap-4">
          <div>
            <h2 className="mb-1 text-base font-semibold">{t("step1")}</h2>
            <p className="mb-3 text-ink-muted">{t("step1Hint")}</p>
            <a href="/students/import/template" className={buttonClass({ variant: "secondary" })} download>
              <Download className="size-4" aria-hidden />
              {t("template")}
            </a>
          </div>
          <details className="rounded-xl border border-line bg-surface p-4 text-[13px]">
            <summary className="cursor-pointer font-medium">{t("columnsTitle")}</summary>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {guide.map((c) => (
                <div key={c} className="contents">
                  <dt dir="ltr" className="text-start">
                    <code>{c === "guardianN" ? "guardian1_* / guardian2_*" : c}</code>
                  </dt>
                  <dd className="text-ink-muted">{t(`columns.${c}`)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </aside>
        <section className="min-w-0">
          <h2 className="mb-1 text-base font-semibold">{t("step2")}</h2>
          <p className="mb-4 max-w-[65ch] text-ink-muted">{t("step2Hint")}</p>
          <ImportForm action={runImport.bind(null, school.id)} />
        </section>
      </div>
    </AppShell>
  )
}
