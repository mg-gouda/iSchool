import { BadRequestException, NotFoundException } from "@nestjs/common"
import { and, eq } from "drizzle-orm"
import type { Tx } from "../db/client"
import { gradeLevel, school } from "../db/schema/core"

// RLS already hides other tenants' schools; this turns "not visible" into 404.
export async function schoolOr404(tx: Tx, id: string) {
  const [row] = await tx.select().from(school).where(eq(school.id, id))
  if (!row) throw new NotFoundException("School not found")
  return row
}

export async function assertGradeInSchool(tx: Tx, gradeLevelId: string, schoolId: string) {
  const [row] = await tx.select({ id: gradeLevel.id }).from(gradeLevel).where(and(eq(gradeLevel.id, gradeLevelId), eq(gradeLevel.schoolId, schoolId)))
  if (!row) throw new BadRequestException("Grade must belong to this school")
}
