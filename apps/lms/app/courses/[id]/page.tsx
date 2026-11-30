import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { controlClass, Field } from "@ischool/ui/field"
import { ArrowLeft, Eye, EyeOff } from "lucide-react"
import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import type { CourseSummary } from "../../page"
import { currentUser, lmsNav, names } from "../../shell"
import { editCourse, setPublished } from "../actions"
import { Outline, type Unit } from "../outline"

type Detail = CourseSummary & { description: string | null; canEdit: boolean; classList: { personId: string; fullName: string; fullNameAr: string | null }[]; units: Unit[] }

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [t, locale, user, nav, c] = await Promise.all([getTranslations("course"), getLocale(), currentUser(), lmsNav(), api<Detail>(`/lms/courses/${id}`)])
  const ar = locale === "ar"
  const title = (ar && c.titleAr) || c.title
  const subject = c.subjectName ? (ar && c.subjectNameAr) || c.subjectName : null
  const classList = await Promise.all(c.classList.map(async (s) => ({ ...s, n: await names(s.fullName, s.fullNameAr) })))

  return (
    <AppShell app="lms" user={user} nav={nav}>
      <Link href="/" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader
        title={title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <bdi>{[subject, c.grade, c.year].filter(Boolean).join(" · ")}</bdi>
            {c.canEdit && (c.published ? <Badge tone="success">{t("published")}</Badge> : <Badge tone="warning">{t("draft")}</Badge>)}
          </span>
        }
        actions={
          c.canEdit && (
            <ActionForm action={setPublished.bind(null, id, !c.published)}>
              <SubmitButton variant={c.published ? "secondary" : "primary"}>
                {c.published ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                {c.published ? t("unpublish") : t("publish")}
              </SubmitButton>
            </ActionForm>
          )
        }
      />
      {c.canEdit && !c.published && <p className="-mt-4 mb-6 max-w-[65ch] text-ink-muted">{t("draftHint")}</p>}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <h2 className="mb-2 text-base font-semibold">{t("about")}</h2>
          {c.description ? <p className="max-w-[65ch] whitespace-pre-line">{c.description}</p> : <p className="text-ink-muted">{c.canEdit ? t("noDescriptionEdit") : t("noDescription")}</p>}
          {c.teachers.length > 0 && (
            <p className="mt-3 text-[13px] text-ink-muted">
              {t("taughtBy")} <bdi>{c.teachers.map((x) => (ar && x.nameAr) || x.name).join(", ")}</bdi>
            </p>
          )}
          {c.canEdit && (
            <details className="mt-4">
              <summary className={cn(buttonClass({ variant: "secondary", size: "sm" }), "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{t("edit")}</summary>
              <div className="mt-3 max-w-2xl rounded-xl border border-line bg-surface p-4">
                <ActionForm action={editCourse.bind(null, id)} className="flex flex-col gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={t("titleEn")} name="title" id="c-title" defaultValue={c.title} required dir="ltr" />
                    <Field label={t("titleAr")} name="titleAr" id="c-titleAr" defaultValue={c.titleAr ?? ""} dir="rtl" lang="ar" />
                  </div>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[13px] font-medium">{t("description")}</span>
                    <textarea name="description" defaultValue={c.description ?? ""} rows={4} className={cn(controlClass, "h-auto py-2")} />
                  </label>
                  <SubmitButton className="w-fit">{t("save")}</SubmitButton>
                </ActionForm>
              </div>
            </details>
          )}

          <h2 className="mt-10 mb-3 text-base font-semibold">{t("lessons")}</h2>
          <Outline courseId={id} units={c.units} canEdit={c.canEdit} />
        </section>

        {c.canEdit && (
          <section>
            <h2 className="mb-3 text-base font-semibold">
              {t("classList")} <span className="font-normal text-ink-muted tabular-nums">({classList.length})</span>
            </h2>
            {classList.length ? (
              <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
                {classList.map((s) => (
                  <li key={s.personId} className="px-4 py-2.5">
                    <bdi>{s.n.primary}</bdi>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-muted">{t("noStudents")}</p>
            )}
            <p className="mt-2 text-[13px] text-ink-muted">{t("rosterHint")}</p>
          </section>
        )}
      </div>
    </AppShell>
  )
}
