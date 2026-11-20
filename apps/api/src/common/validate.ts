import { BadRequestException } from "@nestjs/common"
import { z } from "zod"

// Body/query validation: 400 with a readable message + structured issues for forms.
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data)
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
    throw new BadRequestException({ message: issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join("; "), issues })
  }
  return result.data
}

export const text = (max = 200) => z.string().trim().min(1).max(max)
export const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish()
export const isoDate = z.iso.date()
// Usage: z.object({ startsOn: isoDate, endsOn: isoDate, … }).refine(...endsAfterStart)
export const endsAfterStart: [(v: { startsOn: string; endsOn: string }) => boolean, { message: string; path: string[] }] = [
  (v) => v.startsOn < v.endsOn,
  { message: "must end after it starts", path: ["endsOn"] },
]
