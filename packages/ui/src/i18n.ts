// Locale lives in a cookie (no /en /ar URL prefix): every page is behind login, so no SEO need,
// and the cookie is shared by SMS + LMS so both apps open in the same language.
import { cookies, headers } from "next/headers"
import { getRequestConfig } from "next-intl/server"
import ar from "../messages/ar.json"
import en from "../messages/en.json"

export const locales = ["en", "ar"] as const
export type Locale = (typeof locales)[number]
export const LOCALE_COOKIE = "NEXT_LOCALE"
export const dirOf = (locale: string) => (locale === "ar" ? "rtl" : "ltr")
export const matchLocale = (value?: string | null) => locales.find((l) => value?.trim().toLowerCase().startsWith(l))

const shared = { en, ar }

export async function resolveLocale(): Promise<Locale> {
  const fromCookie = matchLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  if (fromCookie) return fromCookie
  for (const part of ((await headers()).get("accept-language") ?? "").split(",")) {
    const l = matchLocale(part)
    if (l) return l
  }
  return "en"
}

// Each app: `export default createRequestConfig({ en, ar })` with its own message files merged over the shared ones.
export const createRequestConfig = (app: Record<Locale, Record<string, unknown>>) =>
  getRequestConfig(async () => {
    const locale = await resolveLocale()
    return {
      locale,
      messages: { ...shared[locale], ...app[locale] },
      // ponytail: one zone until schools carry their own.
      timeZone: "Africa/Cairo",
      // Latin digits in both languages (matches typed input and IDs). Open Q in plan: Arabic-Indic for ar?
      formats: { dateTime: { date: { dateStyle: "medium", numberingSystem: "latn" } }, number: { plain: { numberingSystem: "latn" } } },
    }
  })
