// For server components / actions: call the iSchool API as the signed-in user.
import { cookies } from "next/headers"
import { notFound } from "next/navigation"
import { SESSION_COOKIE, unseal, type Session } from "./session"

async function authHeader(): Promise<Record<string, string>> {
  const session = await unseal<Session>((await cookies()).get(SESSION_COOKIE)?.value)
  return session ? { authorization: `Bearer ${session.at}` } : {}
}

// Reads: 404 → the app's not-found page; other failures throw (error boundary handles it).
export async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${process.env.API_URL}/v1${path}`, { headers: await authHeader(), cache: "no-store" })
  if (res.status === 404) notFound()
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`)
  return res.json() as Promise<T>
}

export type ApiIssue = { path: string; code: string; message: string }
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string; issues?: ApiIssue[]; body?: Record<string, unknown> }

// Writes: failures come back as data so forms can show them.
export async function apiSend<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<ApiResult<T>> {
  const res = await fetch(`${process.env.API_URL}/v1${path}`, {
    method,
    headers: { ...(await authHeader()), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  })
  const json = await res.json().catch(() => null)
  return res.ok ? { ok: true, data: json as T } : { ok: false, status: res.status, message: json?.message ?? res.statusText, issues: json?.issues, body: json ?? undefined }
}
