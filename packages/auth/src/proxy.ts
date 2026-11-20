// Next 16 proxy: gate every page behind a session, refresh the access token before it expires.
import { NextResponse, type NextRequest } from "next/server"
import { SESSION_COOKIE, cookieOptions, needsRefresh, refresh, seal, sessionTtl, unseal, type Session } from "./session"

export async function authProxy(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/auth/")) return NextResponse.next()

  const session = await unseal<Session>(req.cookies.get(SESSION_COOKIE)?.value)
  const fresh = session && needsRefresh(session) ? await refresh(session.rt) : session
  if (!fresh) {
    const login = new URL("/auth/login", req.url)
    login.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search)
    const res = NextResponse.redirect(login)
    res.cookies.delete(SESSION_COOKIE)
    return res
  }
  if (fresh === session) return NextResponse.next()

  // Rewrite the request cookie too, so server components in this same request read the refreshed token.
  const sealed = await seal(fresh, sessionTtl(fresh))
  req.cookies.set(SESSION_COOKIE, sealed)
  const res = NextResponse.next({ request: { headers: req.headers } })
  res.cookies.set(SESSION_COOKIE, sealed, cookieOptions(sessionTtl(fresh)))
  return res
}

