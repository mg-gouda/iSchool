// Course outline: units → lessons. Teachers + office edit; students and parents see published lessons only.
import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common"
import { and, asc, desc, eq, gt, inArray, lt, max } from "drizzle-orm"
import { z } from "zod"
import { CurrentAuth, type Auth } from "../auth/auth"
import { optionalText, parse, text } from "../common/validate"
import { withTenant, type Tx } from "../db/client"
import { lesson, unit } from "../db/schema/lms"
import { courseAccess } from "./courses"

const unitBody = z.object({ title: text(120) })
const lessonBody = z.object({ title: text(160), body: optionalText(20000), published: z.boolean() })
const moveBody = z.object({ dir: z.enum(["up", "down"]) })

// The outline as the caller may see it. Students/parents: published lessons only, empty units hidden.
export async function outline(tx: Tx, courseId: string, canEdit: boolean) {
  const units = await tx.select({ id: unit.id, title: unit.title }).from(unit).where(eq(unit.courseId, courseId)).orderBy(asc(unit.position))
  const lessons = units.length
    ? await tx
        .select({ id: lesson.id, unitId: lesson.unitId, title: lesson.title, published: lesson.published })
        .from(lesson)
        .where(and(inArray(lesson.unitId, units.map((u) => u.id)), canEdit ? undefined : eq(lesson.published, true)))
        .orderBy(asc(lesson.position))
    : []
  return units
    .map((u) => ({ ...u, lessons: lessons.filter((l) => l.unitId === u.id).map(({ unitId, ...l }) => l) }))
    .filter((u) => canEdit || u.lessons.length)
}

async function unitAccess(tx: Tx, auth: Auth, id: string, edit = true) {
  const [u] = await tx.select().from(unit).where(eq(unit.id, id))
  if (!u) throw new NotFoundException("Unit not found")
  const a = await courseAccess(tx, auth, u.courseId)
  if (edit && !a.canEdit) throw new ForbiddenException()
  return { unit: u, access: a }
}

async function lessonAccess(tx: Tx, auth: Auth, id: string, edit = true) {
  const [l] = await tx.select().from(lesson).where(eq(lesson.id, id))
  if (!l) throw new NotFoundException("Lesson not found")
  const { unit: u, access } = await unitAccess(tx, auth, l.unitId, edit)
  if (!access.canEdit && !l.published) throw new NotFoundException("Lesson not found")
  return { lesson: l, unit: u, access }
}

// Swap position with the neighbour in the given direction (no-op at the ends).
async function swap(tx: Tx, table: typeof unit | typeof lesson, parent: ReturnType<typeof eq>, row: { id: string; position: number }, dir: "up" | "down") {
  const [n] = await tx
    .select({ id: table.id, position: table.position })
    .from(table)
    .where(and(parent, dir === "up" ? lt(table.position, row.position) : gt(table.position, row.position)))
    .orderBy(dir === "up" ? desc(table.position) : asc(table.position))
    .limit(1)
  if (!n) return
  await tx.update(table).set({ position: n.position }).where(eq(table.id, row.id))
  await tx.update(table).set({ position: row.position }).where(eq(table.id, n.id))
}

@Controller("lms")
export class OutlineController {
  @Post("courses/:id/units")
  addUnit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(unitBody, body)
    return withTenant(auth, async (tx) => {
      const a = await courseAccess(tx, auth, id)
      if (!a.canEdit) throw new ForbiddenException()
      const [{ p }] = await tx.select({ p: max(unit.position) }).from(unit).where(eq(unit.courseId, id))
      const [u] = await tx.insert(unit).values({ tenantId: auth.tenantId, courseId: id, title: b.title, position: (p ?? 0) + 1 }).returning()
      return u
    })
  }

  @Patch("units/:id")
  editUnit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(unitBody, body)
    return withTenant(auth, async (tx) => {
      await unitAccess(tx, auth, id)
      const [u] = await tx.update(unit).set(b).where(eq(unit.id, id)).returning()
      return u
    })
  }

  // Only empty units can go: deleting a unit never silently deletes lessons.
  @Delete("units/:id")
  @HttpCode(204)
  removeUnit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      await unitAccess(tx, auth, id)
      const [l] = await tx.select({ id: lesson.id }).from(lesson).where(eq(lesson.unitId, id)).limit(1)
      if (l) throw new ConflictException("Move or delete this unit's lessons first")
      await tx.delete(unit).where(eq(unit.id, id))
    })
  }

  @Post("units/:id/move")
  @HttpCode(204)
  moveUnit(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { dir } = parse(moveBody, body)
    return withTenant(auth, async (tx) => {
      const { unit: u } = await unitAccess(tx, auth, id)
      await swap(tx, unit, eq(unit.courseId, u.courseId), u, dir)
    })
  }

  @Post("units/:id/lessons")
  addLesson(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(lessonBody.partial({ body: true, published: true }), body)
    return withTenant(auth, async (tx) => {
      await unitAccess(tx, auth, id)
      const [{ p }] = await tx.select({ p: max(lesson.position) }).from(lesson).where(eq(lesson.unitId, id))
      const [l] = await tx.insert(lesson).values({ tenantId: auth.tenantId, unitId: id, ...b, position: (p ?? 0) + 1 }).returning()
      return l
    })
  }

  // One lesson with its course context and prev/next among the lessons the caller can see.
  @Get("lessons/:id")
  lesson(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      const { lesson: l, unit: u, access: a } = await lessonAccess(tx, auth, id, false)
      const flat = (await outline(tx, a.course.id, a.canEdit)).flatMap((x) => x.lessons)
      const i = flat.findIndex((x) => x.id === id)
      return {
        ...l,
        unit: { id: u.id, title: u.title },
        course: { id: a.course.id, title: a.course.title, titleAr: a.course.titleAr, published: a.course.published },
        canEdit: a.canEdit,
        prev: flat[i - 1] ?? null,
        next: flat[i + 1] ?? null,
      }
    })
  }

  @Patch("lessons/:id")
  editLesson(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = parse(lessonBody.partial(), body)
    return withTenant(auth, async (tx) => {
      await lessonAccess(tx, auth, id)
      const [l] = await tx.update(lesson).set(b).where(eq(lesson.id, id)).returning()
      return l
    })
  }

  @Delete("lessons/:id")
  @HttpCode(204)
  removeLesson(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string) {
    return withTenant(auth, async (tx) => {
      await lessonAccess(tx, auth, id)
      await tx.delete(lesson).where(eq(lesson.id, id))
    })
  }

  @Post("lessons/:id/move")
  @HttpCode(204)
  moveLesson(@CurrentAuth() auth: Auth, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { dir } = parse(moveBody, body)
    return withTenant(auth, async (tx) => {
      const { lesson: l } = await lessonAccess(tx, auth, id)
      await swap(tx, lesson, eq(lesson.unitId, l.unitId), l, dir)
    })
  }
}
