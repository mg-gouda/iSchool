import { api } from "@ischool/auth/server"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { EmptyState } from "@ischool/ui/empty-state"
import { ChevronRight, ClipboardCheck } from "lucide-react"
import Link from "next/link"
import { getFormatter, getTranslations } from "next-intl/server"
import { Switcher } from "../lib/switcher"
import { currentSchool, currentUser, smsNav } from "../shell"
import { DateNav } from "./date-nav"

type Overview = {
  date: string
  year: { name: string } | null
  canRecordAll: boolean
  classes: { id: string; name: string; grade: string; students: number; taken: boolean; absent: number; late: number; mine: boolean }[]
  myLessons: { sectionId: string; section: string; periodId: string; period: string; startsAt: string; endsAt: string; room: string | null; taken: boolean }[]
}

export default async function Attendance({ searchParams }: { searchParams: Promise<{ school?: string; date?: string }> }) {
  const params = await searchParams
  const [t, format, user, nav, { all, school }] = await Promise.all([getTranslations("attendance"), getFormatter(), currentUser(), smsNav(), currentSchool(params.school)])
  const o = await api<Overview>(`/schools/${school.id}/attendance${params.date ? `?date=${params.date}` : ""}`)
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
  // A teacher's own classes first; everything else in grade order.
  const classes = [...o.classes].sort((a, b) => Number(b.mine) - Number(a.mine))
  const taken = o.classes.filter((c) => c.taken).length

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader
        title={t("title")}
        description={<bdi>{format.dateTime(new Date(`${o.date}T12:00:00Z`), { dateStyle: "full", numberingSystem: "latn" })}</bdi>}
        actions={<DateNav date={o.date} today={today} keep={{ school: school.id }} />}
      />
      <Switcher items={all.map((x) => ({ id: x.id, label: x.name }))} current={school.id} param="school" keep={{ date: o.date }} />

      {o.myLessons.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-base font-semibold">{t("myLessons")}</h2>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
            {o.myLessons.map((l) => (
              <li key={l.sectionId + l.periodId}>
                <Link href={`/attendance/${l.sectionId}?date=${o.date}&period=${l.periodId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-sunken/60">
                  <span className="w-28 shrink-0">
                    <bdi className="font-medium">{l.period}</bdi>
                    <span className="block text-xs text-ink-muted tabular-nums" dir="ltr">
                      {l.startsAt}–{l.endsAt}
                    </span>
                  </span>
                  <span className="min-w-32 flex-1">
                    <bdi className="font-medium">{l.section}</bdi>
                    {l.room && (
                      <span className="ms-2 text-ink-muted">
                        · <bdi>{l.room}</bdi>
                      </span>
                    )}
                  </span>
                  {l.taken ? <Badge tone="success">{t("taken")}</Badge> : <Badge tone="warning">{t("notTaken")}</Badge>}
                  <ChevronRight className="size-4 text-ink-muted rtl:-scale-x-100" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!o.classes.length ? (
        <EmptyState icon={ClipboardCheck} title={t("emptyTitle")}>
          {o.year ? t("emptyBody") : t("noYear")}
        </EmptyState>
      ) : (
        <>
          <h2 className="mb-1 text-base font-semibold">{t("homerooms")}</h2>
          <p className="mb-3 text-ink-muted">{t("progress", { taken, total: o.classes.length })}</p>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
            {classes.map((c) => (
              <li key={c.id}>
                <Link href={`/attendance/${c.id}?date=${o.date}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-sunken/60">
                  <span className="min-w-40 flex-1">
                    <bdi className="font-medium">{c.name}</bdi>
                    <span className="ms-2 text-ink-muted">
                      · <bdi>{c.grade}</bdi>
                    </span>
                    {c.mine && (
                      <span className="ms-2">
                        <Badge>{t("yourClass")}</Badge>
                      </span>
                    )}
                  </span>
                  <span className="text-[13px] text-ink-muted tabular-nums">{t("students", { n: c.students })}</span>
                  {c.taken ? (
                    <span className="flex items-center gap-1.5">
                      <Badge tone="success">{t("taken")}</Badge>
                      {c.absent > 0 && <Badge tone="danger">{t("absentN", { n: c.absent })}</Badge>}
                      {c.late > 0 && <Badge tone="warning">{t("lateN", { n: c.late })}</Badge>}
                    </span>
                  ) : (
                    <Badge tone="warning">{t("notTaken")}</Badge>
                  )}
                  <ChevronRight className="size-4 text-ink-muted rtl:-scale-x-100" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </AppShell>
  )
}
