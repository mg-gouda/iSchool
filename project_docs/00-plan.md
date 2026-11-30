# iSchool — LMS + SMS plan

Working name **iSchool**. One platform, two products: **SMS** (School Management) + **LMS** (Learning Management).

## Defaults (2026-11-19, owner said "use defaults" — revisit any)
| Q | Default |
|---|---|
| Market / curricula | Egypt first. Egyptian national + IGCSE + American. Grading engine configurable per school (scales, weights, terms). No hardcoded curriculum. |
| Tenancy | Multi-tenant SaaS. Tenant = school group → schools → campuses. Single-school customer = group of one. |
| Hosting | Cloud, one region. On-prem/gov = later, same images. |
| Languages | Arabic + English, RTL from day 1. |
| Name | iSchool (working). |

## Enterprise from day 1 — yes / no
**Yes:** multi-tenancy w/ Postgres RLS, SSO (SAML/OIDC) + MFA via Keycloak, RBAC scoped to school/campus/section, audit log, AR/EN RTL, data export, backups, API-first, standards (LTI 1.3, OneRoster, xAPI/SCORM) in P7.
**No (until load proves need):** microservices, k8s, Kafka/event bus, own video/auth infra.

## Architecture
- **Modular monolith** `apps/api` (NestJS). Module boundaries = Postgres schemas: `core`, `sms`, `lms`. Modules never write each other's tables; they call services or emit outbox events.
- **Apps:** `apps/sms` (admin/staff portal), `apps/lms` (teacher/student/parent portal, PWA). Native mobile later.
- **Shared core:** tenancy, person (one human, many roles), accounts (Keycloak `sub`), role assignments, academic structure (year/term/grade/section/subject), enrollment, audit, outbox.
- **Integration rule:** SMS = source of truth for people, enrollment, sections, timetable.
  - section created → LMS course auto-provisioned, roster synced
  - LMS grades → SMS gradebook → report cards
  - live-class attendance → SMS attendance
  - transport = `core.outbox` table + BullMQ worker. No broker.

## Stack
Next.js 16 + Tailwind 4 · NestJS 11 + Drizzle + Postgres 16 · Redis/BullMQ · Keycloak · MinIO/S3 · Meilisearch (later) · Bunny Stream (video) · Zoom/Teams/BBB (live) · Paymob/Fawry (fees).

## Modules
**SMS:** admissions (inquiry→application→test→offer→enroll), SIS, guardians, staff (lite), timetable, attendance, assessments/gradebook, report cards/transcripts, fees/invoices, transport, comms (SMS/WhatsApp/email/push), discipline/health.
**LMS:** courses, content (lessons, SCORM/H5P/xAPI import), assignments + rubrics, quizzes + question bank, live classes, discussions, grading, progress analytics, certificates, parent view.
**Cut:** library, inventory, payroll → integrate external later.

## Phases
| # | Phase | Scope |
|---|---|---|
| P0 | Foundation | monorepo, tenancy+RLS, Keycloak SSO/RBAC, audit, outbox, i18n/RTL, design system, CI. Login = compact glass form on black abstract blurred bg. |
| P1 | SIS core | P1a academic setup ✅ · P1b students + guardians ✅ · P1c class rosters ✅ · P1d CSV import ✅ · P1e staff logins ✅ |
| P2 | Daily ops | P2a attendance ✅ · P2b timetable ✅ · P2a+ per-lesson attendance ✅ · P2c guardian notices ✅ (SMS provider pending) |
| P3 | LMS core | P3a courses ✅ · P3d student/parent logins ✅ · P3b units + lessons ✅ · P3c assignments + grading · quizzes later |
| P4 | Assessment loop | unified gradebook, report cards, transcripts |
| P5 | Money | fees, invoices, online pay, sibling/other discounts |
| P6 | Admissions + PWA | admissions funnel, parent/student PWA |
| P7 | Enterprise extras | LTI 1.3, OneRoster, analytics warehouse, SLA ops |

## Open questions
- Confirm curricula list + first pilot school.
- Gov/on-prem customers expected? (affects P7 priority)
- Final product name / brand palette.

