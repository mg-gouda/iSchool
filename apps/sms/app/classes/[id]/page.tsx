import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { buttonClass } from "@ischool/ui/button"
import { ArrowLeft, UserPlus, X } from "lucide-react"
import Link from "next/link"
import { getFormatter, getLocale, getTranslations } from "next-intl/server"
import { canEditStudents, currentUser, me, names, smsNav } from "../../shell"
import { classSlips } from "../../students/login-actions"
import { assignTeacher, enrollGrade, enrollSelected, removeFromClass, unassignTeacher } from "../actions"
import { ClassSlips } from "../class-slips"
import { Select } from "@ischool/ui/select"

type Student = { id: string; code: string; fullName: string; fullNameAr: string | null; since?: string | null }
type Roster = {
  schoolId: string
  section: { id: string; name: string }
  year: { id: string; name: string }
  grade: { id: string; name: string }
  subject: { code: string; name: string; nameAr: string | null } | null
  students: Student[]
  teachers: { personId: string; fullName: string; fullNameAr: string | null }[]
}
type Staff = { personId: string; fullName: string; fullNameAr: string | null; roles: string[] }

export default async function ClassRoster({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [t, format, locale, user, nav, m, r] = await Promise.all([getTranslations("classes"), getFormatter(), getLocale(), currentUser(), smsNav(), me(), api<Roster>(`/sections/${id}`)])
  const canEdit = canEditStudents(m.roles, r.schoolId)
  const [tl, schools] = await Promise.all([getTranslations("logins"), api<{ id: string; name: string; nameAr: string | null }[]>("/schools")])
  const schoolRow = schools.find((x) => x.id === r.schoolId)
  const [eligible, staff] = canEdit ? await Promise.all([api<Student[]>(`/sections/${id}/eligible`), api<Staff[]>(`/schools/${r.schoolId}/staff`)]) : [[], []]
  const assignable = staff.filter((s) => s.roles.includes("teacher") && !r.teachers.some((x) => x.personId === s.personId))
  const teachers = await Promise.all(r.teachers.map(async (x) => ({ ...x, n: await names(x.fullName, x.fullNameAr) })))
  const subjectName = r.subject ? (locale === "ar" && r.subject.nameAr) || r.subject.name : t("homeroom")
  const named = async (s: Student) => ({ ...s, n: await names(s.fullName, s.fullNameAr) })
  const [students, candidates] = await Promise.all([Promise.all(r.students.map(named)), Promise.all(eligible.map(named))])

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <Link href={`/classes?school=${r.schoolId}&year=${r.year.id}`} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t("title")}
      </Link>
      <PageHeader title={r.section.name} description={<bdi>{[r.grade.name, subjectName, r.year.name].join(" · ")}</bdi>} />

      <section className="mb-10">
        <h2 className="mb-3 text-base font-semibold">{t("teachers")}</h2>
        <div className="flex flex-wrap items-end gap-3">
          {teachers.length ? (
            <ul className="flex flex-wrap gap-2">
              {teachers.map((x) => (
                <li key={x.personId} className="flex h-9 items-center gap-1 rounded-lg border border-line bg-surface ps-3 pe-1">
                  <bdi className="font-medium">{x.n.primary}</bdi>
                  {canEdit && (
                    <form action={unassignTeacher.bind(null, id, x.personId)}>
                      <button className={buttonClass({ variant: "ghost", size: "sm" })} aria-label={t("removeTeacher", { name: x.n.primary })}>
                        <X className="size-4" aria-hidden />
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">{t("noTeachers")}</p>
          )}
          {canEdit &&
            (assignable.length ? (
              <ActionForm action={assignTeacher.bind(null, id)} className="flex items-end gap-2">
                <Select label={t("assignLabel")} name="personId" id="assign-teacher" className="min-w-56">
                  {await Promise.all(
                    assignable.map(async (x) => (
                      <option key={x.personId} value={x.personId}>
                        {(await names(x.fullName, x.fullNameAr)).primary}
                      </option>
                    )),
                  )}
                </Select>
                <SubmitButton variant="secondary">{t("assign")}</SubmitButton>
              </ActionForm>
            ) : (
              !teachers.length && <p className="text-[13px] text-ink-muted">{t("noTeacherStaff")}</p>
            ))}
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <h2 className="mb-3 text-base font-semibold">
            {t("students")} <span className="font-normal text-ink-muted tabular-nums">({students.length})</span>
          </h2>
          {students.length ? (
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
              {students.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-20 shrink-0 text-ink-muted tabular-nums" dir="ltr">
                    {s.code}
                  </span>
                  <Link href={`/students/${s.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
                    <bdi>{s.n.primary}</bdi>
                  </Link>
                  {s.since && <span className="hidden text-[13px] text-ink-muted sm:inline">{t("since", { date: format.dateTime(new Date(s.since), "date") })}</span>}
                  {canEdit && (
                    <form action={removeFromClass.bind(null, id, s.id)}>
                      <button className={buttonClass({ variant: "ghost", size: "sm" })} aria-label={t("remove", { name: s.n.primary })}>
                        <X className="size-4" aria-hidden />
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-ink-muted">{t("noStudents")}</p>
          )}
        </section>

        {canEdit && (
          <section>
            <h2 className="mb-1 text-base font-semibold">{t("add")}</h2>
            <p className="mb-3 text-ink-muted">{t("addHint", { grade: r.grade.name })}</p>
            {candidates.length ? (
              <div className="flex flex-col gap-4">
                <ActionForm action={enrollGrade.bind(null, id)}>
                  <SubmitButton variant="secondary" className="w-full">
                    <UserPlus className="size-4" aria-hidden />
                    {t("addAll", { n: candidates.length, grade: r.grade.name })}
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={enrollSelected.bind(null, id)} className="flex flex-col gap-3">
                  <fieldset className="max-h-96 overflow-y-auto rounded-xl border border-line bg-surface">
                    <legend className="sr-only">{t("pick")}</legend>
                    {candidates.map((s) => (
                      <label key={s.id} className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-2 last:border-b-0 hover:bg-sunken/60">
                        <input type="checkbox" name="studentId" value={s.id} className="size-4 accent-primary" />
                        <bdi className="min-w-0 flex-1 truncate">{s.n.primary}</bdi>
                        <span className="text-[13px] text-ink-muted tabular-nums" dir="ltr">
                          {s.code}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <SubmitButton className="w-fit">{t("addSelected")}</SubmitButton>
                </ActionForm>
              </div>
            ) : (
              <p className="text-ink-muted">{t("allIn", { grade: r.grade.name })}</p>
            )}
          </section>
        )}
      </div>

      {canEdit && (
        <section className="mt-10">
          <h2 className="mb-2 text-base font-semibold">{tl("classSlipsTitle")}</h2>
          <ClassSlips action={classSlips.bind(null, id)} school={(locale === "ar" && schoolRow?.nameAr) || schoolRow?.name || ""} url={process.env.LMS_URL ?? "http://localhost:3201"} />
        </section>
      )}
    </AppShell>
  )
}
