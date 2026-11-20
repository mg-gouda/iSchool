import { api } from "@ischool/auth/server"
import type { NavItem, ShellUser } from "@ischool/ui/app-shell"
import { LayoutGrid, Settings2 } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { cache } from "react"

export type Assignment = { role: string; schoolId: string | null }
type Me = { tenantName: string; person: { fullName: string }; roles: Assignment[] }

// One /me per request, however many components ask.
export const me = cache(() => api<Me>("/me"))

export async function currentUser(): Promise<ShellUser> {
  const m = await me()
  return { name: m.person.fullName, tenant: m.tenantName, roles: [...new Set(m.roles.map((r) => r.role))] }
}

// Mirrors the API's canManageSchool, to hide forms the API would reject anyway.
export const canManageSchool = (roles: Assignment[], schoolId: string) =>
  roles.some((r) => r.role === "tenant_admin" || (r.role === "school_admin" && r.schoolId === schoolId))

export async function smsNav(): Promise<NavItem[]> {
  const t = await getTranslations("nav")
  return [
    { href: "/", label: t("overview"), icon: <LayoutGrid /> },
    { href: "/setup", label: t("setup"), icon: <Settings2 /> },
  ]
}
