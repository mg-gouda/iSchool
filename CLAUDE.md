# iSchool

Integrated SMS (School Management) + LMS, multi-tenant, AR/EN. Standalone repo: do not mix with other projects/repos (no borrowing their deps, memory, or sessions).

- Plan + decisions log: `project_docs/00-plan.md`. Product context: `PRODUCT.md`. Visual system: `DESIGN.md` (brand 60/30/10: cream #F7F2EA / navy #1C2B5A / orange #FF7A1A) (tokens live in `packages/ui/src/theme.css`).
- Layout: `apps/api` (NestJS modular monolith, Drizzle, Postgres RLS), `apps/sms` + `apps/lms` (Next 16), `packages/auth` (OIDC session), `packages/ui` (design system + i18n), `infra/keycloak` (realm + login theme).
- Dev services run as plain `docker run` containers (compose plugin broken on this machine): `ischool-postgres` :5452, `ischool-keycloak` :8090, `ischool-mailpit` :8026 (UI) / :1026 (SMTP); Keycloak + Mailpit share docker network `ischool`. Keycloak only imports the realm on a fresh container; apply realm-file changes to a running one via the admin API. Ports 5432/6379 belong to other projects.
- npm registry times out here → `npm_config_registry=https://registry.yarnpkg.com`.
- Schema: edit `apps/api/src/db/schema/*.ts` → `db:generate --name x` → `db:migrate`. **Never `drizzle-kit push`** (drops RLS policy expressions → deny-all). New tenant tables need the audit trigger (test enforces); new module schemas need adding to `apps/api/sql/setup.sql` grants. Dev reset: `pnpm --filter @ischool/api db:reset` (DB only: Keycloak users survive, so re-adding staff with an old email fails with "already has a login"; use new emails or delete the user in Keycloak).
- Tenant data only via `withTenant(auth, tx => …)`; cross-module side effects via `emit(tx, topic, payload)` (outbox, handlers idempotent).
- If `next dev` keeps reloading pages ("Fast Refresh rebuilding" on every load), the Turbopack dev cache is corrupt (usually after a killed dev server): stop dev, `rm -rf apps/sms/.next/dev apps/lms/.next/dev`, restart.
- Guardian notices: dev SMS + email land in Mailpit (http://localhost:8026). Real SMS provider not chosen yet (`SMS_DRIVER`).
- Next ≥16.4.1 required (16.0–16.4.0 critical RCE advisories).
- Checks: `pnpm typecheck`, `pnpm --filter @ischool/api test`, `pnpm check:contrast`, `pnpm screens` (Playwright visual smoke; needs services up).
- Git: public repo https://github.com/mg-gouda/iSchool (main). Commit when a step is verified; push only when the owner asks.
