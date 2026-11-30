"use client"

import { Badge } from "@ischool/ui/badge"
import { Button } from "@ischool/ui/button"
import { KeyRound, Mail, Printer } from "lucide-react"
import { useTranslations } from "next-intl"
import { startTransition, useActionState } from "react"
import type { LoginResult } from "./login-actions"

export type Slip = { name: string; username: string; password: string }

// One printable slip. The one-time password is shown once; it isn't stored anywhere.
export function SlipCard({ slip, school, url }: { slip: Slip; school: string; url: string }) {
  const t = useTranslations("logins")
  return (
    <div className="break-inside-avoid rounded-xl border border-dashed border-line-strong bg-surface p-4">
      <p className="text-xs text-ink-muted">
        <bdi>{school}</bdi> · <span dir="ltr">iSchool</span>
      </p>
      <p className="mt-1 text-base font-semibold">
        <bdi>{slip.name}</bdi>
      </p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
        <dt className="text-ink-muted">{t("address")}</dt>
        <dd dir="ltr" className="text-start font-medium">{url}</dd>
        <dt className="text-ink-muted">{t("username")}</dt>
        <dd dir="ltr" className="text-start font-mono font-medium">{slip.username}</dd>
        <dt className="text-ink-muted">{t("password")}</dt>
        <dd dir="ltr" className="text-start font-mono text-base font-semibold">{slip.password}</dd>
      </dl>
      <p className="mt-3 text-xs text-ink-muted">{t("slipNote")}</p>
    </div>
  )
}

type Person = { personId: string; name: string; kind: "student" | "guardian"; relation: string | null; email: string | null; login: "none" | "invited" | "active" | "disabled"; username: string | null }
const tone = { none: "neutral", invited: "warning", active: "success", disabled: "danger" } as const

// Student + guardians with login status and the two ways in (email invitation / printed slip).
export function Logins({ people, school, url, action }: { people: Person[]; school: string; url: string; action: (s: LoginResult, f: FormData) => Promise<LoginResult> }) {
  const t = useTranslations("logins")
  const [state, run, pending] = useActionState(action, null)
  const go = (personId: string, method: "invite" | "slip") => {
    const f = new FormData()
    f.set("personId", personId)
    f.set("method", method)
    startTransition(() => run(f))
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
        {people.map((p) => (
          <li key={p.personId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <div className="min-w-40 flex-1">
              <p className="font-medium">
                <bdi>{p.name}</bdi> <span className="font-normal text-ink-muted">· {p.kind === "student" ? t("student") : t(`relation.${p.relation ?? "guardian"}`)}</span>
              </p>
              {p.username && (
                <p className="text-xs text-ink-muted" dir="ltr">
                  <bdi>{p.username}</bdi>
                </p>
              )}
            </div>
            <Badge tone={tone[p.login]}>{t(`status.${p.login}`)}</Badge>
            {p.login !== "disabled" && (
              <span className="flex flex-wrap gap-2">
                {p.email && p.login !== "active" && (
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => go(p.personId, "invite")}>
                    <Mail className="size-4" aria-hidden />
                    {p.login === "invited" ? t("resend") : t("invite")}
                  </Button>
                )}
                <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => go(p.personId, "slip")}>
                  <KeyRound className="size-4" aria-hidden />
                  {p.login === "none" ? t("slip") : t("resetPassword")}
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {state?.error && (
        <p role="alert" className="text-[13px] text-danger">
          {state.error}
        </p>
      )}
      {state?.sentTo && (
        <p role="status" className="text-[13px] text-success">
          {t("inviteSent", { email: state.sentTo })}
        </p>
      )}
      {state?.slip && (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-[13px] text-ink-muted">
            {t("slipReady")}
          </p>
          <div className="print-area max-w-sm">
            <SlipCard slip={state.slip} school={school} url={url} />
          </div>
          <Button type="button" variant="secondary" size="sm" className="w-fit" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden />
            {t("print")}
          </Button>
        </div>
      )}
    </div>
  )
}
