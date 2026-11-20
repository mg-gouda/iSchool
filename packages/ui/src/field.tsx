import type { InputHTMLAttributes } from "react"
import { cn } from "./cn"

// Shared by Field and Select so every control looks and behaves the same.
export const controlClass = cn(
  "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm placeholder:text-ink-muted",
  "transition-[border-color,box-shadow] duration-150 ease-out-quart hover:border-ink-muted",
  "focus:border-primary focus:outline-none focus:ring-3 focus:ring-ring",
  "aria-invalid:border-danger aria-invalid:focus:ring-danger/25 disabled:bg-sunken disabled:text-ink-muted",
)

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; hint?: string; error?: string }

// Label + input + hint/error wired for screen readers. id defaults to name.
export function Field({ label, name, hint, error, className, id = name, ...input }: Props) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={controlClass}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
