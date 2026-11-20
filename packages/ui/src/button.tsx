import { LoaderCircle } from "lucide-react"
import type { ButtonHTMLAttributes } from "react"
import { cn } from "./cn"

type Variant = "primary" | "secondary" | "ghost" | "danger"
type Size = "sm" | "md"

const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken active:bg-line",
  ghost: "text-ink-muted hover:bg-sunken hover:text-ink active:bg-line",
  danger: "bg-danger-solid text-on-primary hover:bg-danger-solid-hover",
}
const sizes: Record<Size, string> = { sm: "h-8 px-3 text-[13px]", md: "h-9 px-4 text-sm" }

// Also for links: <Link className={buttonClass({ variant: "secondary" })}>
export const buttonClass = ({ variant = "primary", size = "md" }: { variant?: Variant; size?: Size } = {}) =>
  cn(
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium",
    "transition-colors duration-150 ease-out-quart focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
    "disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress",
    variants[variant],
    sizes[size],
  )

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }

export function Button({ variant, size, loading, className, children, disabled, ...props }: Props) {
  return (
    <button className={cn(buttonClass({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}
