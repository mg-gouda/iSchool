import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { controlClass } from "@ischool/ui/field"
import { ChevronLeft, ChevronRight } from "lucide-react"
import Link from "next/link"
import { getTranslations } from "next-intl/server"

const shift = (d: string, days: number) => {
  const x = new Date(`${d}T12:00:00Z`)
  x.setUTCDate(x.getUTCDate() + days)
  return x.toISOString().slice(0, 10)
}

// Previous / date picker / next. Plain GET form: works without JS, URL is shareable.
export async function DateNav({ date, today, keep = {} }: { date: string; today: string; keep?: Record<string, string> }) {
  const t = await getTranslations("attendance")
  const href = (d: string) => `?${new URLSearchParams({ ...keep, date: d })}`
  return (
    <form className="flex flex-wrap items-center gap-2">
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Link href={href(shift(date, -1))} className={buttonClass({ variant: "secondary", size: "sm" })} aria-label={t("prevDay")}>
        <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />
      </Link>
      <label>
        <span className="sr-only">{t("date")}</span>
        <input type="date" name="date" defaultValue={date} max={today} className={cn(controlClass, "h-8")} />
      </label>
      <button className={buttonClass({ variant: "secondary", size: "sm" })}>{t("go")}</button>
      {date < today && (
        <Link href={href(shift(date, 1))} className={buttonClass({ variant: "secondary", size: "sm" })} aria-label={t("nextDay")}>
          <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
        </Link>
      )}
      {date !== today && (
        <Link href={href(today)} className={buttonClass({ variant: "ghost", size: "sm" })}>
          {t("today")}
        </Link>
      )}
    </form>
  )
}
