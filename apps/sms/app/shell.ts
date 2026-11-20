import { api } from "@ischool/auth/server"
import type { ShellUser } from "@ischool/ui/app-shell"

type Me = { tenantName: string; person: { fullName: string }; roles: { role: string; schoolId: string | null }[] }

export async function currentUser(): Promise<ShellUser> {
  const me = await api<Me>("/me")
  return { name: me.person.fullName, tenant: me.tenantName, roles: [...new Set(me.roles.map((r) => r.role))] }
}
