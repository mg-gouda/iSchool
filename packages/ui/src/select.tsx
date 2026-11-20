import type { SelectHTMLAttributes } from "react"
import { cn } from "./cn"
import { controlClass } from "./field"

type Props = SelectHTMLAttributes<HTMLSelectElement> & { label: string; name: string }

// Native <select>: keyboard, mobile pickers and RTL for free.
export function Select({ label, name, className, id = name, children, ...props }: Props) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      <select id={id} name={name} className={cn(controlClass, "pe-8")} {...props}>
        {children}
      </select>
    </div>
  )
}
