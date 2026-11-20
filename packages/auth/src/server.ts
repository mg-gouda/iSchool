// For server components / actions: call the iSchool API as the signed-in user.
import { cookies } from "next/headers"
import { SESSION_COOKIE, unseal, type Session } from "./session"

export async function api<T>(path: string): Promise<T> {
  const session = await unseal<Session>((await cookies()).get(SESSION_COOKIE)?.value)
  const res = await fetch(`${process.env.API_URL}/v1${path}`, {
    headers: session ? { authorization: `Bearer ${session.at}` } : {},
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`)
  return res.json() as Promise<T>
}
