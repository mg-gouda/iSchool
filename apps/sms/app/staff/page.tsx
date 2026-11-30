import { api } from "@ischool/auth/server"
import { ActionForm, SubmitButton } from "@ischool/ui/action-form"
import { AppShell, PageHeader } from "@ischool/ui/app-shell"
import { Badge } from "@ischool/ui/badge"
import { buttonClass } from "@ischool/ui/button"
import { cn } from "@ischool/ui/cn"
import { EmptyState } from "@ischool/ui/empty-state"
import { Field } from "@ischool/ui/field"
import { IdCard, Plus } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { Switcher } from "../lib/switcher"
import { canManageSchool, currentSchool, currentUser, isTenantAdmin, me, names, smsNav } from "../shell"
import { addStaff, invite, saveRoles, setLogin } from "./actions"

type Login = "none" | "invited" | "active" | "disabled"
type Staff = { personId: string; fullName: string; fullNameAr: string | null; email: string | null; phone: string | null; roles: string[]; login: Login }

const ROLES = ["teacher", "staff", "school_admin"] as const
const loginTone = { none: "neutral", invited: "warning", active: "success", disabled: "danger" } as const

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const params = await searchParams
  const [t, tr, user, nav, m, { all, school }] = await Promise.all([getTranslations("staff"), getTranslations("roles"), currentUser(), smsNav(), me(), currentSchool(params.school)])
  const staff = await api<Staff[]>(`/schools/${school.id}/staff`)
  const manage = canManageSchool(m.roles, school.id)
  const adminAllowed = isTenantAdmin(m.roles) // only group admins grant school_admin

  // Role checkboxes; school_admin is shown read-only to people who can't change it.
  const roleChecks = (prefix: string, checked: string[] = []) => (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] font-medium">{t("fields.roles")}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {ROLES.map((r) => {
          const locked = r === "school_admin" && !adminAllowed
          return (
            <label key={r} className={cn("inline-flex items-center gap-2", locked && "text-ink-muted")}>
              <input type="checkbox" name="role" value={r} id={`${prefix}-role-${r}`} defaultChecked={checked.includes(r)} disabled={locked} className="size-4 accent-primary" />
              {tr(r)}
              {/* disabled inputs aren't submitted: keep an existing school_admin role intact */}
              {locked && checked.includes(r) && <input type="hidden" name="role" value={r} />}
            </label>
          )
        })}
      </div>
    </fieldset>
  )

  return (
    <AppShell app="sms" user={user} nav={nav}>
      <PageHeader title={t("title")} description={school.name} />
      <Switcher items={all.map((x) => ({ id: x.id, label: x.name }))} current={school.id} param="school" keep={{}} />

      {manage && (
        <details className="mb-6">
          <summary className={cn(buttonClass(), "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
            <Plus className="size-4" aria-hidden />
            {t("add")}
          </summary>
          <div className="mt-3 max-w-2xl rounded-xl border border-line bg-surface p-4">
            <ActionForm action={addStaff.bind(null, school.id)} className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("fields.fullName")} name="fullName" id="st-fullName" required dir="ltr" autoComplete="off" />
                <Field label={t("fields.fullNameAr")} name="fullNameAr" id="st-fullNameAr" dir="rtl" lang="ar" autoComplete="off" />
                <Field label={t("fields.email")} name="email" id="st-email" type="email" required dir="ltr" hint={t("emailHint")} autoComplete="off" />
                <Field label={t("fields.phone")} name="phone" id="st-phone" type="tel" dir="ltr" inputMode="tel" />
              </div>
              {roleChecks("st", ["teacher"])}
              <label className="flex items-start gap-2">
                <input type="checkbox" name="invite" defaultChecked className="mt-0.5 size-4 accent-primary" />
                <span>
                  {t("inviteNow")}
                  <span className="block text-[13px] text-ink-muted">{t("inviteHint")}</span>
                </span>
              </label>
              <SubmitButton className="w-fit">{t("addSubmit")}</SubmitButton>
            </ActionForm>
          </div>
        </details>
      )}

      {staff.length === 0 ? (
        <EmptyState icon={IdCard} title={t("emptyTitle")}>
          {t("emptyBody")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          {await Promise.all(
            staff.map(async (s) => {
              const n = await names(s.fullName, s.fullNameAr)
              const self = s.personId === m.person.id
              return (
                <li key={s.personId} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-48 flex-1">
                      <p className="font-medium">
                        <bdi>{n.primary}</bdi>
                        {self && <span className="ms-2 text-[13px] font-normal text-ink-muted">({t("you")})</span>}
                      </p>
                      {s.email && (
                        <p className="text-[13px] text-ink-muted" dir="ltr">
                          <bdi>{s.email}</bdi>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {s.roles.map((r) => (
                        <Badge key={r}>{tr(r)}</Badge>
                      ))}
                    </div>
                    <Badge tone={loginTone[s.login]}>{t(`login.${s.login}`)}</Badge>
                  </div>
                  {manage && (
                    <details className="mt-2">
                      <summary className="w-fit cursor-pointer text-[13px] text-ink-muted hover:text-ink">{t("manage")}</summary>
                      <div className="mt-3 flex flex-col gap-4 rounded-lg border border-line p-3">
                        <ActionForm action={saveRoles.bind(null, school.id, s.personId)} className="flex flex-col gap-3">
                          {roleChecks(`m-${s.personId}`, s.roles)}
                          <SubmitButton size="sm" variant="secondary" className="w-fit">
                            {t("saveRoles")}
                          </SubmitButton>
                        </ActionForm>
                        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                          {(s.login === "none" || s.login === "invited") && s.email && (
                            <ActionForm action={invite.bind(null, school.id, s.personId, s.email)}>
                              <SubmitButton size="sm" variant="secondary">
                                {s.login === "none" ? t("createLogin") : t("resend")}
                              </SubmitButton>
                            </ActionForm>
                          )}
                          {(s.login === "invited" || s.login === "active") && !self && (
                            <ActionForm action={setLogin.bind(null, school.id, s.personId, false)}>
                              <SubmitButton size="sm" variant="ghost">
                                {t("disable")}
                              </SubmitButton>
                            </ActionForm>
                          )}
                          {s.login === "disabled" && (
                            <ActionForm action={setLogin.bind(null, school.id, s.personId, true)}>
                              <SubmitButton size="sm" variant="secondary">
                                {t("enable")}
                              </SubmitButton>
                            </ActionForm>
                          )}
                        </div>
                      </div>
                    </details>
                  )}
                </li>
              )
            }),
          )}
        </ul>
      )}
    </AppShell>
  )
}
