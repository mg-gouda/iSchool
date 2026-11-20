"use client"

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react"
import { Button } from "./button"

// Server actions return this. `ok` is a timestamp so repeated successes still trigger the reset effect.
export type FormState = { ok?: number; error?: string } | null
type Action = (state: FormState, data: FormData) => Promise<FormState>

const Pending = createContext(false)

// Submits via startTransition instead of <form action>: React 19 resets <form action> forms even on error,
// which would wipe what the user typed. Here the form resets only on success.
export function ActionForm({ action, children, className }: { action: Action; children: ReactNode; className?: string }) {
  const [state, run, pending] = useActionState(action, null)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state?.ok) ref.current?.reset()
  }, [state])
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        startTransition(() => run(data))
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {state?.error && (
        <p role="alert" className="text-[13px] text-danger">
          {state.error}
        </p>
      )}
    </form>
  )
}

export function SubmitButton(props: Omit<ComponentProps<typeof Button>, "type" | "loading">) {
  return <Button type="submit" loading={useContext(Pending)} {...props} />
}
