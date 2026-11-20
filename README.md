# iSchool — LMS + SMS

Plan: [project_docs/00-plan.md](project_docs/00-plan.md)

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm --filter @ischool/api db:migrate   # schema (versioned, apps/api/drizzle/)
pnpm --filter @ischool/api db:setup     # app role + RLS helpers
pnpm --filter @ischool/api db:seed      # DEV ONLY: 2 tenants, logins admin@demo.school / teacher@other.school, pw "dev"
pnpm dev
pnpm --filter @ischool/api test        # RLS, auth, audit, outbox (needs API + Keycloak up)
```

Schema change → edit `apps/api/src/db/schema/*.ts` → `db:generate --name <x>` → `db:migrate`. Never `drizzle-kit push`: it drops RLS policy expressions (deny-all).

| App | Port |
|---|---|
| api | 4000 (`/v1/health`) |
| sms | 3200 |
| lms | 3201 |
| sms `/design` | dev-only design system reference |
| keycloak | 8090 (admin/admin; login theme mounted from infra/keycloak/themes) |
