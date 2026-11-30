import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { cn } from "@ischool/ui/cn"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { getFormatter, getLocale, getTranslations } from "next-intl/server"
import { currentUser, names, smsNav } from "../../shell"
import { DateNav } from "../date-nav"
import { saveAttendance } from "./actions"
import { MarkAll } from "./mark-all"

type Status = "present" | "absent" | "late" | "excused"
type Day = {
  section: { id: string; name: string }
  grade: { name: string }
  subject: { name: string; nameAr: string | null } | null
  schoolId: string
  date: string
  today: string
  periodId: string | null
  isHomeroom: boolean
  lessons: { periodId: string; name: string; startsAt: string; endsAt: string; room: string | null }[]
  canRecord: boolean
  taken: boolean
  counts: Record<Status, number>
  students: { studentId: string; code: string; fullName: string; fullNameAr: string | null; status: Status | null; note: string | null }[]
}

const STATUSES: Status[] = ["present", "absent", "late", "excused"]
// Checked style per status: color + text, never color alone.
const checked: Record<Status, string> = {
  present: "peer-checked:bg-success-soft peer-checked:text-success peer-checked:border-success/40",
  absent: "peer-checked:bg-danger-soft peer-checked:text-danger peer-checked:border-danger/40",
  late: "peer-checked:bg-warning-soft peer-checked:text-warning peer-checked:border-warning/40",
  excused: "peer-checked:bg-sunken peer-checked:text-ink peer-checked:border-line-strong",
}

export default async function TakeAttendance({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string; period?: string }> }) {
  const [{ id }, { date }] = await Promise.all([params, searchParams])

  const [t, format, locale, user, nav] = await Promise.all([getTranslations("attendance"), getFormatter(), getLocale(), currentUser(), smsNav()])
  const { period } = await searchParams
  const d = await api<Day>(`/sections/${id}/attendance?${new URLSearchParams({ ...(date && { date }), ...(period && { period }) })}`)
  const lesson = d.lessons.find((l) => l.periodId === d.periodId)
  // Tabs: the daily register (homerooms) + each timetabled lesson that day.
  const tabs = [...(d.isHomeroom ? [{ id: "", label: t("wholeDay") }] : []), ...d.lessons.map((l) => ({ id: l.periodId, label: `${l.name} · ${l.startsAt}` }))]
  const noLessons = !d.isHomeroom && !d.lessons.length
  const editable = d.canRecord && d.date <= d.today
  const rows = await Promise.all(d.students.map(async (s) => ({ ...s, n: await names(s.fullName, s.fullNameAr) })))
  const subject = d.subject ? (locale === "ar" && d.subject.nameAr) || d.subject.name : null

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <Link href={`/attendance?school=${d.schoolId}&date=${d.date}`} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t("title")}
      </Link>
      <PageHeader
        title={d.section.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <bdi>{[d.grade.name, subject].filter(Boolean).join(" · ")}</bdi>·<bdi>{format.dateTime(new Date(`${d.date}T12:00:00Z`), { dateStyle: "full", numberingSystem: "latn" })}</bdi>
            {d.taken ? <Badge tone="success">{t("taken")}</Badge> : <Badge tone="warning">{t("notTaken")}</Badge>}
          </span>
        }
        actions={<DateNav date={d.date} today={d.today} />}
      />

      {tabs.length > 1 && (
        <nav className="mb-4 flex flex-wrap gap-2" aria-label={t("pickLesson")}>
          {tabs.map((x) => {
            const active = (x.id || null) === d.periodId
            return (
              <Link
                key={x.id || "day"}
                href={`?${new URLSearchParams({ date: d.date, ...(x.id && { period: x.id }) })}`}
                aria-current={active ? "true" : undefined}
                className={active ? "rounded-full border border-ink bg-ink px-3 py-1 text-[13px] text-bg" : "rounded-full border border-line-strong px-3 py-1 text-[13px] text-ink-muted hover:text-ink"}
              >
                <bdi>{x.label}</bdi>
              </Link>
            )
          })}
        </nav>
      )}
      {lesson && (
        <p className="mb-3 text-ink-muted">
          {t("lesson", { period: lesson.name, from: lesson.startsAt, to: lesson.endsAt })}
          {lesson.room && <> · <bdi>{lesson.room}</bdi></>}
        </p>
      )}

      {noLessons ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-ink-muted">{t("noLessons")}</p>
      ) : !rows.length ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-ink-muted">{t("noStudents")}</p>
      ) : (
        <ActionForm action={saveAttendance.bind(null, id, d.date, d.periodId)} className="flex flex-col gap-4">
          {!editable && <p className="text-ink-muted">{d.canRecord ? t("futureReadOnly") : t("readOnly")}</p>}
          {editable && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-ink-muted">{t("hint")}</p>
              <MarkAll label={t("markAll")} />
            </div>
          )}
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
            {rows.map((s) => {
              const current = s.status ?? "present" // untaken days start everyone as present
              return (
                <li key={s.studentId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <span className="min-w-0 flex-1">
                    <Link href={`/students/${s.studentId}`} className="font-medium hover:underline">
                      <bdi>{s.n.primary}</bdi>
                    </Link>
                    {/* margin on an outer span: a dir="ltr" span would put its "start" margin on the wrong side in RTL */}
                    <span className="ms-2 text-[13px] text-ink-muted tabular-nums">
                      <bdi dir="ltr">{s.code}</bdi>
                    </span>
                    {s.note && <span className="block text-[13px] text-ink-muted">{s.note}</span>}
                  </span>
                  <fieldset disabled={!editable} className="flex gap-1.5">
                    <legend className="sr-only">{t("statusFor", { name: s.n.primary })}</legend>
                    {STATUSES.map((st) => (
                      <label key={st} className="relative">
                        <input type="radio" name={`s:${s.studentId}`} value={st} defaultChecked={current === st} className="peer sr-only" />
                        <span
                          className={cn(
                            "flex h-9 min-w-16 cursor-pointer select-none items-center justify-center rounded-lg border border-line px-2.5 text-[13px] font-medium text-ink-muted transition-colors duration-150",
                            "hover:bg-sunken peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-disabled:cursor-default peer-disabled:opacity-70",
                            checked[st],
                          )}
                        >
                          {t(`status.${st}`)}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  {editable && <input type="hidden" name={`n:${s.studentId}`} value={s.note ?? ""} />}
                </li>
              )
            })}
          </ul>
          {editable && (
            <div className="flex flex-col gap-1.5">
              <SubmitButton className="w-fit">{d.taken ? t("update") : t("save")}</SubmitButton>
              <p className="text-[13px] text-ink-muted">{d.periodId ? t("lessonHint") : t("noticeHint", { minutes: Number(process.env.NOTIFY_DELAY_MINUTES ?? 10) })}</p>
            </div>
          )}
        </ActionForm>
      )}
    </AppShell>
  )
}