## Decisions log
- 2026-11-19: defaults above accepted. Old `~/iLMS` Flask stub abandoned.
- 2026-11-19: Auth = Keycloak realm `ischool` (single realm), API verifies JWT via JWKS. Login→tenant via `core.account.keycloak_sub` (security-definer `core.resolve_account`), so one login = one tenant for now. Per-school SSO later via Keycloak Organizations/IdP brokering.
- 2026-11-19: API connects as non-superuser `ischool_app`; tenant scope via `withTenant()` → tx-local `app.tenant_id`. audit_log append-only for app role.
- 2026-11-19: Migrations via `drizzle-kit generate/migrate`; `push` banned (drops policy USING → deny-all).
- 2026-11-20: Web login = server-side OIDC auth code + PKCE (`packages/auth`), tokens in encrypted httpOnly cookie, refreshed in Next `proxy.ts`. Both apps share Keycloak SSO; logout revokes the KC session. Login UI = Keycloak theme `infra/keycloak/themes/ischool` (extends unstyled `base`, one CSS file → every KC page styled). Brand seed hue 36 (terracotta).
- 2026-11-20: Next pinned ≥16.4.1 (16.4.6): 16.0.0–16.4.0 have critical RCE advisories (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr).
- 2026-11-20: Audit = Postgres trigger `core.audit_row()` on every tenant table (actor from `app.actor_id`, update diff = changed columns only). Catches writes from any path, not just the API. Test fails if a new tenant table lacks the trigger.
- 2026-11-20: Outbox = `emit(tx, topic, payload)` in the same tx; in-process worker (LISTEN/NOTIFY + 5s poll, `FOR UPDATE SKIP LOCKED`), claims only topics with a registered handler, exponential backoff, dead-letter after 10 attempts. At-least-once → handlers idempotent. No Redis/BullMQ needed yet.
- 2026-11-20: Design system `@ischool/ui`: OKLCH tokens (light default, dark via OS), IBM Plex Sans Arabic single family, Button/Field/EmptyState/AppShell. Login stays the only glass/dark-always surface. All token text pairs AA (`pnpm check:contrast`).
- 2026-11-20: i18n = next-intl, locale in `NEXT_LOCALE` cookie (no URL prefix: all pages authed), shared by SMS+LMS, passed to Keycloak as `ui_locales`. Default from Accept-Language, fallback en. Open Q: Arabic UI digits — Latin vs Arabic-Indic (no numbers shown yet).
- 2026-11-20: Brand palette from owner, 60/30/10: cream #F7F2EA / navy #1C2B5A / orange #FF7A1A. Navy text on orange buttons (white is 2.6:1). Dark mode and login theme re-derived from navy + orange.
- 2026-11-20: P1a academic setup: `/v1/schools` (+ `/:id/structure`, `/years`, `/grade-levels`, `/subjects`, `/sections`). Zod validation (400 + issues), Postgres constraint errors → 409/400 via global filter. School scope: tenant_admin all, school_admin own school. `section.created` emitted for LMS (P3 consumer). SMS `/setup` page, forms keep input on error. Dates use Latin digits (`numberingSystem: latn`) pending owner answer.
- 2026-11-20: API test files run sequentially with one login per user: parallel logins tripped Keycloak brute-force lockout.
- 2026-11-28: P1b students + guardians. `sms` schema (`sms.student`: person ↔ school, per-school code, status, current grade). Guardians are core persons matched by national ID → phone → email before creating, so siblings share one guardian record; detail shows siblings. Auto student codes `<year>0001…` (concurrent admits may 409 → retry). Registrars (`staff`) can edit students, not school setup. Events: `student.admitted`, `student.status_changed`. Form errors: API issues carry zod `code`; SMS maps paths to translated field labels and flags + focuses the inputs.
- 2026-11-28: `pnpm --filter @ischool/api db:reset` (dev only) wipes + migrates + seeds; seed now includes 2026–27, KG1–Grade 6, 4 subjects. New module schemas must be added to `sql/setup.sql` grants.
- 2026-11-28: P1c class rosters on `core.enrollment`. Rule: per academic year a student has one homeroom and one class per subject (409 lists each clash). Removal sets `ends_on` (history + audit kept); re-adding reopens the same row. "Add all of Grade X" bulk path. Events `enrollment.added` / `enrollment.removed` for LMS sync (P3). SMS: Classes page (per year, grouped by grade, counts), roster page, student page lists current classes. Teacher assignment to classes waits for staff (P1e).
- 2026-11-30: P1d CSV import (`POST /schools/:id/students/import`, ≤2,000 rows). Dry run executes the real import in a transaction and rolls back, so the preview shows real codes and guardian links; commit is all-or-nothing. Same validation as single admit (`admitInTx`). Handles BOM, `;` separators, quoted fields, DD/MM/YYYY, Arabic-Indic digits, Arabic gender/relation values, Windows-1256 files (decoded in SMS). Duplicates caught by national ID / code, in the file and against existing students. Optional `homeroom` column places students in current-year homerooms. Row errors carry `code` + `params`; SMS translates them.
- 2026-11-30: P1e staff + logins. Staff = people with teacher / staff / school_admin roles at a school (same email → same person, so a teacher who is also a parent keeps one record). Logins created in Keycloak by the `ischool-api` service account (realm-management: manage/view/query users only). Invitation email (UPDATE_PASSWORD + VERIFY_EMAIL, valid 3 days) in the school's language via the `ischool` email theme; iSchool never handles passwords. Keycloak user is deleted again if the DB side fails; email sent only after commit. Only group admins grant/revoke school_admin; nobody can disable their own login or drop their own admin role. Teachers assigned per class (`enrollment.role = teacher`). Dev mail: Mailpit on :8026 (docker network `ischool`).
- 2026-11-30: P2a attendance: daily per homeroom (`sms.attendance`, one mark per student/class/day). Class teacher or school staff record; re-saving corrects. No future dates / outside the year. `attendance.recorded` lists absent/late persons for P2c guardian notices. Per-period attendance waits for timetables (P2b).
- 2026-11-30: P2c guardian notices. First real outbox consumer: `attendance.recorded` reconciles notices for that class/day from current marks (create missing, cancel stale pending, reopen on re-mark). Grace window `NOTIFY_DELAY_MINUTES` (default 10) so teacher corrections cancel before parents see anything. One notice per guardian/student/day/kind/channel. SMS if the guardian has a phone, else email; school's language. Sender polls `sms.claim_notifications()` (security definer: only cross-tenant path), 5 attempts with backoff, stuck-row recovery. Office sees a per-day delivery log; student page shows messages.
- OPEN (owner): pick the SMS / WhatsApp provider (e.g. Cequens, Victory Link, Twilio, WhatsApp Business Cloud API) and provide credentials. Until then `SMS_DRIVER=dev` delivers SMS into Mailpit; in production unset → SMS notices fail visibly in the log.
- 2026-11-30: P2b timetable (manual builder, no auto-scheduling). Bell schedule per school (`sms.school_week` days, default Sun–Thu; `sms.period` with times). Classes placed per weekday × period (`sms.schedule_entry`); the API refuses closed days and names teacher / shared-student / room clashes within the academic year. Views: a homeroom's week (its students' classes), a student's week, a teacher's "My week". Editing the bell keeps period ids; removing a period in use is refused. Next: per-period attendance can build on this.
- 2026-11-30: Per-lesson attendance. `sms.attendance.period_id` (null = daily homeroom register). Subject classes record per timetabled lesson (API checks the timetable for that weekday); homerooms keep the daily register and can also take lessons. Teachers see "Your lessons today" from the timetable. Guardian notices and the yearly counts use the daily register only (one message per absent day, not per lesson); lesson absences show in the student's history with class + period. Periods with attendance history can't be removed from the bell (rename instead).
- 2026-11-30: P3a LMS courses. `lms` schema. Every SMS subject class gets one course via the outbox (`section.created`; homerooms don't). Course membership is read live from `core.enrollment`, no copy, so SMS roster changes apply instantly. Teachers of the class and the school office edit; enrolled students see a course only once it's published, and never classmates' details. LMS app: My courses / All courses (office), course page with publish + bilingual title + description. Students don't see the cross-link to the SMS app.
- 2026-11-30: P3d student + parent logins. Email invitation (same as staff), or a printable login slip: username `<group slug>-<student code>` (parents: phone digits), one-time password shown once and never stored; Keycloak forces a new password at first sign-in. A new slip = password reset. Bulk slips per class. Keycloak user profile: email optional (realm import updated). Parents see their children's published courses ("For Ahmed"); students/parents don't see the SMS link. A login's language is the school's locale. OPEN: SMS invitations for phone-only parents need the SMS provider.
- 2026-11-30: P3b course outline. Units hold ordered lessons (`position`, up/down swaps). Lessons start as drafts; students/parents see published lessons only (and only once the course is published), empty units hidden. Lesson body is plain text: line breaks kept, http(s) links clickable (no HTML, nothing to sanitise). Single-language unit/lesson titles (teacher writes in the class language). A unit can only be deleted when empty. API 404 → shared not-found page in both apps. Rich text / files / video embeds later.
