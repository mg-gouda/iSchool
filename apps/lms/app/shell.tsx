import { api } from "@ischool/auth/server"
import type { NavItem, ShellUser } from "@ischool/ui/app-shell"
import { BookOpen } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import { cache } from "react"

export type Assignment = { role: string; schoolId: string | null }
type Me = { tenantName: string; person: { id: string; fullName: string }; roles: Assignment[] }

export const me = cache(() => api<Me>("/me"))

export async function currentUser(): Promise<ShellUser> {
  const m = await me()
  return { name: m.person.fullName, tenant: m.tenantName, roles: [...new Set(m.roles.map((r) => r.role))] }
}

// Schools where this user works in the office (sees every course), for the "All courses" view.
export const officeSchools = (roles: Assignment[]) =>
  roles.some((r) => r.role === "tenant_admin")
    ? "all"
    : roles.filter((r) => ["school_admin", "staff"].includes(r.role) && r.schoolId).map((r) => r.schoolId!)

export async function names(en: string, ar: string | null) {
  const isAr = (await getLocale()) === "ar"
  return isAr && ar ? { primary: ar, secondary: en } : { primary: en, secondary: ar }
}

export async function lmsNav(): Promise<NavItem[]> {
  const t = await getTranslations("nav")
  return [{ href: "/", label: t("courses"), icon: <BookOpen /> }]
}
