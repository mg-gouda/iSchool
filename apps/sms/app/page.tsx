import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { EmptyState } from "@ischool/ui/empty-state"
import { Users } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { currentUser, smsNav } from "./shell"

export default async function Home() {
  const [t, user, nav] = await Promise.all([getTranslations(), currentUser(), smsNav()])
  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("home.welcome", { name: user.name })} description={user.tenant} />
      <EmptyState icon={Users} title={t("home.emptyTitle")}>
        {t("home.emptyBody")}
      </EmptyState>
    </AppShell>
  )
}
