"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"
import { cn } from "./cn"

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname()
  const active = href === "/" ? pathname === "/" : pathname.startsWith(href)
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      // Close the mobile drawer (popover) after navigating; no-op on desktop.
      onClick={(e) => e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-lg px-2.5 font-medium transition-colors duration-150 ease-out-quart",
        "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
        // Label stays ink (orange text on the tinted navy is under 4.5:1); the icon carries the accent.
        active ? "bg-primary-soft text-ink [&_svg]:text-primary-strong" : "text-ink-muted hover:bg-line/60 hover:text-ink",
      )}
    >
      {children}
    </Link>
  )
}
