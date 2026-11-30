import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { EmptyState } from "@ischool/ui/empty-state"
import { controlClass, Field } from "@ischool/ui/field"
import { Select } from "@ischool/ui/select"
import { Plus, School } from "lucide-react"
import Link from "next/link"
import { getFormatter, getLocale, getTranslations } from "next-intl/server"
import type { ReactNode } from "react"
import { Switcher } from "../lib/switcher"
import { canManageSchool, currentUser, me, smsNav } from "../shell"
import { createGrade, createSection, createSubject, createYear } from "./actions"
import { saveBell } from "../timetable/actions"
import type { Bell } from "../timetable/week-grid"

type SchoolRow = { id: string; name: string; nameAr: string | null; curriculum: "national" | "igcse" | "american" }
type Term = { id: string; name: string; startsOn: string; endsOn: string }
type Year = Term & { terms: Term[] }
type Structure = {
  years: Year[]
  gradeLevels: { id: string; name: string; ordinal: number }[]
  subjects: { id: string; code: string; name: string; nameAr: string | null }[]
  sections: { id: string; name: string; academicYearId: string; gradeLevelId: string; subjectId: string | null }[]
}

function Block({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-8 first-of-type:border-t-0 first-of-type:pt-0">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 mb-4 max-w-[65ch] text-ink-muted">{hint}</p>
      {children}
    </section>
  )
}

// Inline disclosure instead of a modal: the form opens in place, under the list it adds to.
function AddPanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="mt-4">
      <summary className={cn(buttonClass({ variant: "secondary", size: "sm" }), "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <Plus className="size-4" aria-hidden />
        {label}
      </summary>
      <div className="mt-3 max-w-2xl rounded-xl border border-line bg-surface p-4">{children}</div>
    </details>
  )
}

const Muted = ({ children }: { children: ReactNode }) => <p className="text-ink-muted">{children}</p>
const th = "border-b border-line px-4 py-2.5 text-start text-xs font-medium text-ink-muted"
const td = "border-b border-line px-4 py-3 align-top group-last:border-b-0"

