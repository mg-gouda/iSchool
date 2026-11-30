import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { Badge } from "@ischool/ui/badge"
import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { controlClass } from "@ischool/ui/field"
import { ChevronDown, ChevronUp, FileText, Plus } from "lucide-react"
import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { addLesson, addUnit, move, removeUnit, renameUnit } from "./outline-actions"

export type Unit = { id: string; title: string; lessons: { id: string; title: string; published: boolean }[] }

const iconBtn = cn(buttonClass({ variant: "ghost", size: "sm" }), "size-8 px-0 text-ink disabled:invisible")

// Up/down: plain forms, no client JS. Disabled at the ends.
function Mover({ courseId, kind, id, first, last, label }: { courseId: string; kind: "units" | "lessons"; id: string; first: boolean; last: boolean; label: { up: string; down: string } }) {
  return (
    <span className="flex shrink-0">
      <form action={move.bind(null, courseId, kind, id, "up")}>
        <button className={iconBtn} disabled={first} aria-label={label.up} title={label.up}>
          <ChevronUp className="size-5" aria-hidden />
        </button>
      </form>
      <form action={move.bind(null, courseId, kind, id, "down")}>
        <button className={iconBtn} disabled={last} aria-label={label.down} title={label.down}>
          <ChevronDown className="size-5" aria-hidden />
        </button>
      </form>
    </span>
  )
}

// Inline single-field form (add unit, add lesson, rename).
function InlineForm({ action, id, label, button, defaultValue }: { action: Parameters<typeof ActionForm>[0]["action"]; id: string; label: string; button: string; defaultValue?: string }) {
  return (
    <ActionForm action={action} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <input id={id} name="title" required maxLength={160} placeholder={label} defaultValue={defaultValue} dir="auto" className={cn(controlClass, "h-8 min-w-0 flex-1 text-[13px]")} />
        <SubmitButton size="sm" variant="secondary">
          {button}
        </SubmitButton>
      </div>
    </ActionForm>
  )
}

export async function Outline({ courseId, units, canEdit }: { courseId: string; units: Unit[]; canEdit: boolean }) {
  const t = await getTranslations("outline")
  const label = { up: t("moveUp"), down: t("moveDown") }

  if (!units.length && !canEdit) return <p className="text-ink-muted">{t("emptyStudent")}</p>

  return (
    <div className="flex flex-col gap-4">
      {!units.length && <p className="max-w-[65ch] text-ink-muted">{t("emptyTeacher")}</p>}
      <ol className="flex flex-col gap-4">
        {units.map((u, ui) => (
          <li key={u.id} className="rounded-xl border border-line bg-surface">
            <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
              <p className="min-w-0 flex-1">
                <span className="text-[13px] text-ink-muted">{t("unitN", { n: ui + 1 })}</span>
                <span className="mx-1.5 text-ink-muted" aria-hidden>
                  ·
                </span>
                <bdi className="font-semibold">{u.title}</bdi>
              </p>
              {canEdit && <Mover courseId={courseId} kind="units" id={u.id} first={ui === 0} last={ui === units.length - 1} label={label} />}
            </div>

            {u.lessons.length > 0 ? (
              <ol className="flex flex-col divide-y divide-line">
                {u.lessons.map((l, li) => (
                  <li key={l.id} className="flex items-center gap-2 px-4 py-1.5">
                    <FileText className="size-4 shrink-0 text-ink-muted" aria-hidden />
                    <Link href={`/lessons/${l.id}`} className="min-w-0 flex-1 truncate py-1 hover:text-primary hover:underline">
                      <bdi>{l.title}</bdi>
                    </Link>
                    {canEdit && !l.published && <Badge tone="warning">{t("draft")}</Badge>}
                    {canEdit && <Mover courseId={courseId} kind="lessons" id={l.id} first={li === 0} last={li === u.lessons.length - 1} label={label} />}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="px-4 py-3 text-[13px] text-ink-muted">{t("noLessons")}</p>
            )}

            {canEdit && (
              <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
                <InlineForm action={addLesson.bind(null, courseId, u.id)} id={`add-lesson-${u.id}`} label={t("lessonTitle")} button={t("addLesson")} />
                <details>
                  <summary className="w-fit cursor-pointer text-[13px] text-ink-muted hover:text-ink">{t("unitSettings")}</summary>
                  <div className="mt-2 flex flex-col gap-3">
                    <InlineForm action={renameUnit.bind(null, courseId, u.id)} id={`rename-${u.id}`} label={t("unitTitle")} button={t("rename")} defaultValue={u.title} />
                    <ActionForm action={removeUnit.bind(null, courseId, u.id)} className="flex flex-col gap-1.5">
                      <SubmitButton size="sm" variant="ghost" className="w-fit text-danger">
                        {t("deleteUnit")}
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </details>
              </div>
            )}
          </li>
        ))}
      </ol>

      {canEdit && (
        <div className="max-w-md">
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium">
            <Plus className="size-4" aria-hidden />
            {t("addUnit")}
          </p>
          <InlineForm action={addUnit.bind(null, courseId)} id="add-unit" label={t("unitTitle")} button={t("add")} />
        </div>
      )}
    </div>
  )
}
