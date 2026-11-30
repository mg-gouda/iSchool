"use client"

import { Button } from "@ischool/ui/button"
import { KeyRound, Printer } from "lucide-react"
import { useTranslations } from "next-intl"
import { startTransition, useActionState } from "react"
import type { ClassSlips as State } from "../students/login-actions"
import { SlipCard } from "../students/logins"

// First-day slips for every student in the class who has no login yet; printed as a sheet of cut-out cards.
export function ClassSlips({ action, school, url }: { action: (s: State) => Promise<State>; school: string; url: string }) {
  const t = useTranslations("logins")
  const [state, run, pending] = useActionState(action, null)
  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="secondary" loading={pending} className="w-fit" onClick={() => startTransition(() => run())}>
        <KeyRound className="size-4" aria-hidden />
        {t("classSlips")}
      </Button>
      <p className="text-[13px] text-ink-muted">{t("classSlipsHint")}</p>
      {state?.error && <p role="alert" className="text-[13px] text-danger">{state.error}</p>}
      {state?.none && <p role="status" className="text-[13px] text-ink-muted">{t("allHaveLogins")}</p>}
      {state?.slips && (
        <>
          <Button type="button" size="sm" className="w-fit" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden />
            {t("printN", { n: state.slips.length })}
          </Button>
          <div className="print-area grid gap-3 sm:grid-cols-2 print:grid-cols-2">
            {state.slips.map((s) => (
              <SlipCard key={s.username} slip={s} school={school} url={url} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
