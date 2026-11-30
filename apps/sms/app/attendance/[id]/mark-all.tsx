"use client"

import { Button } from "@ischool/ui/button"
import { CheckCheck } from "lucide-react"

// Sets every row back to Present before the teacher taps the exceptions.
export function MarkAll({ label }: { label: string }) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={(e) => e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[type=radio][value="present"]').forEach((r) => (r.checked = true))}
    >
      <CheckCheck className="size-4" aria-hidden />
      {label}
    </Button>
  )
}
