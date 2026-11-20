// Route handlers each app re-exports under app/auth/{login,callback,logout}/route.ts.
import { NextResponse, type NextRequest } from "next/server"
import {
  CLIENT_ID, FLOW_COOKIE, SESSION_COOKIE, cookieOptions, endpoint, exchangeCode, random, revoke, seal, sessionTtl, sha256, unseal, type Session,
} from "./session"

type Flow = { verifier: string; state: string; next: string }

const callbackUrl = (req: NextRequest) => `${req.nextUrl.origin}/auth/callback`
// Only same-origin paths; blocks open redirects like //evil.com.
const safeNext = (next: string | null) => (next?.startsWith("/") && !next.startsWith("//") ? next : "/")

export async function login(req: NextRequest) {
  const flow: Flow = { verifier: random(), state: random(16), next: safeNext(req.nextUrl.searchParams.get("next")) }
  const url = new URL(endpoint("auth"))
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    scope: "openid",
    redirect_uri: callbackUrl(req),
    code_challenge: sha256(flow.verifier),
    code_challenge_method: "S256",
    state: flow.state,
    // Keycloak login page opens in the app's current language (cookie set by @ischool/ui locale switch).
    ui_locales: req.cookies.get("NEXT_LOCALE")?.value ?? "",
  }).toString()
  const res = NextResponse.redirect(url)
  res.cookies.set(FLOW_COOKIE, await seal(flow, 600), cookieOptions(600))
  return res
}

export async function callback(req: NextRequest) {
  const flow = await unseal<Flow>(req.cookies.get(FLOW_COOKIE)?.value)
  const code = req.nextUrl.searchParams.get("code")
  const session = flow && code && req.nextUrl.searchParams.get("state") === flow.state ? await exchangeCode(code, callbackUrl(req), flow.verifier) : null
  // Stale/forged callback → restart cleanly instead of showing an error page.
  if (!session) return NextResponse.redirect(new URL("/auth/login", req.url))

  const res = NextResponse.redirect(new URL(flow!.next, req.url))
  res.cookies.delete(FLOW_COOKIE)
  res.cookies.set(SESSION_COOKIE, await seal(session, sessionTtl(session)), cookieOptions(sessionTtl(session)))
  return res
}

export async function logout(req: NextRequest) {
  const session = await unseal<Session>(req.cookies.get(SESSION_COOKIE)?.value)
  if (session) await revoke(session.rt)
  const res = NextResponse.redirect(new URL("/", req.url), 303)
  res.cookies.delete(SESSION_COOKIE)
  return res
}
