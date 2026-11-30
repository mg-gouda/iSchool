import { getTranslations } from "next-intl/server"
import Link from "next/link"
import { buttonClass } from "./button"

// Shared 404 (unknown id, or something the caller can't see, e.g. an unpublished lesson).
export async function NotFound() {
  const t = await getTranslations("errors")
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <p className="text-base font-semibold tracking-tight">
          <span className="text-primary">i</span>School
        </p>
        <p className="text-ink-muted">{t("notFound")}</p>
        <Link href="/" className={buttonClass({ variant: "secondary", size: "sm" })}>
          {t("home")}
        </Link>
      </div>
    </main>
  )
}
