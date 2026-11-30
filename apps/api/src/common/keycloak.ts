// Keycloak Admin API, via the `ischool-api` service account (realm-management: manage/view/query users only).
// Passwords never pass through iSchool: users set them on Keycloak's own pages from the invitation email.
import { ConflictException, Logger } from "@nestjs/common"

const base = () => process.env.KEYCLOAK_URL!
const realm = () => process.env.KEYCLOAK_REALM ?? "ischool"
const log = new Logger("Keycloak")

let cached: { token: string; until: number } | undefined
async function token() {
  if (cached && cached.until > Date.now()) return cached.token
  const res = await fetch(`${base()}/realms/${realm()}/protocol/openid-connect/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.KEYCLOAK_API_CLIENT_ID!, client_secret: process.env.KEYCLOAK_API_CLIENT_SECRET! }),
  })
  if (!res.ok) throw new Error(`Keycloak service token failed: ${res.status}`)
  const t = (await res.json()) as { access_token: string; expires_in: number }
  cached = { token: t.access_token, until: Date.now() + (t.expires_in - 30) * 1000 }
  return t.access_token
}

async function admin(method: string, path: string, body?: unknown) {
  const res = await fetch(`${base()}/admin/realms/${realm()}${path}`, {
    method,
    headers: { authorization: `Bearer ${await token()}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.status === 409) throw new ConflictException("This email already has a login")
  if (!res.ok) {
    log.error(`${method} ${path} → ${res.status} ${await res.text()}`)
    throw new Error(`Keycloak ${method} ${path} → ${res.status}`)
  }
  return res
}

export type KcUser = { id: string; username: string; email?: string; enabled: boolean; emailVerified: boolean; requiredActions: string[] }
export type LoginStatus = "none" | "invited" | "active" | "disabled"
// invited = hasn't finished first sign-in (invitation link or temporary password not used yet)
export const loginStatus = (u: KcUser | null): LoginStatus => (!u ? "none" : !u.enabled ? "disabled" : u.requiredActions.length ? "invited" : "active")

// Email users (invited) must set a password + verify the email. Username-only users (login slips, no email)
// get a temporary password instead and must replace it at first sign-in.
export async function createUser(u: { email?: string | null; username?: string; fullName: string; locale: string }): Promise<string> {
  const [firstName, ...rest] = u.fullName.trim().split(/\s+/)
  const res = await admin("POST", "/users", {
    username: (u.username ?? u.email)!.toLowerCase(), email: u.email ?? undefined, firstName, lastName: rest.join(" ") || firstName, enabled: true, emailVerified: false,
    requiredActions: u.email && !u.username ? ["UPDATE_PASSWORD", "VERIFY_EMAIL"] : ["UPDATE_PASSWORD"], attributes: { locale: [u.locale] },
  })
  return res.headers.get("location")!.split("/").pop()!
}

// One-time password for a login slip. Keycloak marks it temporary, so the first sign-in demands a new one.
export async function setTemporaryPassword(id: string, password: string) {
  await admin("PUT", `/users/${id}/reset-password`, { type: "password", value: password, temporary: true })
}

// Emails a one-time link (valid per realm `actionTokenGeneratedByAdminLifespan`) that lands back on the app after.
export async function sendInvite(id: string, redirectUri: string) {
  const q = new URLSearchParams({ client_id: "ischool-web", redirect_uri: redirectUri })
  await admin("PUT", `/users/${id}/execute-actions-email?${q}`, ["UPDATE_PASSWORD", "VERIFY_EMAIL"])
}

export const getUser = async (id: string): Promise<KcUser | null> => {
  try {
    return (await (await admin("GET", `/users/${id}`)).json()) as KcUser
  } catch {
    return null
  }
}
export const setEnabled = (id: string, enabled: boolean) => admin("PUT", `/users/${id}`, { enabled })
export const deleteUser = (id: string) => admin("DELETE", `/users/${id}`).catch(() => undefined)
export async function logoutUser(id: string) {
  await admin("POST", `/users/${id}/logout`).catch(() => undefined)
}

// Readable one-time passwords for printed slips: no 0/O/1/l/I, two groups of four (≈ 47 bits).
export function slipPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
  const limit = 256 - (256 % alphabet.length) // reject bytes above this so every character is equally likely
  const chars: string[] = []
  while (chars.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < limit && chars.length < 8) chars.push(alphabet[b % alphabet.length])
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`
}
