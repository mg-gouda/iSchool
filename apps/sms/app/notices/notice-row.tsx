import { Badge } from "@ischool/ui/badge"
import { Mail, MessageSquare } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"

export type Notice = {
  id: string; kind: "absence" | "late"; channel: "sms" | "email"; address: string; body: string; status: "pending" | "sending" | "sent" | "failed" | "cancelled"
  sendAfter: string; sentAt: string | null; lastError: string | null; recipient: string; recipientAr: string | null; studentId: string; student?: string
}
export const noticeTone = { pending: "neutral", sending: "neutral", sent: "success", failed: "danger", cancelled: "warning" } as const

// One notice: channel icon, who, status, when, and the exact text the guardian got (or will get).
export async function NoticeRow({ n, showStudent = false }: { n: Notice; showStudent?: boolean }) {
  const [t, format] = await Promise.all([getTranslations("notices"), getFormatter()])
  const Icon = n.channel === "sms" ? MessageSquare : Mail
  const when = n.sentAt ?? n.sendAfter
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-label={t(`channel.${n.channel}`)} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {showStudent && n.student && (
            <a href={`/students/${n.studentId}`} className="font-medium hover:underline">
              <bdi>{n.student}</bdi>
            </a>
          )}
          <span className={showStudent ? "text-ink-muted" : "font-medium"}>
            {t("to")} <bdi>{n.recipient}</bdi> · <bdi dir="ltr">{n.address}</bdi>
          </span>
          <Badge tone={noticeTone[n.status]}>{t(`status.${n.status}`)}</Badge>
        </p>
        <p className="mt-1 text-[13px] text-ink-muted">{n.body}</p>
        <p className="mt-1 text-xs text-ink-muted">
          {t(n.sentAt ? "sentAt" : n.status === "cancelled" ? "wasDue" : "dueAt", { time: format.dateTime(new Date(when), { dateStyle: "medium", timeStyle: "short", numberingSystem: "latn" }) })}
          {n.status === "failed" && n.lastError && <span className="ms-2 text-danger">· {n.lastError}</span>}
        </p>
      </div>
    </li>
  )
}
