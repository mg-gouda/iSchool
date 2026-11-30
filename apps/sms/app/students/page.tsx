import { api } from "@ischool/auth/server"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { Button, buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { EmptyState } from "@ischool/ui/empty-state"
import { controlClass } from "@ischool/ui/field"
import { FileUp, Search, UserPlus, Users } from "lucide-react"
import Link from "next/link"
import { getFormatter, getTranslations } from "next-intl/server"
import { canEditStudents, currentSchool, currentUser, me, names, smsNav } from "../shell"
import { statusTone } from "./fields"

type Row = { id: string; code: string; status: "active" | "withdrawn" | "graduated"; gradeLevelId: string | null; fullName: string; fullNameAr: string | null }
type Page = { items: Row[]; total: number; page: number; pageSize: number }
type Params = { school?: string; q?: string; grade?: string; status?: string; page?: string }

export default async function Students({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const [t, format, user, nav, m, { school }] = await Promise.all([getTranslations("students"), getFormatter(), currentUser(), smsNav(), me(), currentSchool(params.school)])
  const query = new URLSearchParams(Object.entries({ q: params.q, grade: params.grade, status: params.status, page: params.page }).filter(([, v]) => v) as [string, string][])
  const [list, structure] = await Promise.all([
    api<Page>(`/schools/${school.id}/students?${query}`),
    api<{ gradeLevels: { id: string; name: string }[] }>(`/schools/${school.id}/structure`),
  ])
  const grades = new Map(structure.gradeLevels.map((g) => [g.id, g.name]))
  const canEdit = canEditStudents(m.roles, school.id)
  const filtered = !!(params.q || params.grade || params.status)
  const admit = canEdit && (
    <span className="flex flex-wrap gap-2">
      <Link href={`/students/import?school=${school.id}`} className={buttonClass({ variant: "secondary" })}>
        <FileUp className="size-4" aria-hidden />
        {t("importCsv")}
      </Link>
      <Link href={`/students/new?school=${school.id}`} className={buttonClass()}>
        <UserPlus className="size-4" aria-hidden />
        {t("admit")}
      </Link>
    </span>
  )
  const pageHref = (p: number) => `?${new URLSearchParams({ ...Object.fromEntries(query), school: school.id, page: String(p) })}`
  const from = (list.page - 1) * list.pageSize + 1

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("title")} description={school.name} actions={admit} />

      {!filtered && list.total === 0 ? (
        <EmptyState icon={Users} title={t("emptyTitle")} action={admit}>
          {t("emptyBody")}
        </EmptyState>
      ) : (
        <>
          <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
            <input type="hidden" name="school" value={school.id} />
            <label className="relative min-w-60 flex-1">
              <span className="sr-only">{t("search")}</span>
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
              <input name="q" defaultValue={params.q} placeholder={t("searchPh")} className={cn(controlClass, "w-full ps-9")} />
            </label>
            <label>
              <span className="sr-only">{t("grade")}</span>
              <select name="grade" defaultValue={params.grade ?? ""} className={controlClass}>
                <option value="">{t("allGrades")}</option>
                {structure.gradeLevels.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">{t("status")}</span>
              <select name="status" defaultValue={params.status ?? ""} className={controlClass}>
                <option value="">{t("allStatuses")}</option>
                {(["active", "withdrawn", "graduated"] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(`statuses.${s}`)}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="secondary">{t("filter")}</Button>
            {filtered && (
              <Link href={`?school=${school.id}`} className={buttonClass({ variant: "ghost" })}>
                {t("clear")}
              </Link>
            )}
          </form>

          {list.items.length ? (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full">
                <thead>
                  <tr className="text-start text-xs text-ink-muted">
                    <th className="border-b border-line px-4 py-2.5 text-start font-medium">{t("code")}</th>
                    <th className="border-b border-line px-4 py-2.5 text-start font-medium">{t("name")}</th>
                    <th className="border-b border-line px-4 py-2.5 text-start font-medium">{t("grade")}</th>
                    <th className="border-b border-line px-4 py-2.5 text-start font-medium">{t("status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {await Promise.all(
                    list.items.map(async (s) => {
                      const n = await names(s.fullName, s.fullNameAr)
                      return (
                        <tr key={s.id} className="group hover:bg-sunken/60">
                          <td className="border-b border-line px-4 py-2.5 tabular-nums text-ink-muted group-last:border-b-0" dir="ltr">
                            {s.code}
                          </td>
                          <td className="border-b border-line px-4 py-2.5 group-last:border-b-0">
                            <Link href={`/students/${s.id}`} className="font-medium hover:underline focus-visible:underline focus-visible:outline-none">
                              <bdi>{n.primary}</bdi>
                            </Link>
                            {n.secondary && (
                              <span className="ms-2 text-ink-muted">
                                <bdi>{n.secondary}</bdi>
                              </span>
                            )}
                          </td>
                          <td className="border-b border-line px-4 py-2.5 group-last:border-b-0">
                            {s.gradeLevelId ? <bdi>{grades.get(s.gradeLevelId)}</bdi> : <span className="text-ink-muted">—</span>}
                          </td>
                          <td className="border-b border-line px-4 py-2.5 group-last:border-b-0">
                            <Badge tone={statusTone[s.status]}>{t(`statuses.${s.status}`)}</Badge>
                          </td>
                        </tr>
                      )
                    }),
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-8 text-center text-ink-muted">{t("noMatch")}</p>
          )}

          {list.total > list.pageSize && (
            <nav className="mt-4 flex items-center justify-between gap-4 text-[13px] text-ink-muted" aria-label={t("pagination")}>
              <span>
                {t("showing", {
                  from: format.number(from, "plain"),
                  to: format.number(from + list.items.length - 1, "plain"),
                  total: format.number(list.total, "plain"),
                })}
              </span>
              <span className="flex gap-2">
                {list.page > 1 && (
                  <Link href={pageHref(list.page - 1)} className={buttonClass({ variant: "secondary", size: "sm" })}>
                    {t("prev")}
                  </Link>
                )}
                {from + list.items.length - 1 < list.total && (
                  <Link href={pageHref(list.page + 1)} className={buttonClass({ variant: "secondary", size: "sm" })}>
                    {t("next")}
                  </Link>
                )}
              </span>
            </nav>
          )}
        </>
      )}
    </AppShell>
  )
}
