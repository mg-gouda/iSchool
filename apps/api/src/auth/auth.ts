import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common"

export type Role = "tenant_admin" | "school_admin" | "staff" | "teacher" | "student" | "guardian"
export type Auth = { sub: string; tenantId: string; personId: string; roles: { role: Role; schoolId: string | null }[] }

export const Public = () => SetMetadata("public", true)
// Coarse gate: any assignment of these roles passes. School-scope checks belong in services (roles carry schoolId).
export const Roles = (...roles: Role[]) => SetMetadata("roles", roles)
export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): Auth => ctx.switchToHttp().getRequest().auth)
