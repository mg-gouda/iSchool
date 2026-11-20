import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { EmptyState } from "@ischool/ui/empty-state"
import { BookOpen, LayoutGrid } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { currentUser } from "./shell"

export default async function Home() {
  const [t, user] = await Promise.all([getTranslations(), currentUser()])
  return (
    <AppShell app="lms" user={user} nav={[{ href: "/", label: t("nav.overview"), icon: <LayoutGrid /> }]}>
      <PageHeader title={t("home.welcome", { name: user.name })} description={user.tenant} />
      <EmptyState icon={BookOpen} title={t("home.emptyTitle")}>
        {t("home.emptyBody")}
      </EmptyState>
    </AppShell>
  )
}
