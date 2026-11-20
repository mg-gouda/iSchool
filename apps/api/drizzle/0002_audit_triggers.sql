-- Audit: every write to a tenant table lands in core.audit_log, whoever wrote it (API, worker, psql).
-- Actor = tx-local `app.actor_id` set by withTenant(); null for system writes.
-- New tenant tables must get the trigger too: test/audit-outbox.test.mjs fails until they do.
CREATE OR REPLACE FUNCTION core.audit_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  o jsonb := CASE WHEN tg_op <> 'INSERT' THEN to_jsonb(old) END;
  n jsonb := CASE WHEN tg_op <> 'DELETE' THEN to_jsonb(new) END;
  d jsonb;
BEGIN
  IF tg_op = 'UPDATE' THEN
    -- Only changed columns: {"col": [old, new]}. No-op updates are not logged.
    SELECT jsonb_object_agg(k, jsonb_build_array(o -> k, n -> k)) INTO d
    FROM jsonb_object_keys(n) AS k WHERE o -> k IS DISTINCT FROM n -> k;
    IF d IS NULL THEN RETURN NULL; END IF;
  ELSE
    d := coalesce(n, o);
  END IF;
  INSERT INTO core.audit_log (tenant_id, actor_id, action, entity, entity_id, diff)
  VALUES ((coalesce(n, o) ->> 'tenant_id')::uuid, nullif(current_setting('app.actor_id', true), '')::uuid,
          lower(tg_op), tg_table_name, coalesce(n, o) ->> 'id', d);
  RETURN NULL;
END $$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'core' AND column_name = 'tenant_id' AND table_name NOT IN ('audit_log', 'outbox')
  LOOP
    EXECUTE format('CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.audit_row()', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Outbox: wake the worker immediately instead of waiting for its poll.
CREATE OR REPLACE FUNCTION core.notify_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('outbox', '');
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER notify AFTER INSERT ON core.outbox FOR EACH STATEMENT EXECUTE FUNCTION core.notify_outbox();
