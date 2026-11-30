import { api } from "@ischool/auth/server"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { EmptyState } from "@ischool/ui/empty-state"
import { BellRing } from "lucide-react"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { DateNav } from "../attendance/date-nav"
import { Switcher } from "../lib/switcher"
import { canEditStudents, currentSchool, currentUser, me, smsNav } from "../shell"
import { NoticeRow, noticeTone, type Notice } from "./notice-row"

export default async function Notices({ searchParams }: { searchParams: Promise<{ school?: string; date?: string }> }) {
  const params = await searchParams
  const [t, format, user, nav, m, { all, school }] = await Promise.all([getTranslations("notices"), getFormatter(), currentUser(), smsNav(), me(), currentSchool(params.school)])
  if (!canEditStudents(m.roles, school.id)) notFound()
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })
  const date = params.date ?? today
  const list = await api<Notice[]>(`/schools/${school.id}/notifications?date=${date}`)
  const count = (s: Notice["status"]) => list.filter((n) => n.status === s).length

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader
        title={t("title")}
        description={<bdi>{format.dateTime(new Date(`${date}T12:00:00Z`), { dateStyle: "full", numberingSystem: "latn" })}</bdi>}
        actions={<DateNav date={date} today={today} keep={{ school: school.id }} />}
      />
      <Switcher items={all.map((x) => ({ id: x.id, label: x.name }))} current={school.id} param="school" keep={{ date }} />
      <p className="mb-4 max-w-[65ch] text-ink-muted">{t("hint", { minutes: Number(process.env.NOTIFY_DELAY_MINUTES ?? 10) })}</p>
      {!list.length ? (
        <EmptyState icon={BellRing} title={t("emptyTitle")}>
          {t("emptyBody")}
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {(["sent", "pending", "failed", "cancelled"] as const).map((s) => count(s) > 0 && <Badge key={s} tone={noticeTone[s]}>{t(`count.${s}`, { n: count(s) })}</Badge>)}
          </div>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
            {list.map((n) => (
              <NoticeRow key={n.id} n={n} showStudent />
            ))}
          </ul>
        </>
      )}
    </AppShell>
  )
}
