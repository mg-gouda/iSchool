// Dev-only living reference for @ischool/ui states. 404 in production.
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Button } from "@ischool/ui/button"
import { EmptyState } from "@ischool/ui/empty-state"
import { Field } from "@ischool/ui/field"
import { Inbox, LayoutGrid, Palette, Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { currentUser } from "../shell"

const swatches = ["bg", "surface", "sunken", "ink", "ink-muted", "line", "line-strong", "primary", "primary-soft", "primary-strong", "danger", "danger-soft", "success", "success-soft", "warning", "warning-soft"]

export default async function Design() {
  if (process.env.NODE_ENV === "production") notFound()
  const user = await currentUser()
  return (
    <AppShell app="sms" user={user} nav={[{ href: "/", label: "Overview", icon: <LayoutGrid /> }, { href: "/design", label: "Design", icon: <Palette /> }]}>
      <PageHeader title="Design system" description="@ischool/ui tokens and components" actions={<Button><Plus className="size-4" />Primary action</Button>} />

      <section className="mb-10">
        <h2 className="mb-3 text-base font-semibold">Colors</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
          {swatches.map((s) => (
            <div key={s} className="overflow-hidden rounded-lg border border-line">
              <div className="h-12" style={{ background: `var(--is-${s})` }} />
              <p className="px-2 py-1.5 font-mono text-xs text-ink-muted">{s}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-base font-semibold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Delete</Button>
          <Button loading>Saving</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm" variant="secondary">Small</Button>
        </div>
      </section>

      <section className="mb-10 grid max-w-md gap-4">
        <h2 className="text-base font-semibold">Fields</h2>
        <Field label="Full name" name="name" placeholder="e.g. Omar Hassan" hint="As written on the birth certificate." />
        <Field label="National ID" name="nid" defaultValue="2990" error="National ID must be 14 digits." />
        <Field label="Student code" name="code" defaultValue="STU-0042" disabled />
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">Empty state</h2>
        <EmptyState icon={Inbox} title="No messages" action={<Button variant="secondary" size="sm">Compose</Button>}>
          Messages from teachers and the school office will appear here.
        </EmptyState>
      </section>
    </AppShell>
  )
}