export default async function Setup({ searchParams }: { searchParams: Promise<{ school?: string; year?: string }> }) {
  const [params, t, format, locale, user, nav, m, schools] = await Promise.all([
    searchParams, getTranslations("setup"), getFormatter(), getLocale(), currentUser(), smsNav(), me(), api<SchoolRow[]>("/schools"),
  ])
  const ar = locale === "ar"
  const schoolName = (s: SchoolRow) => (ar && s.nameAr) || s.name

  if (!schools.length)
    return (
      <AppShell app="sms" user={user} nav={nav}>
        <PageHeader title={t("title")} />
        <EmptyState icon={School} title={t("noSchools")}>
          {t("noSchoolsBody")}
        </EmptyState>
      </AppShell>
    )

  const school = schools.find((s) => s.id === params.school) ?? schools[0]
  const [s, bell, tt] = await Promise.all([api<Structure>(`/schools/${school.id}/structure`), api<Bell>(`/schools/${school.id}/bell`), getTranslations("timetable")])
  const manage = canManageSchool(m.roles, school.id)
  // 2026-11-29 is a Sunday → localized weekday names for the day checkboxes.
  const weekday = (d: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 29 + d, 12)))
  const today = new Date().toISOString().slice(0, 10)
  const year = s.years.find((y) => y.id === params.year) ?? s.years.find((y) => y.startsOn <= today && today <= y.endsOn) ?? s.years.at(-1)
  // <bdi>: user data and date ranges keep their own direction inside RTL text (otherwise "Term 1 · 1/9" scrambles).
  const range = (a: string, b: string) => <bdi>{format.dateTimeRange(new Date(a), new Date(b), "date")}</bdi>
  const subjectName = (x: Structure["subjects"][number]) => (ar && x.nameAr) || x.name
  const subjectsById = new Map(s.subjects.map((x) => [x.id, x]))
  const yearSections = s.sections.filter((x) => x.academicYearId === year?.id)

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("title")} description={`${schoolName(school)} · ${t(`curriculum.${school.curriculum}`)}`} />
      <Switcher items={schools.map((x) => ({ id: x.id, label: schoolName(x) }))} current={school.id} param="school" keep={{}} />

      <Block title={t("years.title")} hint={t("years.hint")}>
        {s.years.length ? (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>{t("years.name")}</th>
                  <th className={th}>{t("years.dates")}</th>
                  <th className={th}>{t("years.terms")}</th>
                </tr>
              </thead>
              <tbody>
                {s.years.map((y) => (
                  <tr key={y.id} className="group">
                    <td className={cn(td, "font-medium")}>
                      <bdi>{y.name}</bdi>
                    </td>
                    <td className={cn(td, "whitespace-nowrap")}>{range(y.startsOn, y.endsOn)}</td>
                    <td className={td}>
                      {y.terms.length ? (
                        <ul className="flex flex-col gap-0.5">
                          {y.terms.map((tm) => (
                            <li key={tm.id}>
                              <bdi>{tm.name}</bdi> <span className="text-ink-muted">· {range(tm.startsOn, tm.endsOn)}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Muted>{t("years.empty")}</Muted>
        )}
        {manage && (
          <AddPanel label={t("years.add")}>
            <ActionForm action={createYear.bind(null, school.id)} className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("years.name")} name="name" id="year-name" placeholder={t("years.namePh")} required />
                <Field label={t("years.starts")} name="startsOn" id="year-start" type="date" required />
                <Field label={t("years.ends")} name="endsOn" id="year-end" type="date" required />
              </div>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-2 text-[13px] font-medium text-ink-muted">{t("years.termsOptional")}</legend>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="grid gap-3 sm:grid-cols-3">
                    <Field label={t("years.termName", { n: i + 1 })} name={`term${i}Name`} placeholder={t("years.termPh", { n: i + 1 })} />
                    <Field label={t("years.starts")} name={`term${i}Start`} id={`term${i}Start`} type="date" />
                    <Field label={t("years.ends")} name={`term${i}End`} id={`term${i}End`} type="date" />
                  </div>
                ))}
              </fieldset>
              <SubmitButton className="w-fit">{t("years.submit")}</SubmitButton>
            </ActionForm>
          </AddPanel>
        )}
      </Block>

      <Block title={tt("bellTitle")} hint={tt("bellHint")}>
        {manage ? (
          <ActionForm action={saveBell.bind(null, school.id)} className="flex max-w-2xl flex-col gap-4">
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">{tt("days")}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <label key={d} className="inline-flex items-center gap-2">
                    <input type="checkbox" name="day" value={d} defaultChecked={bell.days.includes(d)} className="size-4 accent-primary" />
                    {weekday(d)}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">{tt("periods")}</legend>
              <div className="grid grid-cols-[1fr_7rem_7rem_auto] items-center gap-2 text-xs text-ink-muted">
                <span>{tt("periodName")}</span>
                <span>{tt("starts")}</span>
                <span>{tt("ends")}</span>
                <span className="sr-only">{tt("removePeriod")}</span>
              </div>
              {/* existing periods + two blank rows for new ones */}
              {[...bell.periods, null, null].map((p, i) => (
                <div key={p?.id ?? `new${i}`} className="grid grid-cols-[1fr_7rem_7rem_auto] items-center gap-2">
                  {p && <input type="hidden" name={`p${i}Id`} value={p.id} />}
                  <input name={`p${i}Name`} defaultValue={p?.name} placeholder={p ? undefined : tt("newPeriod")} aria-label={tt("periodName")} className={controlClass} />
                  <input name={`p${i}Start`} type="time" defaultValue={p?.startsAt} aria-label={tt("starts")} className={controlClass} dir="ltr" />
                  <input name={`p${i}End`} type="time" defaultValue={p?.endsAt} aria-label={tt("ends")} className={controlClass} dir="ltr" />
                  {p ? (
                    <label className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted">
                      <input type="checkbox" name={`p${i}Remove`} className="size-4 accent-danger" />
                      {tt("removePeriod")}
                    </label>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </fieldset>
            <SubmitButton className="w-fit">{tt("saveBell")}</SubmitButton>
          </ActionForm>
        ) : (
          <ul className="flex flex-col gap-1">
            {bell.periods.map((p) => (
              <li key={p.id}>
                <bdi className="font-medium">{p.name}</bdi> <span className="text-ink-muted tabular-nums">{p.startsAt}–{p.endsAt}</span>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block title={t("grades.title")} hint={t("grades.hint")}>
        {s.gradeLevels.length ? (
          <ol className="flex flex-wrap gap-2">
            {s.gradeLevels.map((g) => (
              <li key={g.id} className="rounded-lg border border-line bg-surface px-3 py-1.5 font-medium">
                <bdi>{g.name}</bdi>
              </li>
            ))}
          </ol>
        ) : (
          <Muted>{t("grades.empty")}</Muted>
        )}
        {manage && (
          <AddPanel label={t("grades.add")}>
            <ActionForm action={createGrade.bind(null, school.id)} className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("grades.name")} name="name" id="grade-name" placeholder={t("grades.namePh")} required />
                <Field label={t("grades.order")} name="ordinal" id="grade-order" type="number" min={-2} max={20} required hint={t("grades.orderHint")} />
              </div>
              <SubmitButton className="w-fit">{t("grades.submit")}</SubmitButton>
            </ActionForm>
          </AddPanel>
        )}
      </Block>

      <Block title={t("subjects.title")} hint={t("subjects.hint")}>
        {s.subjects.length ? (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>{t("subjects.code")}</th>
                  <th className={th}>{t("subjects.name")}</th>
                  <th className={th}>{t("subjects.nameAr")}</th>
                </tr>
              </thead>
              <tbody>
                {s.subjects.map((x) => (
                  <tr key={x.id} className="group">
                    <td className={cn(td, "font-medium tabular-nums")} dir="ltr">
                      {x.code}
                    </td>
                    <td className={td}>{x.name}</td>
                    <td className={td} lang="ar" dir="rtl">
                      {x.nameAr ?? <span className="text-ink-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Muted>{t("subjects.empty")}</Muted>
        )}
        {manage && (
          <AddPanel label={t("subjects.add")}>
            <ActionForm action={createSubject.bind(null, school.id)} className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("subjects.code")} name="code" id="subject-code" placeholder={t("subjects.codePh")} required maxLength={20} dir="ltr" />
                <Field label={t("subjects.name")} name="name" id="subject-name" required dir="ltr" />
                <Field label={t("subjects.nameAr")} name="nameAr" id="subject-name-ar" dir="rtl" lang="ar" />
              </div>
              <SubmitButton className="w-fit">{t("subjects.submit")}</SubmitButton>
            </ActionForm>
          </AddPanel>
        )}
      </Block>

      <Block title={t("classes.title")} hint={t("classes.hint")}>
        {!year ? (
          <Muted>{t("classes.needYear")}</Muted>
        ) : (
          <>
            <Switcher items={s.years.map((y) => ({ id: y.id, label: y.name }))} current={year.id} param="year" keep={{ school: school.id }} />
            {yearSections.length ? (
              <div className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
                {s.gradeLevels
                  .filter((g) => yearSections.some((x) => x.gradeLevelId === g.id))
                  .map((g) => (
                    <div key={g.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-6">
                      <p className="w-32 shrink-0 font-medium">
                        <bdi>{g.name}</bdi>
                      </p>
                      <ul className="flex flex-wrap gap-2">
                        {yearSections
                          .filter((x) => x.gradeLevelId === g.id)
                          .map((x) => {
                            const subj = x.subjectId ? subjectsById.get(x.subjectId) : null
                            return (
                              <li key={x.id}>
                                <Link href={`/classes/${x.id}`} className="block rounded-lg border border-line px-2.5 py-1 text-[13px] transition-colors duration-150 hover:border-line-strong hover:bg-sunken">
                                  <bdi className="font-medium">{x.name}</bdi>{" "}
                                  <span className="text-ink-muted">· {subj ? <bdi>{subjectName(subj)}</bdi> : t("classes.homeroomShort")}</span>
                                </Link>
                              </li>
                            )
                          })}
                      </ul>
                    </div>
                  ))}
              </div>
            ) : (
              <Muted>{t("classes.empty", { year: year.name })}</Muted>
            )}
            {manage &&
              (s.gradeLevels.length ? (
                <AddPanel label={t("classes.add")}>
                  <ActionForm action={createSection.bind(null, school.id)} className="flex flex-col gap-4">
                    <input type="hidden" name="academicYearId" value={year.id} />
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select label={t("classes.grade")} name="gradeLevelId" id="class-grade" required>
                        {s.gradeLevels.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </Select>
                      <Select label={t("classes.subject")} name="subjectId" id="class-subject">
                        <option value="">{t("classes.homeroom")}</option>
                        {s.subjects.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.code} · {subjectName(x)}
                          </option>
                        ))}
                      </Select>
                      <Field label={t("classes.name")} name="name" id="class-name" placeholder={t("classes.namePh")} required />
                    </div>
                    <p className="text-xs text-ink-muted">{t("classes.yearNote", { year: year.name })}</p>
                    <SubmitButton className="w-fit">{t("classes.submit")}</SubmitButton>
                  </ActionForm>
                </AddPanel>
              ) : (
                <Muted>{t("classes.needGrade")}</Muted>
              ))}
          </>
        )}
      </Block>
    </AppShell>
  )
}
