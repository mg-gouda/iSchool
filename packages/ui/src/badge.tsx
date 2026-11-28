import type { ReactNode } from "react"
import { cn } from "./cn"

type Tone = "neutral" | "success" | "warning" | "danger"
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-muted",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
}

// Status label: always text, color only reinforces it.
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium", tones[tone])}>{children}</span>
}
