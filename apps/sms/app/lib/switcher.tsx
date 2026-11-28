import { cn } from "@ischool/ui/cn"
import Link from "next/link"

// Pill links that switch a ?param while keeping the others.
export function Switcher({ items, current, param, keep }: { items: { id: string; label: string }[]; current: string; param: string; keep: Record<string, string> }) {
  if (items.length < 2) return null
  return (
    <nav className="mb-4 flex flex-wrap gap-2">
      {items.map((i) => (
        <Link
          key={i.id}
          href={{ query: { ...keep, [param]: i.id } }}
          aria-current={i.id === current ? "true" : undefined}
          className={cn(
            "rounded-full border px-3 py-1 text-[13px] transition-colors duration-150",
            i.id === current ? "border-ink bg-ink text-bg" : "border-line-strong text-ink-muted hover:text-ink",
          )}
        >
          <bdi>{i.label}</bdi>
        </Link>
      ))}
    </nav>
  )
}
