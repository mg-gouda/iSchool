import { api } from "@ischool/auth/server"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { buttonClass } from "@ischool/ui/button"
import { EmptyState } from "@ischool/ui/empty-state"
import { ChevronRight, Layers } from "lucide-react"
import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { Switcher } from "../lib/switcher"
import { currentSchool, currentUser, smsNav } from "../shell"

type Structure = {
  years: { id: string; name: string; startsOn: string; endsOn: string }[]
  gradeLevels: { id: string; name: string }[]
  subjects: { id: string; code: string; name: string; nameAr: string | null }[]
  sections: { id: string; name: string; academicYearId: string; gradeLevelId: string; subjectId: string | null; studentCount: number }[]
}

export default async function Classes({ searchParams }: { searchParams: Promise<{ school?: string; year?: string }> }) {
  const params = await searchParams
  const [t, locale, user, nav, { all, school }] = await Promise.all([getTranslations("classes"), getLocale(), currentUser(), smsNav(), currentSchool(params.school)])
  const s = await api<Structure>(`/schools/${school.id}/structure`)
  const today = new Date().toISOString().slice(0, 10)
  const year = s.years.find((y) => y.id === params.year) ?? s.years.find((y) => y.startsOn <= today && today <= y.endsOn) ?? s.years.at(-1)
  const subjects = new Map(s.subjects.map((x) => [x.id, (locale === "ar" && x.nameAr) || x.name]))
  const sections = s.sections.filter((x) => x.academicYearId === year?.id)

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("title")} description={school.name} />
      <Switcher items={all.map((x) => ({ id: x.id, label: x.name }))} current={school.id} param="school" keep={{}} />
      {!year || !sections.length ? (
        <EmptyState
          icon={Layers}
          title={t("emptyTitle")}
          action={
            <Link href={`/setup?school=${school.id}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
              {t("goSetup")}
            </Link>
          }
        >
          {year ? t("emptyBody", { year: year.name }) : t("noYear")}
        </EmptyState>
      ) : (
        <>
          <Switcher items={s.years.map((y) => ({ id: y.id, label: y.name }))} current={year.id} param="year" keep={{ school: school.id }} />
          <div className="flex flex-col gap-8">
            {s.gradeLevels
              .filter((g) => sections.some((x) => x.gradeLevelId === g.id))
              .map((g) => (
                <section key={g.id}>
                  <h2 className="mb-2 text-base font-semibold">
                    <bdi>{g.name}</bdi>
                  </h2>
                  <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
                    {sections
                      .filter((x) => x.gradeLevelId === g.id)
                      .sort((a, b) => Number(!!a.subjectId) - Number(!!b.subjectId) || a.name.localeCompare(b.name))
                      .map((x) => (
                        <li key={x.id}>
                          <Link href={`/classes/${x.id}`} className="group flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-sunken/60">
                            <span className="min-w-0 flex-1">
                              <bdi className="font-medium">{x.name}</bdi>
                              <span className="ms-2 text-ink-muted">· {x.subjectId ? <bdi>{subjects.get(x.subjectId)}</bdi> : t("homeroom")}</span>
                            </span>
                            <span className="text-[13px] text-ink-muted tabular-nums">{t("count", { n: x.studentCount })}</span>
                            <ChevronRight className="size-4 text-ink-muted rtl:-scale-x-100" aria-hidden />
                          </Link>
                        </li>
                      ))}
                  </ul>
                </section>
              ))}
          </div>
        </>
      )}
    </AppShell>
  )
}
