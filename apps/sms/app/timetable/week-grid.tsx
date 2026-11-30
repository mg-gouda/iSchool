import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { cn } from "@ischool/ui/cn"
import { controlClass } from "@ischool/ui/field"
import { Plus, X } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import { placeClass, removeEntry } from "./actions"

export type Bell = { days: number[]; periods: { id: string; name: string; startsAt: string; endsAt: string }[] }
export type Entry = {
  id: string; sectionId: string; section: string; weekday: number; periodId: string; room: string | null
  subjectCode: string | null; subjectName: string | null; subjectNameAr: string | null; teachers: { name: string; nameAr: string | null }[]
}
type Candidate = { id: string; label: string }

// 2026-11-29 is a Sunday: weekday i → that date + i days, formatted in the UI language.
const dayName = (locale: string, d: number) =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 29 + d, 12)))

// Week grid: days across, periods down. With `candidates`, empty cells can place a class and entries can be removed.
export async function WeekGrid({ bell, entries, candidates, highlight }: { bell: Bell; entries: Entry[]; candidates?: Candidate[]; highlight?: string }) {
  const [t, locale] = await Promise.all([getTranslations("timetable"), getLocale()])
  const ar = locale === "ar"
  const label = (e: Entry) => (e.subjectName ? (ar && e.subjectNameAr) || e.subjectName : e.section)
  if (!bell.periods.length) return <p className="text-ink-muted">{t("noPeriods")}</p>
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[44rem] table-fixed border-collapse text-[13px]">
        <thead>
          <tr>
            <th className="w-28 border-b border-line px-3 py-2 text-start text-xs font-medium text-ink-muted">{t("period")}</th>
            {bell.days.map((d) => (
              <th key={d} className="border-b border-s border-line px-3 py-2 text-start text-xs font-medium text-ink-muted">
                {dayName(locale, d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bell.periods.map((p) => (
            <tr key={p.id} className="group">
              <th scope="row" className="border-b border-line px-3 py-2 text-start align-top font-medium group-last:border-b-0">
                <bdi>{p.name}</bdi>
                <span className="block text-xs font-normal text-ink-muted tabular-nums" dir="ltr">
                  {p.startsAt}–{p.endsAt}
                </span>
              </th>
              {bell.days.map((d) => {
                const here = entries.filter((e) => e.weekday === d && e.periodId === p.id)
                return (
                  <td key={d} className="border-b border-s border-line p-1.5 align-top group-last:border-b-0">
                    <div className="flex flex-col gap-1">
                      {here.map((e) => (
                        <div key={e.id} className={cn("flex items-start gap-1 rounded-md px-2 py-1.5", e.sectionId === highlight ? "bg-sunken" : "bg-primary-soft")}>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">
                              <bdi>{label(e)}</bdi>
                            </p>
                            {(e.teachers[0] || e.room) && (
                              <p className="truncate text-xs text-ink-muted">
                                {[e.teachers.map((x) => (ar && x.nameAr) || x.name).join(", "), e.room].filter(Boolean).map((part, i) => (
                                  <span key={i}>
                                    {i > 0 && " · "}
                                    <bdi>{part}</bdi>
                                  </span>
                                ))}
                              </p>
                            )}
                          </div>
                          {candidates && (
                            <form action={removeEntry.bind(null, e.id)}>
                              <button className="rounded p-0.5 text-ink-muted hover:bg-line hover:text-ink" aria-label={t("remove", { name: label(e) })}>
                                <X className="size-3.5" aria-hidden />
                              </button>
                            </form>
                          )}
                        </div>
                      ))}
                      {candidates && !here.length && (
                        <details className="group/add">
                          <summary className="flex h-8 cursor-pointer list-none items-center justify-center rounded-md border border-dashed border-line-strong text-ink-muted hover:bg-sunken hover:text-ink [&::-webkit-details-marker]:hidden" aria-label={t("addTo", { day: dayName(locale, d), period: p.name })}>
                            <Plus className="size-3.5" aria-hidden />
                          </summary>
                          <ActionForm action={placeClass.bind(null, d, p.id)} className="mt-1.5 flex flex-col gap-1.5">
                            <select name="sectionId" aria-label={t("class")} className={cn(controlClass, "h-8 px-2 text-[13px]")} defaultValue="">
                              <option value="" disabled>
                                {t("class")}
                              </option>
                              {candidates.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <input name="room" placeholder={t("room")} aria-label={t("room")} className={cn(controlClass, "h-8 px-2 text-[13px]")} />
                            <SubmitButton size="sm">{t("place")}</SubmitButton>
                          </ActionForm>
                        </details>
                      )}
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
