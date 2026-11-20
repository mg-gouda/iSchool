// POST /locale (form field `locale`) → sets the cookie, returns to the page it came from.
import { NextResponse, type NextRequest } from "next/server"
import { LOCALE_COOKIE, matchLocale } from "./i18n"

export async function setLocale(req: NextRequest) {
  const locale = matchLocale(String((await req.formData()).get("locale")))
  const referer = req.headers.get("referer")
  const back = referer && new URL(referer).origin === req.nextUrl.origin ? referer : "/"
  const res = NextResponse.redirect(new URL(back, req.url), 303)
  if (locale) res.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" })
  return res
}
