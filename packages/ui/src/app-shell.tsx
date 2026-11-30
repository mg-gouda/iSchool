import { ArrowUpRight, LogOut, Menu } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import type { ReactNode } from "react"
import { buttonClass } from "./button"
import { cn } from "./cn"
import { locales } from "./i18n"
import { NavLink } from "./nav-link"

type App = "sms" | "lms"
export type NavItem = { href: string; label: string; icon: ReactNode }
export type ShellUser = { name: string; roles: string[]; tenant: string }

const otherApp: Record<App, App> = { sms: "lms", lms: "sms" }
const appUrl = (app: App) => (app === "sms" ? process.env.SMS_URL : process.env.LMS_URL)
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase()

async function Sidebar({ app, nav, user }: { app: App; nav: NavItem[]; user: ShellUser }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()])
  const other = otherApp[app]
  return (
    <div className="flex h-full flex-col gap-6 p-3">
      <div className="px-2.5 pt-2">
        <p className="text-base font-semibold tracking-tight">
          <span className="text-primary">i</span>School
        </p>
        <p className="truncate text-[13px] font-medium text-ink-muted">{t(`shell.apps.${app}`)}</p>
        <p className="mt-0.5 truncate text-xs text-ink-muted">{user.tenant}</p>
      </div>

      <nav aria-label={t("shell.nav")} className="flex flex-col gap-0.5">
        {nav.map((item) => (
          <NavLink key={item.href} href={item.href}>
            <span className="[&>svg]:size-4" aria-hidden>
              {item.icon}
            </span>
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-3">
        {/* Cross-app link is for staff; students and parents only use the LMS. */}
        {appUrl(other) && user.roles.some((r) => ["tenant_admin", "school_admin", "staff", "teacher"].includes(r)) && (
          <a href={appUrl(other)} className="flex items-center gap-1.5 px-2.5 text-[13px] text-ink-muted hover:text-ink">
            {t("shell.openOther", { app: t(`shell.apps.${other}`) })}
            <ArrowUpRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
          </a>
        )}

        <div className="flex items-center gap-2.5 rounded-lg border border-line bg-surface p-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-on-primary" aria-hidden>
            {initials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{user.name}</p>
            <p className="truncate text-xs text-ink-muted">{user.roles.map((r) => t(`roles.${r}`)).join(" · ")}</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <form action="/locale" method="post" className="flex rounded-lg border border-line p-0.5" aria-label={t("shell.language")}>
            {locales.map((l) => (
              <button
                key={l}
                name="locale"
                value={l}
                aria-pressed={l === locale}
                lang={l}
                className={cn(
                  "h-7 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
                  "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
                  l === locale ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink",
                )}
              >
                {l === "ar" ? "عربي" : "EN"}
              </button>
            ))}
          </form>
          <form action="/auth/logout" method="post">
            <button className={buttonClass({ variant: "ghost", size: "sm" })}>
              <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
              {t("shell.signOut")}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

// Desktop: fixed sidebar. Mobile: top bar + the same sidebar in a native popover drawer (no JS state).
export async function AppShell({ app, nav, user, children }: { app: App; nav: NavItem[]; user: ShellUser; children: ReactNode }) {
  const t = await getTranslations("shell")
  const sidebar = <Sidebar app={app} nav={nav} user={user} />
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow">
        {t("skip")}
      </a>

      <aside className="is-nav-scope sticky top-0 hidden h-dvh md:block">{sidebar}</aside>

      <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-bg/90 px-4 backdrop-blur md:hidden">
        <p className="font-semibold tracking-tight">
          <span className="text-primary">i</span>School
        </p>
        <button popoverTarget="app-nav" className={buttonClass({ variant: "ghost", size: "sm" })} aria-label={t("menu")}>
          <Menu className="size-5" aria-hidden />
        </button>
      </header>
      <div
        id="app-nav"
        popover="auto"
        className="is-nav-scope fixed inset-y-0 start-0 m-0 h-dvh w-72 max-w-[85vw] border-0 backdrop:bg-black/40 md:hidden"
      >
        {sidebar}
      </div>

      <main id="main" className="min-w-0 px-4 py-6 md:px-10 md:py-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          <bdi>{title}</bdi>
        </h1>
        {description && <p className="mt-1 text-ink-muted">{description}</p>}
      </div>
      {actions}
    </div>
  )
}
