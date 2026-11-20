// Server-side OIDC (auth code + PKCE) against Keycloak. Tokens live in an encrypted httpOnly cookie; the browser never sees them.
// ponytail: cookie session (~2.5KB). Move to Redis-backed session id if token claims grow past the 4KB cookie limit.
import { createHash, randomBytes } from "node:crypto"
import { EncryptJWT, jwtDecrypt } from "jose"

export const CLIENT_ID = "ischool-web"
export const SESSION_COOKIE = "is_session"
export const FLOW_COOKIE = "is_oidc"

export type Session = { at: string; rt: string; exp: number; rexp: number }
type Tokens = { access_token: string; refresh_token: string; expires_in: number; refresh_expires_in: number }

const issuer = () => `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM ?? "ischool"}`
export const endpoint = (path: "auth" | "token" | "logout") => `${issuer()}/protocol/openid-connect/${path}`
const key = () => createHash("sha256").update(process.env.SESSION_SECRET ?? "").digest()
const now = () => Math.floor(Date.now() / 1000)

export const b64url = (buf: Buffer) => buf.toString("base64url")
export const random = (bytes = 32) => b64url(randomBytes(bytes))
export const sha256 = (s: string) => b64url(createHash("sha256").update(s).digest())

export const seal = (data: Record<string, unknown>, ttlSeconds: number) =>
  new EncryptJWT(data).setProtectedHeader({ alg: "dir", enc: "A256GCM" }).setExpirationTime(now() + ttlSeconds).encrypt(key())

export async function unseal<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null
  try {
    return (await jwtDecrypt(token, key())).payload as T
  } catch {
    return null
  }
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge,
})

async function tokenRequest(params: Record<string, string>): Promise<Session | null> {
  const res = await fetch(endpoint("token"), { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, ...params }), cache: "no-store" })
  if (!res.ok) return null
  const t = (await res.json()) as Tokens
  return { at: t.access_token, rt: t.refresh_token, exp: now() + t.expires_in, rexp: now() + t.refresh_expires_in }
}

export const exchangeCode = (code: string, redirectUri: string, verifier: string) =>
  tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier })

export const refresh = (rt: string) => tokenRequest({ grant_type: "refresh_token", refresh_token: rt })

export const needsRefresh = (s: Session) => s.exp - 30 <= now()
export const sessionTtl = (s: Session) => Math.max(s.rexp - now(), 0)

// Ends the Keycloak SSO session too, so the next visit shows the login form instead of silently signing back in.
export const revoke = (rt: string) =>
  fetch(endpoint("logout"), { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, refresh_token: rt }) }).catch(() => undefined)
