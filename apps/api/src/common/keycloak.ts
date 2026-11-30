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

export type KcUser = { id: string; email?: string; enabled: boolean; emailVerified: boolean; requiredActions: string[] }

// Invited = must still set a password / verify email. Locale picks the language of Keycloak's emails and pages.
export async function createUser(u: { email: string; fullName: string; locale: string }): Promise<string> {
  const [firstName, ...rest] = u.fullName.trim().split(/\s+/)
  const res = await admin("POST", "/users", {
    username: u.email, email: u.email, firstName, lastName: rest.join(" ") || firstName, enabled: true, emailVerified: false,
    requiredActions: ["UPDATE_PASSWORD", "VERIFY_EMAIL"], attributes: { locale: [u.locale] },
  })
  return res.headers.get("location")!.split("/").pop()!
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
