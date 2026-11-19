# iSchool — LMS + SMS

Plan: [project_docs/00-plan.md](project_docs/00-plan.md)

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm --filter @ischool/api db:push
pnpm dev
```

| App | Port |
|---|---|
| api | 4000 (`/v1/health`) |
| sms | 3200 |
| lms | 3201 |
| keycloak | 8090 |
