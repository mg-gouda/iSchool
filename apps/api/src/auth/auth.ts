import { createParamDecorator, ExecutionContext, ForbiddenException, SetMetadata } from "@nestjs/common"

export type Role = "tenant_admin" | "school_admin" | "staff" | "teacher" | "student" | "guardian"
export type Auth = { sub: string; tenantId: string; personId: string; roles: { role: Role; schoolId: string | null }[] }

export const Public = () => SetMetadata("public", true)
// Coarse gate: any assignment of these roles passes. School-scope checks belong in services (roles carry schoolId).
export const Roles = (...roles: Role[]) => SetMetadata("roles", roles)
export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): Auth => ctx.switchToHttp().getRequest().auth)

// School scope. tenant_admin = every school in the group; other roles only where assigned.
export const canManageSchool = (auth: Auth, schoolId: string) =>
  auth.roles.some((r) => r.role === "tenant_admin" || (r.role === "school_admin" && r.schoolId === schoolId))
export const canViewSchool = (auth: Auth, schoolId: string) => auth.roles.some((r) => r.role === "tenant_admin" || r.schoolId === schoolId)

export function assertManageSchool(auth: Auth, schoolId: string) {
  if (!canManageSchool(auth, schoolId)) throw new ForbiddenException()
}
export function assertViewSchool(auth: Auth, schoolId: string) {
  if (!canViewSchool(auth, schoolId)) throw new ForbiddenException()
}

// Student records: registrars (staff) edit them too, not just admins.
export const canEditStudents = (auth: Auth, schoolId: string) =>
  auth.roles.some((r) => r.role === "tenant_admin" || (["school_admin", "staff"].includes(r.role) && r.schoolId === schoolId))
export function assertEditStudents(auth: Auth, schoolId: string) {
  if (!canEditStudents(auth, schoolId)) throw new ForbiddenException()
}
