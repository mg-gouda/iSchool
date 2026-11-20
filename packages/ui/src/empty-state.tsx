import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

// Teaches what will appear here and how it gets there, not just "nothing here".
export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary-strong">
        <Icon className="size-5" aria-hidden />
      </span>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="max-w-[46ch] text-ink-muted">{children}</p>
      {action}
    </div>
  )
}
