"use client"

import { Badge } from "@ischool/ui/badge"
import { Button, buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { CircleCheck, FileUp, TriangleAlert } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { startTransition, useActionState, useState } from "react"
import type { ImportState } from "./actions"

const cellClass = "border-b border-line px-3 py-2 text-start group-last:border-b-0"

// Check → (fix + re-check)* → import. Submits via startTransition so the chosen file survives between steps.
export function ImportForm({ action }: { action: (s: ImportState, f: FormData) => Promise<ImportState> }) {
  const t = useTranslations("import")
  const [state, run, pending] = useActionState(action, null)
  const [dirty, setDirty] = useState(true) // file changed since the last check
  const [mode, setMode] = useState<"check" | "commit">("check")
  const r = state?.report
  const ready = r && !dirty && r.dryRun && !r.errors.length

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        const data = new FormData(e.currentTarget, submitter)
        setMode(data.get("mode") === "commit" ? "commit" : "check")
        setDirty(false)
        startTransition(() => run(data))
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-64 flex-1 flex-col gap-1.5">
          <span className="text-[13px] font-medium">{t("file")}</span>
          <input
            type="file"
            name="file"
            accept=".csv,text/csv"
            required
            onChange={() => setDirty(true)}
            className="rounded-lg border border-line-strong bg-surface text-sm file:me-3 file:h-9 file:border-0 file:border-e file:border-line-strong file:bg-sunken file:px-3 file:text-ink focus:outline-none focus-visible:ring-3 focus-visible:ring-ring"
          />
        </label>
        <Button type="submit" name="mode" value="check" variant="secondary" loading={pending && mode === "check"}>
          <FileUp className="size-4" aria-hidden />
          {t("check")}
        </Button>
      </div>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-danger">
          {state.error}
        </p>
      )}

      {r && !dirty && (
        <section aria-live="polite" className="flex flex-col gap-4">
          {r.committed ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-success-soft px-4 py-3 text-success">
              <CircleCheck className="size-5" aria-hidden />
              <p className="flex-1 font-medium">{t("done", { n: r.valid })}</p>
              <Link href="/students" className={buttonClass({ variant: "secondary", size: "sm" })}>
                {t("viewStudents")}
              </Link>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{t("rows", { n: r.total })}</Badge>
              <Badge tone="success">{t("ready", { n: r.valid })}</Badge>
              {r.errors.length > 0 && <Badge tone="danger">{t("problems", { n: r.total - r.valid })}</Badge>}
            </div>
          )}

          {!r.committed && !r.errors.length && (
            <p className="text-ink-muted">
              {t("summary", { created: r.summary.guardiansCreated, linked: r.summary.guardiansLinked, placed: r.summary.placedInHomeroom, year: r.academicYear?.name ?? "—" })}
            </p>
          )}
          {r.unknownColumns.length > 0 && (
            <p className="flex items-start gap-2 text-[13px] text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {t("unknownColumns")} <bdi dir="ltr">{r.unknownColumns.join(", ")}</bdi>
              </span>
            </p>
          )}

          {r.errors.length > 0 && (
            <div>
              <h2 className="mb-2 text-base font-semibold">{t("fixTitle")}</h2>
              <p className="mb-3 text-ink-muted">{t("fixHint")}</p>
              <div className="max-h-[28rem] overflow-auto rounded-xl border border-line bg-surface">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-surface">
                    <tr className="text-xs text-ink-muted">
                      <th className={cn(cellClass, "w-16 font-medium")}>{t("row")}</th>
                      <th className={cn(cellClass, "font-medium")}>{t("column")}</th>
                      <th className={cn(cellClass, "font-medium")}>{t("problem")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.errors.map((e, i) => (
                      <tr key={i} className="group">
                        <td className={cn(cellClass, "tabular-nums")}>{e.line}</td>
                        <td className={cellClass} dir="ltr">
                          <code className="text-ink-muted">{e.column ?? "—"}</code>
                        </td>
                        <td className={cn(cellClass, "text-danger")}>{e.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!r.errors.length && r.preview.length > 0 && (
            <div>
              <h2 className="mb-2 text-base font-semibold">{r.committed ? t("imported") : t("previewTitle")}</h2>
              <div className="max-h-[28rem] overflow-auto rounded-xl border border-line bg-surface">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-surface">
                    <tr className="text-xs text-ink-muted">
                      <th className={cn(cellClass, "w-16 font-medium")}>{t("row")}</th>
                      <th className={cn(cellClass, "font-medium")}>{t("code")}</th>
                      <th className={cn(cellClass, "font-medium")}>{t("name")}</th>
                      <th className={cn(cellClass, "font-medium")}>{t("homeroom")}</th>
                      <th className={cn(cellClass, "font-medium")}>{t("guardians")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.preview.map((p) => (
                      <tr key={p.line} className="group">
                        <td className={cn(cellClass, "tabular-nums text-ink-muted")}>{p.line}</td>
                        <td className={cn(cellClass, "tabular-nums")} dir="ltr">
                          {p.code}
                        </td>
                        <td className={cellClass}>
                          <bdi>{p.fullName}</bdi>
                        </td>
                        <td className={cellClass}>{p.homeroom ? <bdi>{p.homeroom}</bdi> : <span className="text-ink-muted">—</span>}</td>
                        <td className={cellClass}>
                          <span className="flex flex-wrap gap-1">
                            {p.guardians.map((g, i) => (
                              <Badge key={i} tone={g.reused ? "warning" : "neutral"}>
                                {g.reused ? t("linked") : t("new")}
                              </Badge>
                            ))}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {r.total > r.preview.length && <p className="mt-2 text-[13px] text-ink-muted">{t("previewMore", { n: r.total - r.preview.length })}</p>}
            </div>
          )}

          {ready && (
            <Button type="submit" name="mode" value="commit" loading={pending && mode === "commit"} className="w-fit">
              {t("commit", { n: r.valid })}
            </Button>
          )}
        </section>
      )}
    </form>
  )
}
