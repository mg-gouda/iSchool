import { api } from "@ischool/auth/server"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { EmptyState } from "@ischool/ui/empty-state"
import { BookOpen, ChevronRight } from "lucide-react"
import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { currentUser, lmsNav, me, officeSchools } from "./shell"

export type CourseSummary = {
  id: string; title: string; titleAr: string | null; published: boolean; section: string; grade: string; ordinal: number; year: string
  subjectCode: string | null; subjectName: string | null; subjectNameAr: string | null
  role: "teacher" | "student" | "guardian" | "office"; teachers: { name: string; nameAr: string | null }[]; students: number
  children: { name: string; nameAr: string | null }[]
}

// My courses (teach / take). Office users can switch to every course of their school.
export default async function Courses({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const params = await searchParams
  const [t, locale, user, nav, m] = await Promise.all([getTranslations("courses"), getLocale(), currentUser(), lmsNav(), me()])
  const ar = locale === "ar"
  const office = officeSchools(m.roles)
  const schoolId = office === "all" ? (m.roles.find((r) => r.schoolId)?.schoolId ?? (await api<{ id: string }[]>("/schools"))[0]?.id) : office[0]
  const all = params.view === "all" && !!schoolId
  const courses = await api<CourseSummary[]>(`/lms/courses${all ? `?school=${schoolId}` : ""}`)
  const title = (c: CourseSummary) => (ar && c.titleAr) || c.title
  const subject = (c: CourseSummary) => (c.subjectName ? (ar && c.subjectNameAr) || c.subjectName : null)

  return (
    <AppShell app="lms" user={user} nav={nav}>
      <PageHeader title={all ? t("allTitle") : t("title")} description={user.tenant} />
      {schoolId && (
        <nav className="mb-4 flex gap-2">
          {[{ id: "mine", label: t("mine") }, { id: "all", label: t("all") }].map((v) => {
            const active = (v.id === "all") === all
            return (
              <Link key={v.id} href={v.id === "all" ? "?view=all" : "/"} aria-current={active ? "true" : undefined} className={active ? "rounded-full border border-ink bg-ink px-3 py-1 text-[13px] text-bg" : "rounded-full border border-line-strong px-3 py-1 text-[13px] text-ink-muted hover:text-ink"}>
                {v.label}
              </Link>
            )
          })}
        </nav>
      )}
      {!courses.length ? (
        <EmptyState icon={BookOpen} title={t("emptyTitle")}>
          {all ? t("emptyAll") : t("emptyBody")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          {courses.map((c) => (
            <li key={c.id}>
              <Link href={`/courses/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-sunken/60">
                <span className="min-w-48 flex-1">
                  <bdi className="font-medium">{title(c)}</bdi>
                  <span className="block text-[13px] text-ink-muted">
                    <bdi>{[subject(c), c.grade, c.year].filter(Boolean).join(" · ")}</bdi>
                    {c.teachers.length > 0 && (
                      <>
                        {" · "}
                        <bdi>{c.teachers.map((x) => (ar && x.nameAr) || x.name).join(", ")}</bdi>
                      </>
                    )}
                  </span>
                </span>
                {c.role === "guardian" && <Badge>{t("forChild", { name: c.children.map((k) => (ar && k.nameAr) || k.name).join(ar ? "، " : ", ") })}</Badge>}
                {(c.role === "teacher" || c.role === "office") && <span className="text-[13px] text-ink-muted tabular-nums">{t("students", { n: c.students })}</span>}
                {(c.role === "teacher" || c.role === "office") && !c.published && <Badge tone="warning">{t("draft")}</Badge>}
                {c.role === "teacher" && <Badge>{t("youTeach")}</Badge>}
                <ChevronRight className="size-4 text-ink-muted rtl:-scale-x-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  )
}
