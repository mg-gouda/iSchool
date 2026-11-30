import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { Select } from "@ischool/ui/select"
import { ArrowLeft, Mail, Phone, Plus, X } from "lucide-react"
import Link from "next/link"
import { getFormatter, getLocale, getTranslations } from "next-intl/server"
import type { ReactNode } from "react"
import { canEditStudents, currentUser, me, names, smsNav } from "../../shell"
import { addGuardian, editStudent, removeGuardian } from "../actions"
import { NoticeRow, type Notice } from "../../notices/notice-row"
import { WeekGrid, type Bell, type Entry } from "../../timetable/week-grid"
import { GuardianFields, StudentFields, statusTone } from "../fields"
import { createLogin } from "../login-actions"
import { Logins } from "../logins"

type Person = { fullName: string; fullNameAr: string | null; nationalId: string | null; birthDate: string | null; gender: "male" | "female" | null }
type Detail = {
  id: string; code: string; status: "active" | "withdrawn" | "graduated"; schoolId: string; gradeLevelId: string | null; admittedOn: string | null
  person: Person
  guardians: { personId: string; fullName: string; fullNameAr: string | null; relation: "father" | "mother" | "guardian"; phone: string | null; email: string | null }[]
  siblings: { id: string; code: string; fullName: string; fullNameAr: string | null }[]
  classes: { id: string; name: string; year: string; subjectCode: string | null; subjectName: string | null; subjectNameAr: string | null }[]
}

type Attendance = { counts: Record<"present" | "absent" | "late" | "excused", number>; records: { date: string; status: "absent" | "late" | "excused"; note: string | null; section: string; period: string | null }[] }

