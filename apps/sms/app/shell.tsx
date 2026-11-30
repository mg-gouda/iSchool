import { api } from "@ischool/auth/server"
import type { NavItem, ShellUser } from "@ischool/ui/app-shell"
import { BellRing, CalendarDays, ClipboardCheck, IdCard, Layers, LayoutGrid, Settings2, Users } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import { cache } from "react"

export type Assignment = { role: string; schoolId: string | null }
type Me = { tenantName: string; person: { id: string; fullName: string }; roles: Assignment[] }

// One /me per request, however many components ask.
export const me = cache(() => api<Me>("/me"))

export async function currentUser(): Promise<ShellUser> {
  const m = await me()
  return { name: m.person.fullName, tenant: m.tenantName, roles: [...new Set(m.roles.map((r) => r.role))] }
}

// Mirrors the API's canManageSchool, to hide forms the API would reject anyway.
export const canManageSchool = (roles: Assignment[], schoolId: string) =>
  roles.some((r) => r.role === "tenant_admin" || (r.role === "school_admin" && r.schoolId === schoolId))

export const isTenantAdmin = (roles: Assignment[]) => roles.some((r) => r.role === "tenant_admin")

// Mirrors the API's canEditStudents (registrars are staff).
export const canEditStudents = (roles: Assignment[], schoolId: string) =>
  roles.some((r) => r.role === "tenant_admin" || (["school_admin", "staff"].includes(r.role) && r.schoolId === schoolId))

export type SchoolRow = { id: string; name: string; nameAr: string | null; curriculum: "national" | "igcse" | "american" }

// Schools this user can see + the one selected by ?school= (default: first).
export const schools = cache(() => api<SchoolRow[]>("/schools"))
export async function currentSchool(param?: string) {
  const all = await schools()
  return { all, school: all.find((s) => s.id === param) ?? all[0] }
}

// Locale-preferred name for bilingual records, with the other as secondary.
export async function names(en: string, ar: string | null) {
  const isAr = (await getLocale()) === "ar"
  return isAr && ar ? { primary: ar, secondary: en } : { primary: en, secondary: ar }
}

// School office = anyone who can edit student records somewhere (registrars, admins).
const isOffice = (roles: Assignment[]) => roles.some((r) => ["tenant_admin", "school_admin", "staff"].includes(r.role))

export async function smsNav(): Promise<NavItem[]> {
  const [t, m] = await Promise.all([getTranslations("nav"), me()])
  return [
    { href: "/", label: t("overview"), icon: <LayoutGrid /> },
    { href: "/attendance", label: t("attendance"), icon: <ClipboardCheck /> },
    { href: "/students", label: t("students"), icon: <Users /> },
    { href: "/classes", label: t("classes"), icon: <Layers /> },
    { href: "/timetable", label: t("timetable"), icon: <CalendarDays /> },
    ...(isOffice(m.roles) ? [{ href: "/notices", label: t("notices"), icon: <BellRing /> }] : []),
    { href: "/staff", label: t("staff"), icon: <IdCard /> },
    { href: "/setup", label: t("setup"), icon: <Settings2 /> },
  ]
}
