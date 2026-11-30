-- Run as superuser after `db:migrate`. Idempotent.
-- API connects as ischool_app (non-superuser) so tenant RLS policies actually apply.
do $$ begin
  if not exists (select from pg_roles where rolname = 'ischool_app') then
    -- ponytail: dev password; prod rotates via `alter role ... password` from secrets manager
    create role ischool_app login password 'ischool_app';
  end if;
end $$;

-- Every module schema the app reads/writes. Add new module schemas here.
do $$
declare s text;
begin
  foreach s in array array['core', 'sms', 'lms'] loop
    execute format('grant usage on schema %I to ischool_app', s);
    execute format('grant select, insert, update, delete on all tables in schema %I to ischool_app', s);
    execute format('grant usage on all sequences in schema %I to ischool_app', s);
    execute format('alter default privileges in schema %I grant select, insert, update, delete on tables to ischool_app', s);
    execute format('alter default privileges in schema %I grant usage on sequences to ischool_app', s);
  end loop;
end $$;

-- Audit log is append-only for the app.
revoke update, delete on core.audit_log from ischool_app;

-- Login → tenant lookup runs before tenant is known, so it bypasses RLS via security definer.
create or replace function core.resolve_account(sub text)
returns table (tenant_id uuid, person_id uuid)
language sql stable security definer set search_path = core as $$
  select tenant_id, person_id from core.account where keycloak_sub = sub
$$;
revoke all on function core.resolve_account(text) from public;
grant execute on function core.resolve_account(text) to ischool_app;

-- Notification sender: cross-tenant claim of due rows (security definer, see migration 0005).
grant execute on function sms.claim_notifications(int) to ischool_app;
