import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { controlClass, Field } from "@ischool/ui/field"
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react"
import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { editLesson, removeLesson, setLessonPublished } from "../../courses/outline-actions"
import { currentUser, lmsNav } from "../../shell"

type Ref = { id: string; title: string } | null
type Lesson = {
  id: string
  title: string
  body: string | null
  published: boolean
  canEdit: boolean
  unit: { id: string; title: string }
  course: { id: string; title: string; titleAr: string | null; published: boolean }
  prev: Ref
  next: Ref
}

// Plain text with clickable http(s) links; everything else renders as text (no HTML injection).
function Body({ text }: { text: string }) {
  return (
    <div dir="auto" className="max-w-[70ch] whitespace-pre-line text-[15px] leading-7">
      {text.split(/(https?:\/\/[^\s<>()]+)/g).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </div>
  )
}

export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [{ id }, { edit }] = await Promise.all([params, searchParams])
  const [t, locale, user, nav, l] = await Promise.all([getTranslations("outline"), getLocale(), currentUser(), lmsNav(), api<Lesson>(`/lms/lessons/${id}`)])
  const courseTitle = (locale === "ar" && l.course.titleAr) || l.course.title
  const cid = l.course.id

  return (
    <AppShell app="lms" user={user} nav={nav}>
      <Link href={`/courses/${cid}`} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        <bdi>{courseTitle}</bdi>
      </Link>
      <PageHeader
        title={l.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <bdi>{l.unit.title}</bdi>
            {l.canEdit && (l.published ? <Badge tone="success">{t("published")}</Badge> : <Badge tone="warning">{t("draft")}</Badge>)}
          </span>
        }
        actions={
          l.canEdit && (
            <ActionForm action={setLessonPublished.bind(null, cid, id, !l.published)}>
              <SubmitButton variant={l.published ? "secondary" : "primary"}>
                {l.published ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                {l.published ? t("unpublish") : t("publish")}
              </SubmitButton>
            </ActionForm>
          )
        }
      />
      {l.canEdit && (!l.published || !l.course.published) && (
        <p className="-mt-4 mb-6 max-w-[65ch] text-ink-muted">{!l.published ? t("draftHint") : t("courseDraftHint")}</p>
      )}

      {l.body ? <Body text={l.body} /> : <p className="text-ink-muted">{t("empty")}</p>}

      {l.canEdit && (
        <details className="mt-8" open={edit !== undefined /* new lessons land with ?edit; stays open across saves */}>
          <summary className={cn(buttonClass({ variant: "secondary", size: "sm" }), "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{t("edit")}</summary>
          <div className="mt-3 max-w-3xl rounded-xl border border-line bg-surface p-4">
            <ActionForm action={editLesson.bind(null, cid, id)} className="flex flex-col gap-3">
              <Field label={t("title")} name="title" id="l-title" defaultValue={l.title} required dir="auto" />
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">{t("body")}</span>
                <textarea id="l-body" name="body" defaultValue={l.body ?? ""} rows={14} dir="auto" className={cn(controlClass, "h-auto py-2 leading-6")} />
                <span className="text-[13px] text-ink-muted">{t("bodyHint")}</span>
              </label>
              <SubmitButton className="w-fit">{t("save")}</SubmitButton>
            </ActionForm>
          </div>
          <details className="mt-4">
            <summary className="w-fit cursor-pointer text-[13px] text-danger">{t("deleteLesson")}</summary>
            <ActionForm action={removeLesson.bind(null, cid, id)} className="mt-2 flex flex-col gap-2">
              <p className="text-[13px]">{t("confirmDelete")}</p>
              <SubmitButton size="sm" variant="danger" className="w-fit">
                {t("deleteLesson")}
              </SubmitButton>
            </ActionForm>
          </details>
        </details>
      )}

      {(l.prev || l.next) && (
        <nav aria-label={t("lessonNav")} className="mt-12 grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
          {l.prev ? (
            <Link href={`/lessons/${l.prev.id}`} className="group flex flex-col rounded-lg p-2 hover:bg-surface">
              <span className="flex items-center gap-1 text-[13px] text-ink-muted">
                <ArrowLeft className="size-3.5 rtl:-scale-x-100" aria-hidden />
                {t("prev")}
              </span>
              <bdi className="font-medium group-hover:text-primary">{l.prev.title}</bdi>
            </Link>
          ) : (
            <span />
          )}
          {l.next && (
            <Link href={`/lessons/${l.next.id}`} className="group flex flex-col items-end rounded-lg p-2 text-end hover:bg-surface">
              <span className="flex items-center gap-1 text-[13px] text-ink-muted">
                {t("next")}
                <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
              </span>
              <bdi className="font-medium group-hover:text-primary">{l.next.title}</bdi>
            </Link>
          )}
        </nav>
      )}
    </AppShell>
  )
}