const Disclosure = ({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) => (
  <details className="mt-4">
    <summary className={cn(buttonClass({ variant: "secondary", size: "sm" }), "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
      {icon}
      {label}
    </summary>
    <div className="mt-3 rounded-xl border border-line bg-surface p-4">{children}</div>
  </details>
)

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [t, tc, ta, format, locale, user, nav, m, s, att] = await Promise.all([
    getTranslations("students"), getTranslations("classes"), getTranslations("attendance"), getFormatter(), getLocale(), currentUser(), smsNav(), me(),
    api<Detail>(`/students/${id}`), api<Attendance>(`/students/${id}/attendance`),
  ])
  type LoginRow = { personId: string; fullName: string; fullNameAr: string | null; kind: "student" | "guardian"; relation: string | null; email: string | null; login: "none" | "invited" | "active" | "disabled"; username: string | null }
  const [tl, loginRows] = canEditStudents(m.roles, s.schoolId) ? await Promise.all([getTranslations("logins"), api<LoginRow[]>(`/students/${id}/logins`)]) : [null, []]
  const loginPeople = await Promise.all(loginRows.map(async (p) => ({ ...p, name: (await names(p.fullName, p.fullNameAr)).primary })))
  const schoolName = (await api<{ id: string; name: string; nameAr: string | null }[]>("/schools")).find((x) => x.id === s.schoolId)
  const [tn, tt, notices, week] = await Promise.all([
    getTranslations("notices"), getTranslations("timetable"), api<Notice[]>(`/students/${id}/notifications`),
    api<Bell & { entries: Entry[] }>(`/schools/${s.schoolId}/timetable?student=${id}`),
  ])
  const { gradeLevels } = await api<{ gradeLevels: { id: string; name: string }[] }>(`/schools/${s.schoolId}/structure`)
  const canEdit = canEditStudents(m.roles, s.schoolId)
  const n = await names(s.person.fullName, s.person.fullNameAr)
  const grade = gradeLevels.find((g) => g.id === s.gradeLevelId)?.name
  const date = (d: string | null) => (d ? <bdi>{format.dateTime(new Date(d), "date")}</bdi> : <span className="text-ink-muted">—</span>)
  const dash = <span className="text-ink-muted">—</span>

  const facts: [string, ReactNode][] = [
    [t("fields.fullName"), <bdi key="en" dir="ltr">{s.person.fullName}</bdi>],
    [t("fields.fullNameAr"), s.person.fullNameAr ? <bdi key="ar" dir="rtl">{s.person.fullNameAr}</bdi> : dash],
    [t("fields.code"), <bdi key="c" className="tabular-nums">{s.code}</bdi>],
    [t("fields.grade"), grade ? <bdi key="g">{grade}</bdi> : dash],
    [t("fields.birthDate"), date(s.person.birthDate)],
    [t("fields.gender"), s.person.gender ? t(`fields.${s.person.gender}`) : dash],
    [t("fields.nationalId"), s.person.nationalId ? <bdi key="n" className="tabular-nums">{s.person.nationalId}</bdi> : dash],
    [t("fields.admittedOn"), date(s.admittedOn)],
  ]

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <Link href={`/students?school=${s.schoolId}`} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t("title")}
      </Link>
      <PageHeader
        title={n.primary}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {n.secondary && <bdi>{n.secondary}</bdi>}
            <Badge tone={statusTone[s.status]}>{t(`statuses.${s.status}`)}</Badge>
          </span>
        }
      />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <h2 className="mb-3 text-base font-semibold">{t("details")}</h2>
          <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-6 gap-y-2.5 rounded-xl border border-line bg-surface p-4">
            {facts.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {canEdit && (
            <Disclosure label={t("edit")}>
              <ActionForm action={editStudent.bind(null, s.id)} className="flex flex-col gap-4">
                <StudentFields grades={gradeLevels} defaults={{ ...s.person, gradeLevelId: s.gradeLevelId, code: s.code }} />
                <Select label={t("status")} name="status" id="s-status" defaultValue={s.status} className="sm:max-w-[calc(50%-0.375rem)]">
                  {(["active", "withdrawn", "graduated"] as const).map((x) => (
                    <option key={x} value={x}>
                      {t(`statuses.${x}`)}
                    </option>
                  ))}
                </Select>
                <SubmitButton className="w-fit">{t("save")}</SubmitButton>
              </ActionForm>
            </Disclosure>
          )}
        </section>

        <div className="flex flex-col gap-10">
          <section>
            <h2 className="mb-3 text-base font-semibold">{t("guardians")}</h2>
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
              {await Promise.all(
                s.guardians.map(async (g) => {
                  const gn = await names(g.fullName, g.fullNameAr)
                  return (
                    <li key={g.personId} className="flex items-start justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="font-medium">
                          <bdi>{gn.primary}</bdi> <span className="font-normal text-ink-muted">· {t(`guardian.${g.relation}`)}</span>
                        </p>
                        <div className="mt-1 flex flex-col gap-0.5 text-[13px]">
                          {g.phone && (
                            <a href={`tel:${g.phone}`} className="inline-flex w-fit items-center gap-1.5 text-ink-muted hover:text-ink" dir="ltr">
                              <Phone className="size-3.5" aria-hidden />
                              {g.phone}
                            </a>
                          )}
                          {g.email && (
                            <a href={`mailto:${g.email}`} className="inline-flex w-fit items-center gap-1.5 text-ink-muted hover:text-ink" dir="ltr">
                              <Mail className="size-3.5" aria-hidden />
                              {g.email}
                            </a>
                          )}
                        </div>
                      </div>
                      {canEdit && s.guardians.length > 1 && (
                        <form action={removeGuardian.bind(null, s.id, g.personId)}>
                          <button className={buttonClass({ variant: "ghost", size: "sm" })} aria-label={t("removeGuardian", { name: gn.primary })}>
                            <X className="size-4" aria-hidden />
                          </button>
                        </form>
                      )}
                    </li>
                  )
                }),
              )}
            </ul>
            {canEdit && (
              <Disclosure label={t("addGuardian")} icon={<Plus className="size-4" aria-hidden />}>
                <ActionForm action={addGuardian.bind(null, s.id)} className="flex flex-col gap-4">
                  <p className="text-[13px] text-ink-muted">{t("guardianHint")}</p>
                  <GuardianFields prefix="g0" required />
                  <SubmitButton className="w-fit">{t("addGuardianSubmit")}</SubmitButton>
                </ActionForm>
              </Disclosure>
            )}
          </section>

          <section>
            <h2 className="mb-1 text-base font-semibold">{ta("summaryTitle")}</h2>
            <p className="mb-3 text-ink-muted">{ta("summary", att.counts)}</p>
            {att.records.length ? (
              <ul className="flex flex-col gap-1 text-[13px]">
                {att.records.slice(0, 8).map((r) => (
                  <li key={r.date + r.section + (r.period ?? "")} className="flex items-center gap-2">
                    <Badge tone={r.status === "absent" ? "danger" : r.status === "late" ? "warning" : "neutral"}>{ta(`status.${r.status}`)}</Badge>
                    <bdi>{format.dateTime(new Date(`${r.date}T12:00:00Z`), "date")}</bdi>
                    {r.period && (
                      <span className="text-ink-muted">
                        · <bdi>{r.section}</bdi> · <bdi>{r.period}</bdi>
                      </span>
                    )}
                    {r.note && <span className="text-ink-muted">· {r.note}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-ink-muted">{ta("none")}</p>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-base font-semibold">{tn("studentTitle")}</h2>
            {notices.length ? (
              <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
                {notices.slice(0, 6).map((n) => (
                  <NoticeRow key={n.id} n={n} />
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-ink-muted">{tn("studentEmpty")}</p>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-base font-semibold">{t("classes")}</h2>
            {s.classes.length ? (
              <ul className="flex flex-col gap-1.5">
                {s.classes.map((c) => (
                  <li key={c.id}>
                    <Link href={`/classes/${c.id}`} className="font-medium hover:underline">
                      <bdi>{c.name}</bdi>
                    </Link>{" "}
                    <span className="text-ink-muted">
                      · <bdi>{c.subjectName ? (locale === "ar" && c.subjectNameAr) || c.subjectName : tc("homeroom")}</bdi> · <bdi>{c.year}</bdi>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-muted">{t("noClasses")}</p>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-base font-semibold">{t("siblings")}</h2>
            {s.siblings.length ? (
              <ul className="flex flex-col gap-1.5">
                {await Promise.all(
                  s.siblings.map(async (x) => (
                    <li key={x.id}>
                      <Link href={`/students/${x.id}`} className="font-medium hover:underline">
                        <bdi>{(await names(x.fullName, x.fullNameAr)).primary}</bdi>
                      </Link>{" "}
                      <span className="text-ink-muted tabular-nums" dir="ltr">
                        {x.code}
                      </span>
                    </li>
                  )),
                )}
              </ul>
            ) : (
              <p className="text-ink-muted">{t("noSiblings")}</p>
            )}
          </section>
        </div>
      </div>

      {tl && (
        <section className="mt-10 max-w-3xl">
          <h2 className="mb-1 text-base font-semibold">{tl("title")}</h2>
          <p className="mb-3 max-w-[65ch] text-ink-muted">{tl("hint")}</p>
          <Logins
            people={loginPeople}
            school={(locale === "ar" && schoolName?.nameAr) || schoolName?.name || ""}
            url={process.env.LMS_URL ?? "http://localhost:3201"}
            action={createLogin.bind(null, id, Object.fromEntries(loginPeople.map((p) => [p.personId, p.name])))}
          />
        </section>
      )}

      <section className="mt-10">
        <h2 className="mb-3 text-base font-semibold">{tt("studentTitle")}</h2>
        {week.entries.length ? <WeekGrid bell={week} entries={week.entries} /> : <p className="text-[13px] text-ink-muted">{tt("studentEmpty")}</p>}
      </section>
    </AppShell>
  )
}
