import { api } from "@ischool/auth/server"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { EmptyState } from "@ischool/ui/empty-state"
import { CalendarDays } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import { Switcher } from "../lib/switcher"
import { canEditStudents, currentSchool, currentUser, me, smsNav } from "../shell"
import { WeekGrid, type Bell, type Entry } from "./week-grid"

type Structure = {
  years: { id: string; name: string; startsOn: string; endsOn: string }[]
  gradeLevels: { id: string; name: string }[]
  subjects: { id: string; code: string; name: string; nameAr: string | null }[]
  sections: { id: string; name: string; academicYearId: string; gradeLevelId: string; subjectId: string | null }[]
}

export default async function Timetable({ searchParams }: { searchParams: Promise<{ school?: string; class?: string; view?: string }> }) {
  const params = await searchParams
  const [t, locale, user, nav, m, { all, school }] = await Promise.all([getTranslations("timetable"), getLocale(), currentUser(), smsNav(), me(), currentSchool(params.school)])
  const office = canEditStudents(m.roles, school.id)
  const isTeacher = m.roles.some((r) => r.role === "teacher" && r.schoolId === school.id)
  const s = await api<Structure>(`/schools/${school.id}/structure`)
  const today = new Date().toISOString().slice(0, 10)
  const year = s.years.find((y) => y.startsOn <= today && today <= y.endsOn) ?? s.years.at(-1)
  const homerooms = s.sections.filter((x) => x.academicYearId === year?.id && !x.subjectId)
  // Teachers land on their own week; the office on the first homeroom.
  const mine = params.view === "mine" || (!params.class && isTeacher && !office)
  const current = mine ? undefined : (homerooms.find((h) => h.id === params.class) ?? homerooms[0])
  const data = await api<Bell & { entries: Entry[] }>(`/schools/${school.id}/timetable?${mine ? "teacher=me" : current ? `section=${current.id}` : ""}`)
  const subjects = new Map(s.subjects.map((x) => [x.id, (locale === "ar" && x.nameAr) || x.name]))
  // Classes that can go into this homeroom's week: the homeroom itself + this grade's subject classes.
  const candidates =
    office && current
      ? s.sections
          .filter((x) => x.academicYearId === year?.id && x.gradeLevelId === current.gradeLevelId && (x.subjectId || x.id === current.id))
          .map((x) => ({ id: x.id, label: x.subjectId ? `${subjects.get(x.subjectId)} · ${x.name}` : `${t("homeroom")} · ${x.name}` }))
      : undefined

  const views = [
    ...(isTeacher ? [{ id: "mine", label: t("myWeek") }] : []),
    ...homerooms.map((h) => ({ id: h.id, label: h.name })),
  ]

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("title")} description={year ? <bdi>{year.name}</bdi> : undefined} />
      <Switcher items={all.map((x) => ({ id: x.id, label: x.name }))} current={school.id} param="school" keep={{}} />
      {!views.length ? (
        <EmptyState icon={CalendarDays} title={t("emptyTitle")}>
          {t("emptyBody")}
        </EmptyState>
      ) : (
        <>
          <nav className="mb-4 flex flex-wrap gap-2" aria-label={t("pick")}>
            {views.map((v) => {
              const active = v.id === "mine" ? mine : v.id === current?.id && !mine
              const href = v.id === "mine" ? `?school=${school.id}&view=mine` : `?school=${school.id}&class=${v.id}`
              return (
                <a key={v.id} href={href} aria-current={active ? "true" : undefined} className={active ? "rounded-full border border-ink bg-ink px-3 py-1 text-[13px] text-bg" : "rounded-full border border-line-strong px-3 py-1 text-[13px] text-ink-muted hover:text-ink"}>
                  <bdi>{v.label}</bdi>
                </a>
              )
            })}
          </nav>
          {office && current && <p className="mb-3 max-w-[70ch] text-ink-muted">{t("builderHint", { name: current.name })}</p>}
          <WeekGrid bell={data} entries={data.entries} candidates={mine ? undefined : candidates} highlight={current?.id} />
        </>
      )}
    </AppShell>
  )
}
