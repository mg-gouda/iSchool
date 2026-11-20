import { api } from "@ischool/auth/server"

type Me = { tenantId: string; person: { fullName: string; email: string | null }; roles: { role: string; schoolId: string | null }[] }

export default async function Home() {
  const me = await api<Me>("/me")
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">iSchool · School Management</h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-neutral-400">Signed in as</dt>
        <dd>{me.person.fullName}</dd>
        <dt className="text-neutral-400">Roles</dt>
        <dd>{me.roles.map((r) => r.role.replace("_", " ")).join(", ")}</dd>
      </dl>
      <form action="/auth/logout" method="post">
        <button className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2">
          Sign out
        </button>
      </form>
    </main>
  )
}
